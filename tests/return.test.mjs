import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the general skill verifies the job and poster access before either delivery read", () => {
  const skill = readFileSync(new URL("../skills/pact0/SKILL.md", import.meta.url), "utf8")
    .replace(/\s+/g, " ");
  // Check the first occurrence so a repeated safe example cannot hide an earlier read.
  const position = (instruction) => {
    const index = skill.indexOf(instruction);
    assert.notEqual(index, -1, `Missing instruction: ${instruction}`);
    return index;
  };
  const known = position("**Have the ID?**");
  const byId = position("For this read, a saved or requester-supplied ID is enough. Compare the original brief if available.");
  const lost = position("**Lost the ID?**");
  const recover = position("Require the original brief, posting time, amount, audience and any deadline to match. If you cannot verify them, stop and ask for the ID.");
  const verify = position("Verify the returned ID exactly matches the ID used for this read.");
  assert.ok(known < byId && byId < lost && lost < recover && recover < verify, "Keep ID-only access separate from recovery");
  const stop = position("Stop on mismatch or uncertainty.");
  const missing = position("lacks `poster_claim.claim_id`");
  const reconnect = position("reconnect the original account. Stop there.");
  assert.ok(verify < stop && stop < missing && missing < reconnect, "Check job and access in order");
  assert.doesNotMatch(
    skill.slice(0, reconnect),
    /\bget_delivery\b|\/api\/v1\/claims\/[^/\s]+\/delivery\b/,
    "Stop on mismatch or lost access before a delivery read, regardless of Markdown or placeholder style",
  );
  for (const read of ["`get_delivery`", "/api/v1/claims/<claim_id>/delivery"]) {
    assert.ok(reconnect < position(read), `Stop on mismatch or lost access before ${read}`);
  }
});
