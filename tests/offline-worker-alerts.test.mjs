import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../examples/offline-worker-alerts/", import.meta.url));
const sample = JSON.parse(readFileSync(join(dir, "task.json"), "utf8"));
const privateSession = {
  PACT0_TEST_WORKER: "test-original",
  PACT0_TEST_PROJECT: "A",
  PACT0_TEST_RECEIPT: "test-change-1",
};

// Give each worker its own directory. Do not copy the event or inherit any keys.
function receiver(t) {
  const box = mkdtempSync(join(realpathSync(tmpdir()), "offline-receiver-"));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const file = join(box, "receiver.mjs");
  const task = join(box, "task.json");
  copyFileSync(join(dir, "receiver.mjs"), file);
  function run(env = privateSession, allowTask = true) {
    // Deny writes and child processes. In identity tests deny even a task read.
    const options = ["--permission", "--allow-fs-read=" + file];
    if (allowTask) options.push("--allow-fs-read=" + task);
    const result = spawnSync(process.execPath, [...options, file], {
      env, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"],
    });
    assert.ifError(result.error);
    return { exit: result.status, out: result.stdout, error: result.stderr };
  }
  return { run, set: value => writeFileSync(task, JSON.stringify(value)) };
}

test("a fresh process returns the deadline on its own task, even after it changes", t => {
  const { run, set } = receiver(t);
  for (const due of [sample.verdict.resubmit_by, "2030-01-02T09:08:07.654Z"]) {
    set({ ...sample, verdict: { ...sample.verdict, resubmit_by: due } });
    assert.deepEqual(run(), { exit: 0, out: due + "\n", error: "" });
  }
});

test("reject a missing or different session before opening the task", t => {
  const { run, set } = receiver(t);
  set(sample);
  for (const env of [{}, ...Object.keys(privateSession).map(k => ({ ...privateSession, [k]: "test-other" }))]) {
    assert.deepEqual(run(env, false), { exit: 2, out: "", error: "Check the test session.\n" });
  }
  assert.equal(run(privateSession, false).exit, 3);
});

test("an absent, mismatched, closed or invalid task produces no acknowledgement or details", t => {
  const { run, set } = receiver(t);
  const closed = { exit: 3, out: "", error: "Check the fictional task.\n" };
  assert.deepEqual(run(), closed);
  for (const patch of [
    { simulated: false }, { worker_id: "test-other" }, { project: "B" }, { receipt_id: "test-change-2" },
    { state: "submitted" }, { verdict: null }, { verdict: { ...sample.verdict, kind: "approved" } },
    ...["private text", "2030-01-01T09:00:00.000Z", "2029-12-31T23:59:59.999Z",
      "2030-02-31T01:00:00.000Z"].map(resubmit_by => ({ verdict: { ...sample.verdict, resubmit_by } })),
  ]) {
    set({ ...sample, ...patch });
    assert.deepEqual(run(), closed);
  }
});
