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
  // Named, the skill opened in 9 of 9 new sessions of a small model. "Check Pact0 job ..." alone opened it in 1 of 6,
  // and one of the others told the user that there was nothing to read.
  const line = (text, name) => text.match(new RegExp(`^> Use Pact0’s ${name} skill to check job \\[ID\\] without listing my jobs\\. (.+)$`, "m"))?.[1];
  const base = line(skill("second-opinion"), "second-opinion");
  assert.equal(base, "Show me the answer and review deadline. Leave the verdict to me.");
  const prompt = line(receipt, "verify-phone-fix");
  assert.ok(prompt?.startsWith(base));
  assert.match(prompt, /requested phone and build/);
  assert.match(prompt, /both builds run on the same physical phone/);
  assert.doesNotMatch(prompt, /https?:|task_ref|claim_id|api_key/i);
  assert.match(receipt.replace(/\s+/g, " "), /Keep the release decision time private/);
  // An account that only connects here didn't post the job, while the one that did is saved on this very computer.
  assert.match(receipt.replace(/\s+/g, " "), /read the job with `get_job` if that tool is listed\. If it isn't, or shows no `poster_claim` on a job that isn't `open`, read it as in step 5 of \[post\.md\]\(post\.md\)\. Step 6 there passes on their decision\./);
  const lookup = skill("second-opinion").replace(/\s+/g, " ");
  assert.match(lookup, /No Pact0 tool listed, or no `poster_claim` on a job that isn't `open`\? Run `sh "<this skill's folder>\/post\.sh" read <job_id>` instead/);
  assert.match(lookup, /Skip `list_my_jobs` and `list` entirely for this check/);
  // The strict checks belong to the tools. The script keeps no saved request to compare with.
  assert.match(lookup, /Read the one the user means, and ask if more than one fits\. If they don't want their jobs listed, ask for the link\. - \*\*Lost it, with Pact0's tools\?\*\* Use `list_my_jobs` with the original private `task_ref`/);
  assert.match(lookup, /One exception: the user's own Pact0 answer link may be shown to them and read for its job ID\./);
  assert.match(lookup, /from `poster_claim\.auto_release_at` or, with `post\.sh read`, from its first line, `decision:`, which is read last\./);
  assert.match(lookup, /Closed status alone does not tell you who approved it\. The first line of `post\.sh read`, `decision:`, does\./);
});

test("a return suggestion starts no automatic watch and respects an earlier decision", () => {
  for (const file of ["verify-phone-fix/post.md", "second-opinion/post.md", "second-opinion/SKILL.md"]) {
    const text = readFileSync(new URL(`../plugins/pact0/skills/${file}`, import.meta.url), "utf8").replace(/\s+/g, " ");
    assert.match(text, /no watcher starts automatically/i);
    assert.match(text, /tomorrow or sooner if the decision is due/);
    assert.match(text, /Never schedule a check/);
  }
});
