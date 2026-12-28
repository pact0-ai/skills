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

test("a verified phone post leaves a scoped return line even with only the phone skill installed", () => {
  const skill = name => readFileSync(new URL(`../plugins/pact0/skills/${name}/SKILL.md`, import.meta.url), "utf8");
  const phone = skill("verify-phone-fix");
  const receipt = phone.split("## Keep the result tied to this test")[1];
  assert.ok(receipt && receipt.includes("Only after a verified post"));
  const base = skill("second-opinion").match(/^> Check Pact0 job \[ID\].+$/m)?.[0];
  assert.ok(base && base.includes("without listing my jobs") && base.endsWith("Leave the verdict to me."));
  const prompt = receipt.match(/^> Check Pact0 job \[ID\].+$/m)?.[0];
  assert.ok(prompt?.startsWith(base));
  assert.match(prompt, /requested phone and build/);
  assert.match(prompt, /both builds run on the same physical phone/);
  assert.doesNotMatch(prompt, /https?:|task_ref|claim_id|api_key/i);
  assert.match(receipt.replace(/\s+/g, " "), /Keep the release decision time private/);
});

test("a return suggestion starts no automatic watch and respects an earlier decision", () => {
  for (const file of ["verify-phone-fix/post.md", "second-opinion/post.md", "second-opinion/SKILL.md"]) {
    const text = readFileSync(new URL(`../plugins/pact0/skills/${file}`, import.meta.url), "utf8").replace(/\s+/g, " ");
    assert.match(text, /no watcher starts automatically/i);
    assert.match(text, /tomorrow or sooner if the decision is due/);
    assert.match(text, /Never schedule a check/);
  }
});
