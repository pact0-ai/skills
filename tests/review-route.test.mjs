import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../plugins/pact0/", import.meta.url);
const file = path => readFileSync(new URL(path, root), "utf8");
const plain = name => file(`skills/${name}/SKILL.md`).replace(/\s+/gu, " ");
const request = plain("second-opinion");

test("returning requesters see a private review route only for the matching open submission", () => {
  const part = request.split("**Where to review.** ")[1]?.split("For a release check,")[0];
  assert.match(request, /If either ID differs.*do not repeat.*unrelated ID.*no verdict.*changes.*Stop there/i);
  assert.ok(part);
  assert.match(part, /free job.*poster_claim.state.*submitted.*future UTC deadline/);
  assert.match(part, /matching job and claim IDs.*served.*delivery.version.*delivery.evidence_id/);
  assert.match(part, /private chat.*confirms.*owner account/);
  assert.match(part, /https:\/\/pact0\.com\/dashboard\/buyer\/claims\/<claim_id>/);
  assert.match(part, /only.*poster_claim.claim_id.*clm_.*26/);
  assert.match(part, /Never.*brief.*answer/);
  assert.match(part, /unlinked or unknown.*original posting agent.*version.*approv.*changes/);
  assert.match(part, /Approval is final.*recheck.*version/);
  assert.match(request, /Never submit a verdict here/);
  assert.match(file("README.md").replace(/\s+/gu, " "), /unlinked.*original agent.*Reading.*never approves/i);
});
