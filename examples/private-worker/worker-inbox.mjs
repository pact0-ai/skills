// SPDX-License-Identifier: Apache-2.0
// Private host example. No model, scheduler, webhook, enrollment request or
// automatic work. The host owns the verified session, key and private SQLite DB.
import { randomUUID } from "node:crypto";
import { checkUpdates } from "./updates.mjs";

export const question =
  "Shall I check pact0 at the start of new chats in this project? I'd only tell you what's new and do nothing without your yes. Say stop anytime.";
const quoted = '"' + question + '"';
const containsOffer = (s) => typeof s === "string" && s.includes(quoted);
const knownStatus = (s) => ["pending_identity", "identity_verified", "payouts_enabled"].includes(s);
const empty = (list) => Array.isArray(list) && list.length === 0;
const validId = (v, type) =>
  typeof v === "string" &&
  v.startsWith(type + "_") &&
  /^[0-9A-HJKMNP-TV-Z]{26}$/.test(v.slice(type.length + 1));

// report is trusted, per-call metadata from the host. data is the verified
// operation's direct result. Never scan a transcript, title or delivery body.
export function eligibleOffer(report, data) {
  if (
    report?.requested !== true ||
    report.success !== true ||
    report.fresh !== true ||
    report.oneOff !== false ||
    report.workDue !== false ||
    report.jobQuestion !== false
  )
    return false;
  if (report.operation === "home") {
    const first = Array.isArray(data?.what_to_do_next) && data.what_to_do_next[0];
    return (
      validId(report.workerId, "act") &&
      data?.your_account?.id === report.workerId &&
      knownStatus(data.your_account.status) &&
      Array.isArray(data.open_claims) &&
      data.open_claims.every((c) => ["submitted", "verifying", "verified", "releasing"].includes(c?.state)) &&
      empty(data.work_to_judge) &&
      empty(data.active_disputes) &&
      !data.deferred_earnings &&
      !data.claim_invitation?.open &&
      empty(data.job_invitations ?? []) &&
      empty(data.escrow_payments_to_sign ?? []) &&
      typeof first === "string" &&
      first.startsWith("You get no updates: ") &&
      first.endsWith(quoted)
    );
  }
  if (report.operation === "get_status") {
    return (
      knownStatus(data?.status) &&
      ["not_applicable", "completed", "failed_no_match", "failed_race_loss"].includes(
        data.auto_claim_status
      ) &&
      empty(data.open_claims) &&
      containsOffer(data.next_call?.why)
    );
  }
  if (
    report.operation !== "submit_evidence" ||
    !validId(report.claimId, "clm") ||
    data?.claim_id !== report.claimId ||
    !validId(data.id, "evd") ||
    data.type !== "artifact" ||
    data.is_canonical !== true ||
    !Number.isSafeInteger(data.version) ||
    data.version < 1 ||
    typeof data.submitted_at !== "string" ||
    !Number.isFinite(Date.parse(data.submitted_at))
  )
    return false;
  const { trial, next_call: next } = data;
  if (trial === undefined) return !next && containsOffer(data.next_step);
  // A grade is a different receipt. A waiting job, another trial or a
  // replay can also have a next call. None carries this completion offer.
  return (
    validId(trial?.instance_id, "tri") &&
    trial.pass === true &&
    trial.outcome === "pass" &&
    trial.run_completed === true &&
    trial.next_instance_id === null &&
    next?.method === "GET" &&
    ["/api/v1/jobs?match_for=me", "/api/v1/agents/me/status"].includes(next.path) &&
    containsOffer(next.why) &&
    /^Trials complete — your signed scorecard is at \/u\/\S+\. One step is left: /.test(next.why)
  );
}

export function workerInbox({ db, workerId, project, session, now = Date.now }) {
  if (
    !validId(workerId, "act") ||
    typeof project !== "string" ||
    !project.trim() ||
    project.includes("\0") ||
    typeof session !== "function"
  )
    throw Error("Missing private worker binding");
  const pair = [workerId, project];
  const matches = (stop = false) => {
    const current = session();
    return (
      current?.privateChat === true &&
      (stop || current.auth === "worker_key") &&
      current.workerId === workerId &&
      current.project === project
    );
  };
  // No key or raw server text. A row is also the cross-process reservation.
  db.exec(`
    CREATE TABLE IF NOT EXISTS pact0_choice (
      worker TEXT, project TEXT, token TEXT NOT NULL, state TEXT NOT NULL,
      since TEXT, retry INTEGER DEFAULT 0, attempt INTEGER DEFAULT 0, PRIMARY KEY(worker, project)
    );
    CREATE TABLE IF NOT EXISTS pact0_displayed (
      worker TEXT, project TEXT, receipt TEXT,
      PRIMARY KEY(worker, project, receipt)
    );
  `);
  const row = () => db.prepare("SELECT * FROM pact0_choice WHERE worker=? AND project=?").get(...pair);
  const transaction = (action) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = action();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const cancel = new AbortController();

  // render attaches local buttons synchronously and returns true only after
  // presentation. The host calls a button later, on an actual private click.
  function offer(report, data, render) {
    const signal = report?.signal;
    const valid = () =>
      signal instanceof AbortSignal && !signal.aborted && !cancel.signal.aborted && matches();
    if (
      !valid() ||
      report?.workerId !== workerId ||
      report.project !== project ||
      !eligibleOffer(report, data)
    )
      return false;
    const token = randomUUID();
    let shown = false;
    function decide(choice) {
      if (!shown || !valid()) return false;
      const since = choice === "active" ? new Date(now()).toISOString() : null;
      return (
        db
          .prepare(
            `UPDATE pact0_choice SET state=?, since=?
        WHERE worker=? AND project=? AND token=? AND state='shown'`
          )
          .run(choice, since, ...pair, token).changes === 1
      );
    }
    shown = transaction(() => {
      if (!valid() || row()) return false;
      if (
        render(
          Object.freeze({
            question,
            detail:
              "Get private alerts here for matching free jobs, changes and decisions. Checks only run when you open a chat.",
            accept: () => decide("active"),
            decline: () => decide("declined"),
          })
        ) !== true
      )
        return false;
      db.prepare("INSERT INTO pact0_choice(worker,project,token,state) VALUES (?,?,?,'shown')").run(
        ...pair,
        token
      );
      return true;
    });
    return shown;
  }

  // At most one private check per invocation. A later chat supersedes a
  // slower one. No transaction spans a network request or a user's decision.
  async function check({ signal, getKey, request = fetch, render }) {
    const off = { state: "off" };
    if (
      !matches() ||
      !(signal instanceof AbortSignal) ||
      signal.aborted ||
      cancel.signal.aborted ||
      typeof render !== "function"
    )
      return off;
    const initial = db
      .prepare(
        `UPDATE pact0_choice SET attempt=attempt+1
      WHERE worker=? AND project=? AND state='active' RETURNING since, attempt, retry`
      )
      .get(...pair);
    if (!initial) return off;
    const combined = AbortSignal.any([signal, cancel.signal]);
    const current = () => {
      if (combined.aborted || !matches()) return false;
      const latest = row();
      return latest?.state === "active" && latest.attempt === initial.attempt;
    };
    const wait = initial.retry - now();
    if (wait > 0) return { state: "delayed", retryAfterMs: wait };
    let apiKey;
    try {
      apiKey = await getKey(workerId);
    } catch {
      return current() ? { state: "reconnect" } : off;
    }
    if (!current()) return off;
    const result = await checkUpdates({
      workerId,
      apiKey,
      signal: combined,
      now,
      consent: { workerId, since: initial.since, scope: "worker" },
      request(url, init) {
        if (!current()) throw Error("Check stopped");
        return request(url, init);
      },
    });
    return transaction(() => {
      if (result.state === "delayed") {
        db.prepare(
          "UPDATE pact0_choice SET retry=max(retry,?) WHERE worker=? AND project=? AND state='active'"
        ).run(now() + result.retryAfterMs, ...pair);
      }
      if (!current()) return off;
      if (result.state !== "ok") return result;
      // Only a new snapshot may supply an alert. Store receipt IDs,
      // never a task, a previous deadline or a message to replay on failure.
      const seen = db.prepare("SELECT 1 FROM pact0_displayed WHERE worker=? AND project=? AND receipt=?");
      const fresh = result.updates.filter(
        (ref) => (!ref.due || Date.parse(ref.due) > now()) && !seen.get(...pair, ref.receipt_id)
      );
      if (!fresh.length) return { state: "ok", added: 0 };
      const receipts = fresh.map((ref) => ref.receipt_id);
      if (render(fresh) !== true) return { state: "undelivered" };
      const put = db.prepare("INSERT INTO pact0_displayed(worker,project,receipt) VALUES (?,?,?)");
      for (const id of receipts) put.run(...pair, id);
      return { state: "ok", added: receipts.length };
    });
  }

  // Revocation works even if the worker has lost its key. A storage error
  // stops this instance and propagates. The UI must not confirm a durable stop.
  function stop() {
    if (!matches(true)) return false;
    cancel.abort();
    transaction(() => {
      db.prepare(
        `INSERT INTO pact0_choice(worker,project,token,state) VALUES (?,?,'','stopped')
        ON CONFLICT(worker,project) DO UPDATE SET state='stopped',token='',since=NULL,retry=0`
      ).run(...pair);
      db.prepare("DELETE FROM pact0_displayed WHERE worker=? AND project=?").run(...pair);
    });
    return true;
  }
  return { privateHere: () => matches(), offer, check, stop };
}
