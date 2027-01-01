// Offline test worker. Only the host can authorize and initiate a start.
// Never run in a real worker directory or with real credentials.
import { readFileSync } from "node:fs";

const {
  PACT0_TEST_WORKER: worker,
  PACT0_TEST_PROJECT: project,
  PACT0_TEST_RECEIPT: receipt,
} = process.env;

// Check the simulated binding supplied by the host before touching the task.
// This exercise accepts only the original fictional worker and receipt.
if (worker !== "test-original" || project !== "A" || receipt !== "test-change-1") {
  console.error("Check the test session.");
  process.exitCode = 2;
} else {
  try {
    const task = JSON.parse(readFileSync(new URL("./task.json", import.meta.url), "utf8"));
    const due = task?.verdict?.resubmit_by;
    if (
      task?.simulated !== true || task.worker_id !== worker ||
      task.project !== project || task.receipt_id !== receipt ||
      task.state !== "in_progress" || task.verdict?.kind !== "changes_requested" ||
      typeof due !== "string" || !(Date.parse(due) > Date.parse("2030-01-01T09:00:00.000Z")) ||
      new Date(due).toISOString() !== due
    ) throw new Error();
    // Only the private test controller should see this. It decides when to acknowledge.
    console.log(due);
  } catch {
    console.error("Check the fictional task.");
    process.exitCode = 3;
  }
}
