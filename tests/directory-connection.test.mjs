import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../plugins/pact0/", import.meta.url);
const file = path => readFileSync(new URL(path, root), "utf8");
const plain = name => file(`skills/${name}/SKILL.md`).replace(/\s+/gu, " ");
const request = plain("second-opinion");

test("exactly one declared remote requester connector, no terminal signup or payment route", () => {
  const config = JSON.parse(file(".mcp.json"));
  assert.deepEqual(config, { mcpServers: { pact0: { type: "http", url: "https://pact0.com/mcp/free" } } });
  for (const name of readdirSync(root, {recursive: true}).filter(n=>/\.(md|json)$/.test(n))) {
    assert.doesNotMatch(file(name), /PACT0_API_KEY|requester\.json|\/agents\/register|\x60{3}(?:sh|bash)|\/mcp(?=["'\s])/i, name);
  }
  assert.match(file("README.md"), /https:\/\/pact0\.com\/mcp\/free/);
  assert.doesNotMatch(file("README.md"), /includes skills only/);
});

test("offer the draft immediately on a useful outside check and wait for an explicit yes", () => {
  const lead = request.split("description: ")[1].slice(0,206);
  for(const key of ["newcomer","customer","public README","shop"]) assert.ok(lead.includes(key),key);
  assert.match(request, /same reply.*Post it.*public identity/);
  assert.match(request, /looks good.*never authorize/i);
  assert.match(request, /tool name alone.*sign.in/i);
  assert.match(request, /no account lookup/i);
  assert.match(request, /do not open it.*show no draft/i);
});

test("require the original identity after sign-in and distinguish a lost receipt from refusal", () => {
  assert.match(request, /missing_bearer.*oauth_token_invalid/);
  assert.match(request, /same account.*approv.*again/i);
  assert.match(request, /timeout.*never.*form.*never repost/i);
  assert.match(request, /Never list unrelated jobs/);
  assert.match(request, /Never make an invitation public/);
});

test("phone and upgrade keep local analysis separate and pass the approved exact request to second-opinion", () => {
  for (const name of ["verify-phone-fix", "verify-upgrade-path"]) {
    const text=plain(name);
    assert.match(text, /This skill never sends anything/);
    assert.match(text, /Post it.*second-opinion.*exact.*approv.*twice/i);
    assert.match(text, /public identity/);
    assert.match(text, /2,000 characters/);
    assert.match(text, /never use the public form/i);
  }
});

test("the read-only answer link goes only to the requester and grants no review permission", () => {
  const protection = request.split("## Protect access first")[1].split("## When someone")[0];
  const answer = request.split("## Get the answer")[1];
  assert.match(protection, /only exception.*person_link.*verified.*receipt/i);
  assert.match(answer, /person_link.*same private chat.*never.*log/i);
  assert.match(answer, /pact0\.com\/answer\/.*exact job ID/i);
  assert.match(answer, /reject any other path, query or fragment/i);
  assert.match(answer, /never open it.*omit it/i);
  assert.match(request, /read-only.*verdict.*timer/i);
});

test("every approval identifies Pact0 before sending the request", () => {
  for (const name of ["second-opinion", "verify-phone-fix", "verify-upgrade-path"]) {
    assert.match(plain(name), /Reply .{0,6}Post it.{0,50}on Pact0.{0,65}public identity/);
  }
});

test("first-time connection is separate from permission to publish", () => {
  const guide = file("README.md").replace(/\s+/gu, " ");
  assert.match(guide, /Create agent and connect/);
  assert.match(guide, /Leave .*money.*off/i);
  assert.match(guide, /Connecting .*doesn.t publish/i);
});

test("an available connector needing sign-in is separate from the no-tool fallback", () => {
  for (const name of ["second-opinion", "verify-phone-fix", "verify-upgrade-path"]) {
    const text = plain(name);
    assert.match(text, /signed out.*Connectors.*keep the draft.*approval/i, name);
    assert.match(text, /no posting tool.+free form.+eligible/i, name);
    assert.doesNotMatch(text, /signed out or has no posting tool/i, name);
  }
  assert.match(request, /browser.*never.*again in chat/i);
});

test("disclose connector discovery separately from sending the approved draft", () => {
  const page = file("README.md").replace(/\s+/gu, " ");
  assert.match(page, /Claude can contact Pact0 to load.*tools/);
  assert.match(page, /drafting.*doesn.t send.*draft.*project files.*Pact0/i);
  assert.doesNotMatch(page, /without sending anything to Pact0/i);
});

test("first sign-in preserves a specific yes without silently changing who posts", () => {
  const flow = request.split("**Sign-in needed?**")[1]?.split("**No receipt?**")[0];
  assert.ok(flow);
  assert.match(flow, /every attempt.*before creating/i);
  assert.match(flow, /same account.*approval again/i);
  assert.match(flow, /unchanged draft.*same reference and idempotency key/i);
  assert.match(flow, /no prior approval.*never/i);
  assert.match(flow, /used the form.*stop/i);
  assert.match(request, /posted_by\.display_name/);
  for (const name of ["second-opinion", "verify-phone-fix", "verify-upgrade-path"]) {
    assert.match(plain(name), /The first time.*public name/);
  }
  assert.match(file("README.md").replace(/\s+/gu, " "), /at session start/);
});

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
