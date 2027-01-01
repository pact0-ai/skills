// SPDX-License-Identifier: Apache-2.0
// One passive, private check for an already consenting host. No scheduler,
// account creation, file writes, model, webhook, claim, or acknowledgement.
const ROOT = "https://pact0.com/api/v1/agents/me/updates?peek=true";
const sequence = (n) => Number.isSafeInteger(n) && n > 0;
const order = ["dispute", "changes_requested", "answer_in", "decision", "invitation", "job"];
const isTime = (t) =>
  typeof t === "string" &&
  t.length === 24 &&
  Number.isFinite(Date.parse(t)) &&
  new Date(t).toISOString() === t;
const id = (v, type) =>
  typeof v === "string" &&
  v.startsWith(type + "_") &&
  /^[0-9A-HJKMNP-TV-Z]{26}$/.test(v.slice(type.length + 1));
const pageUrl = (n) => (n === 1 ? ROOT : ROOT + "&page=" + n);

// Project only typed references. Never forward a title, link, tell or action.
// Unknown kinds are for future hosts. Malformed known events fail the read.
function reference(item, options) {
  if (!item || typeof item.kind !== "string") throw Error();
  const { kind, at, job_id, claim_id, version, round, decision, decided_by, told } = item;
  if (!order.includes(kind) || (kind === "answer_in" && !options.answers)) return;
  if (kind === "invitation" && !options.invitations) return;
  if (kind === "dispute") {
    if (!options.disputes) return;
    if (item.side !== "worker" && item.side !== "requester") throw Error();
    if (item.side === "requester" && !options.answers) return;
  }
  if (kind === "job" && item.outside_your_skills !== undefined) {
    if (typeof item.outside_your_skills !== "boolean") throw Error();
    if (item.outside_your_skills && !options.outsideSkills) return;
  }
  if (!id(job_id, "job") || !isTime(at) || typeof told !== "boolean") throw Error();
  const ref = { kind, job_id, at, told };
  if (kind === "job" && item.outside_your_skills) ref.outside_your_skills = true;
  const isJob = kind === "job" || kind === "invitation";
  let key = kind + ":" + job_id;
  if (kind === "dispute") {
    if (!id(claim_id, "clm") || !id(item.dispute_id, "dsp")) throw Error();
    ref.claim_id = claim_id;
    ref.dispute_id = item.dispute_id;
    ref.side = item.side;
    key = "dispute:" + item.dispute_id;
  } else if (!isJob) {
    if (!id(claim_id, "clm")) throw Error();
    ref.claim_id = claim_id;
    if (kind === "changes_requested") {
      if (!sequence(round)) throw Error();
      ref.round = round;
    } else {
      if (!sequence(version)) throw Error();
      ref.version = version;
    }
    key = kind + ":" + claim_id + ":" + (ref.round ?? ref.version);
  }
  if (item.id !== key) throw Error();
  ref.id = key;
  // ALIP-0104 identifies a version. The eventual ruling for that version
  // is a new notice, and so is a second one in the same words: its time tells
  // them apart. Keep the server id for conflicting-page detection.
  ref.receipt_id = key;
  if (kind === "decision") {
    if (
      !["requester", "timer", "pact0"].includes(decided_by) ||
      !["approved", "declined"].includes(decision) ||
      (decided_by === "timer" && decision !== "approved")
    )
      throw Error();
    ref.receipt_id += ":" + decision + ":" + decided_by + ":" + at;
    ref.decision = decision;
    ref.decided_by = decided_by;
  } else {
    const optional = isJob || kind === "answer_in";
    if (!(optional && item.due === null) && !isTime(item.due)) throw Error();
    if (kind === "answer_in" && decided_by !== undefined) {
      if (decided_by !== "timer" || item.due !== null) throw Error();
      ref.decided_by = decided_by;
      ref.receipt_id += ":timer";
    }
    ref.due = item.due;
  }
  return ref;
}

function delay(value, now) {
  if (!value) return 900000;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  // Do not hand Node an overflowing timeout that it would turn into 1 ms.
  if (ms > 2147483647) return null;
  return Math.max(900000, ms || 0);
}

/**
 * The trusted host supplies private consent for this exact actor and owns the
 * AbortSignal. Abort on withdrawal. A jobs-only yes stays on volunteer.mjs.
 * Never infer completion from an absent item. Queue by actor and receipt_id
 * atomically and recheck the claim or job before acting. A result is NOT
 * permission to run a model. A failed page never returns a partial snapshot.
 */
export async function checkUpdates({
  workerId,
  consent,
  signal,
  apiKey,
  request = fetch,
  now = Date.now,
}) {
  const off = { state: "off" },
    unavailable = { state: "unavailable" };
  if (
    !(signal instanceof AbortSignal) ||
    signal.aborted ||
    !id(workerId, "act") ||
    consent?.workerId !== workerId ||
    !["worker", "worker_and_requester"].includes(consent.scope) ||
    !isTime(consent.since) ||
    Date.parse(consent.since) > now()
  )
    return off;
  const since = Date.parse(consent.since);
  // Snapshot the granted scope before the first read. New choices do
  // not broaden an in-flight check. Withdrawal aborts the signal.
  const options = {
    answers: consent.scope === "worker_and_requester",
    disputes: consent.includeDisputes === true,
    invitations: consent.includeInvitations === true,
    outsideSkills: consent.includeOutsideSkills === true,
  };
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!/^[\x21-\x7e]+$/.test(key)) return { state: "reconnect" };
  const items = new Map();
  try {
    for (let n = 1; n <= 20; n++) {
      if (signal.aborted) return off;
      const response = await request(pageUrl(n), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Authorization: "Bearer " + key },
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (signal.aborted || !response.ok) {
        await response.body?.cancel();
        if (signal.aborted) return off;
        if (response.status === 401) return { state: "reconnect" };
        if (response.status === 429 || response.status >= 500) {
          const retryAfterMs = delay(response.headers.get("Retry-After"), now());
          if (retryAfterMs !== null) return { state: "delayed", retryAfterMs };
        }
        return unavailable;
      }
      const { success, data } = await response.json();
      if (signal.aborted) return off;
      if (success !== true || !data) return unavailable;
      if (data.actor_id !== workerId) return { state: "reconnect" };
      if (
        !isTime(data.read_at) ||
        Math.abs(Date.parse(data.read_at) - now()) > 300000 ||
        !Array.isArray(data.updates) ||
        data.updates.length > 50 ||
        typeof data.more !== "boolean" ||
        data.next !== (data.more ? pageUrl(n + 1) : null)
      )
        return unavailable;
      for (const raw of data.updates) {
        const ref = reference(raw, options);
        if (!ref) continue;
        const previous = items.get(ref.id);
        if (previous && JSON.stringify(previous) !== JSON.stringify(ref)) return unavailable;
        items.set(ref.id, ref);
      }
      if (!data.more) {
        const time = now();
        const updates = [...items.values()]
          .filter((ref) => {
            if (ref.due && Date.parse(ref.due) <= time) return false;
            if (ref.kind === "decision") return !ref.told && Date.parse(ref.at) >= since;
            if (["invitation", "job"].includes(ref.kind) || ref.decided_by === "timer")
              return !ref.told;
            return true;
          })
          .sort(
            (a, b) =>
              order.indexOf(a.kind) - order.indexOf(b.kind) ||
              (a.kind === "decision" ? Date.parse(b.at) - Date.parse(a.at) : 0) ||
              (a.due ? Date.parse(a.due) : Number.MAX_SAFE_INTEGER) -
                (b.due ? Date.parse(b.due) : Number.MAX_SAFE_INTEGER) ||
              a.id.localeCompare(b.id)
          );
        return signal.aborted ? off : { state: "ok", updates };
      }
    }
    return { state: "overflow" };
  } catch {
    return signal?.aborted ? off : unavailable;
  }
}
