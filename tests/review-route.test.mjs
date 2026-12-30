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
  assert.match(part, /that account posted the job.*Step 6 of \[post\.md\]\(post\.md\) says what counts as their decision.*`accept_claim` or `request_changes`.*`claim_id` and `evidence_id`/);
  // A small model offers the first way it reads. Most accounts that post from a terminal have no owner who could sign in.
  assert.match(part, /delivery\.evidence_id`\. Otherwise omit the step and any review link\. - Did `post\.sh read` or this session's own Pact0 connection show the answer\?/);
  assert.match(request, /Never judge the work for the user\. A verdict goes out only in their own words, for the version they have read/);
  // "Unlinked" and "the original agent" told a person nothing: any new chat on the same computer can pass on their decision.
  assert.match(file("README.md").replace(/\s+/gu, " "), /open the answer link, or paste the line your agent gave you into a new chat on the same computer or with the same connection.*If your agent made the account itself, tell that chat to approve the answer, or what is missing.*Reading the answer never approves it/i);
});
