// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { openWorkerSession } from "../examples/private-worker/session.mjs";
import { question } from "../examples/private-worker/worker-inbox.mjs";

const workerId = "act_" + "1".repeat(26),
  claimId = "clm_" + "2".repeat(26);
const now = Date.parse("2027-01-01T10:00:00.000Z");
const iso = (delta = 0) => new Date(now + delta).toISOString();
const evidence = {
  id: "evd_" + "3".repeat(26),
  claim_id: claimId,
  type: "artifact",
  is_canonical: true,
  version: 1,
  submitted_at: iso(),
  next_step: 'Delivered. The requester judges it. "' + question + '"',
};
const meta = {
  operation: "submit_evidence",
  authorized: true,
  claimId,
  transport: "rest",
  fresh: true,
  oneOff: false,
};
const shown = { shown: true, workDue: false, jobQuestion: false };

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const chat = {
    ownerId: "owner",
    chatId: "first",
    privateChat: true,
    auth: "worker_key",
    workerId,
    project: "project",
  };
  const log = [],
    keys = [],
    alerts = [],
    cards = [];
  const ctrl = new AbortController();
  const options = {
    current: () => chat,
    db,
    signal: ctrl.signal,
    now: () => now,
    getKey: (id) => {
      keys.push(id);
      return "example";
    },
    request(url, init) {
      assert.equal(url, "https://pact0.com/api/v1/agents/me/updates?peek=true");
      assert.equal(init.redirect, "error");
      assert.equal(init.method, "GET");
      log.push("read");
      return Response.json({
        success: true,
        data: {
          actor_id: workerId,
          read_at: iso(),
          more: false,
          next: null,
          updates: [
            {
              kind: "changes_requested",
              id: "changes_requested:" + claimId + ":1",
              claim_id: claimId,
              job_id: "job_" + "4".repeat(26),
              round: 1,
              at: iso(),
              due: iso(3600000),
              told: false,
            },
          ],
        },
      });
    },
  };
  const open = () => openWorkerSession(options);
  const alert = (rows) => {
    alerts.push(...rows);
    return true;
  };
  const dispatch = () => {
    log.push("send");
    return { success: true, data: structuredClone(evidence) };
  };
  const present = (data) => {
    log.push("receipt");
    assert.equal(data.claim_id, claimId);
    return shown;
  };
  const choice = (card) => {
    log.push("choice");
    cards.push(card);
    return true;
  };
  return { db, chat, options, open, alert, dispatch, present, choice, ctrl, log, keys, alerts, cards };
}

test("reference files match the tested server-side source release", () => {
  for (const [file, hash] of [
    ["updates", "0e887459962298347bc7166ecae9ceb6e0a75a33eee26e5bff34f30b7392331f"],
    ["worker-inbox", "80474ec00fa2793d02b4d09fb09e2d8871ea4365f52613be2abc5db49ed01589"],
  ]) {
    const source = readFileSync(new URL("../examples/private-worker/" + file + ".mjs", import.meta.url));
    assert.equal(createHash("sha256").update(source).digest("hex"), hash);
  }
});

test("no tools for shared or unknown chats, including on an existing connection", async (t) => {
  const f = fixture(t),
    existing = f.open();
  for (const diff of [
    { privateChat: false },
    { privateChat: undefined },
    { ownerId: null },
    { chatId: "" },
    { workerId: "" },
    { project: "" },
  ]) {
    const original = { ...f.chat };
    Object.assign(f.chat, diff);
    assert.equal(f.open(), null);
    assert.deepEqual(
      await existing.run({ ...meta, operation: "get_status" }, f.dispatch, f.present, f.choice),
      { state: "off" },
    );
    assert.equal((await existing.onChatStart(f.alert)).state, "off");
    Object.assign(f.chat, original);
  }
  for (const name of ["chatId", "workerId", "ownerId", "project", "auth"]) {
    const prev = f.chat[name];
    f.chat[name] = "changed";
    assert.equal((await existing.run(meta, f.dispatch, f.present, f.choice)).state, "off");
    f.chat[name] = prev;
  }
  f.chat.auth = "oauth";
  assert.equal(f.open().run, undefined);
  assert.deepEqual([f.keys, f.log], [[], []]);
});

for (const transport of ["rest", "mcp"])
  test(transport + " receipt, deliberate yes, one alert, stop even after key loss", async (t) => {
    const f = fixture(t),
      client = f.open();
    const send = async (args) => {
      const result = await f.dispatch(args);
      return transport === "rest" ? result : { structuredContent: result.data, isError: false, content: [] };
    };
    assert.deepEqual(await client.run({ ...meta, transport }, send, f.present, f.choice), {
      state: "shown",
      offered: true,
    });
    assert.deepEqual(f.log, ["send", "receipt", "choice"]);
    assert.equal(f.cards[0].question, question);
    assert.equal((await f.open().onChatStart(f.alert)).state, "off");
    assert.equal(f.cards[0].accept(), true);
    assert.equal(f.cards[0].decline(), false);
    assert.equal((await client.onChatStart(f.alert)).state, "off");
    f.chat.chatId = "second";
    f.chat.project = "another";
    assert.equal((await f.open().onChatStart(f.alert)).state, "off");
    f.chat.project = "project";
    const next = f.open();
    assert.equal((await next.onChatStart(f.alert)).added, 1);
    assert.equal((await next.onChatStart(f.alert)).state, "off");
    f.chat.chatId = "third";
    assert.equal((await f.open().onChatStart(f.alert)).added, 0);
    assert.equal(f.alerts.length, 1);
    assert.equal(f.alerts[0].due, iso(3600000));
    f.chat.auth = null;
    assert.equal(f.open().stop(), true);
    f.chat.auth = "worker_key";
    assert.equal((await f.open().onChatStart(f.alert)).state, "off");
    assert.deepEqual(f.keys, [workerId, workerId, workerId]);
  });

test("decline survives a new instance and does not start a check", async (t) => {
  const f = fixture(t);
  await f.open().run(meta, f.dispatch, f.present, f.choice);
  assert.equal(f.cards[0].decline(), true);
  f.chat.chatId = "later";
  assert.equal((await f.open().onChatStart(f.alert)).state, "off");
  assert.equal((await f.open().run(meta, f.dispatch, f.present, f.choice)).offered, false);
  assert.deepEqual(f.log, ["send", "receipt", "choice", "send", "receipt"]);
});

test("permission and receipt provenance are required, priority suppresses the question", async (t) => {
  const f = fixture(t),
    client = f.open();
  for (const diff of [
    { authorized: false },
    { operation: "claim_job" },
    { claimId: null },
    { transport: "other" },
  ]) {
    assert.equal((await client.run({ ...meta, ...diff }, f.dispatch, f.present, f.choice)).state, "off");
  }
  assert.deepEqual(f.keys, []);
  for (const diff of [{ fresh: false }, { fresh: undefined }, { oneOff: true }, { oneOff: undefined }]) {
    assert.equal((await client.run({ ...meta, ...diff }, f.dispatch, f.present, f.choice)).offered, false);
  }
  for (const flags of [{ workDue: true }, { jobQuestion: true }, { workDue: undefined }]) {
    assert.equal(
      (await client.run(meta, f.dispatch, () => ({ ...shown, ...flags }), f.choice)).offered,
      false,
    );
  }
  for (const patch of [
    { next_step: "Done", title: evidence.next_step },
    { next_step: 'Ask them: "Shall I check for revisions to this claim?"' },
    { next_call: { why: evidence.next_step } },
    { is_canonical: false },
  ]) {
    const send = () => ({ success: true, data: { ...evidence, ...patch } });
    assert.equal((await client.run(meta, send, f.present, f.choice)).offered, false);
  }
  for (const result of [
    { success: false, data: evidence },
    { success: true, data: { ...evidence, claim_id: "wrong" } },
    { content: [evidence] },
  ]) {
    assert.equal((await client.run(meta, () => result, f.present, f.choice)).state, "unconfirmed");
  }
  assert.equal(
    (
      await client.run(
        { ...meta, transport: "mcp" },
        () => ({ isError: true, structuredContent: evidence }),
        f.present,
        f.choice,
      )
    ).state,
    "unconfirmed",
  );
  assert.equal(f.cards.length, 0);
});

test("losing privacy during key lookup or delivery never discloses a response", async (t) => {
  const f = fixture(t);
  const client = openWorkerSession({
    ...f.options,
    getKey: async () => {
      f.chat.privateChat = false;
      return "dummy";
    },
  });
  assert.equal((await client.run(meta, f.dispatch, f.present, f.choice)).state, "off");
  assert.deepEqual(f.log, []);
  f.chat.privateChat = true;
  const pending = f.open().run(
    meta,
    () => {
      f.ctrl.abort();
      return f.dispatch();
    },
    f.present,
    f.choice,
  );
  assert.equal((await pending).state, "unconfirmed");
  assert.deepEqual(f.log, ["send"]);
  assert.equal(f.open(), null);
});

test("a stale card cannot give consent and UI failure cannot cause a second delivery", async (t) => {
  const f = fixture(t),
    client = f.open();
  const broken = () => {
    throw Error("UI unavailable");
  };
  assert.equal((await client.run(meta, f.dispatch, f.present, broken)).choiceUnavailable, true);
  assert.deepEqual(f.log, ["send", "receipt"]);
  assert.equal((await client.run(meta, f.dispatch, broken, f.choice)).state, "unshown");
  assert.equal(f.cards.length, 0);
  await client.run(meta, f.dispatch, f.present, f.choice);
  f.ctrl.abort();
  assert.equal(f.cards[0].accept(), false);
});

test("status and home use their own verified result fields only", async (t) => {
  for (const operation of ["home", "get_status"]) {
    const f = fixture(t);
    const offer = 'You get no updates: "' + question + '"';
    const data =
      operation === "home"
        ? {
            your_account: { id: workerId, status: "identity_verified" },
            open_claims: [],
            work_to_judge: [],
            active_disputes: [],
            what_to_do_next: [offer],
          }
        : {
            status: "identity_verified",
            auto_claim_status: "completed",
            open_claims: [],
            next_call: { why: offer },
          };
    const client = f.open();
    const res = await client.run(
      { ...meta, operation, claimId: undefined },
      () => ({ success: true, data }),
      () => shown,
      f.choice,
    );
    assert.deepEqual(res, { state: "shown", offered: true });
    assert.equal(f.cards.length, 1);
  }
});

test("no alert when the audience changes during a private check", async (t) => {
  const f = fixture(t);
  await f.open().run(meta, f.dispatch, f.present, f.choice);
  assert.equal(f.cards[0].accept(), true);
  f.chat.chatId = "second";
  const request = f.options.request;
  f.options.request = (...args) => {
    f.chat.privateChat = false;
    return request(...args);
  };
  assert.equal((await f.open().onChatStart(f.alert)).state, "off");
  assert.deepEqual(f.alerts, []);
});

test("failed key access never looks like a lost submission", async (t) => {
  const f = fixture(t);
  const fail = async () => {
    throw Error("not available");
  };
  for (const getKey of [fail, () => "", () => " ", () => "invalid key"]) {
    const client = openWorkerSession({ ...f.options, getKey });
    assert.deepEqual(await client.run(meta, f.dispatch, f.present, f.choice), { state: "reconnect" });
  }
  assert.deepEqual(f.log, []);
  assert.deepEqual(await f.open().run(meta, fail, f.present, f.choice), { state: "unconfirmed" });
  const revoked = openWorkerSession({
    ...f.options,
    getKey: () => {
      f.ctrl.abort();
      return fail();
    },
  });
  assert.deepEqual(await revoked.run(meta, f.dispatch, f.present, f.choice), { state: "off" });
  assert.deepEqual(f.log, []);
});

test("read-only preference storage cannot block delivery or bypass privacy", async (t) => {
  const f = fixture(t);
  f.db.exec("PRAGMA query_only=ON");
  const client = f.open();
  assert.equal((await client.onChatStart(f.alert)).state, "unavailable");
  assert.deepEqual(f.keys, []);
  const result = await client.run(meta, f.dispatch, f.present, f.choice);
  assert.deepEqual(result, { state: "shown", offered: false, choiceUnavailable: true });
  assert.deepEqual(f.log, ["send", "receipt"]);
  assert.equal(client.stop(), false);
  f.chat.privateChat = false;
  assert.equal(f.open(), null);
  assert.equal((await client.run(meta, f.dispatch, f.present, f.choice)).state, "off");
  assert.deepEqual(f.keys, [workerId]);
  assert.deepEqual(f.log, ["send", "receipt"]);
});

test("no preference writes on open, or when the host only needs the receipt", async (t) => {
  const f = fixture(t);
  const client = f.open();
  assert.equal((await client.run(meta, f.dispatch, f.present)).state, "shown");
  assert.deepEqual(f.log, ["send", "receipt"]);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM sqlite_master").get().n, 0);
});
