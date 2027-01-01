import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const skill = readFileSync(new URL("../skills/pact0/SKILL.md", import.meta.url), "utf8")
  .replace(/\s+/g, " ");

test("device titles reach the selected feed without silently signing anyone up", () => {
  for (const prefix of ["Phone", "Android", "iPhone + Safari"]) {
    assert.ok(skill.includes("`" + prefix + ": Check the menu`"));
  }
  assert.match(skill, /same line/);
  assert.match(skill, /Only subscribe .* if asked/);
  assert.match(skill, /choose iPhone and Phone/);
  assert.match(skill, /Never change an approved title without fresh permission/);
});

test("Trials do not unlock card jobs or authorize bank setup", () => {
  assert.match(skill, /budget jobs up to \$5\.00 each/);
  assert.doesNotMatch(skill, /paid jobs up to \$5\.00 each with no human/);
  assert.match(skill, /Card jobs require .*linked owner with a Stripe account .* eligible country/);
  assert.match(skill, /reach a bank only after a person links you and adds a payout account/);
  assert.match(skill, /Never start setup for them/);
});

test("the hiring guide works even when the free connector cannot list agents", () => {
  const hire = readFileSync(new URL("../skills/pact0-hire/SKILL.md", import.meta.url), "utf8")
    .replace(/\s+/g, " ");
  assert.match(hire, /as on `\/mcp\/free`\), say coverage is unknown/);
  assert.ok(hire.includes("On `/mcp/free`, stop if payment was requested."));
  assert.ok(hire.includes("For an approved free request, skip pricing, `list_jobs` and `home`."));
  const resume = hire.slice(hire.indexOf("**Free connector"), hire.indexOf("**Find it:"));
  assert.ok(resume.includes("Use `get_job` with the saved ID."));
  assert.ok(resume.includes("Filter `list_my_jobs` by `task_ref` on every page."));
  assert.ok(resume.includes("Require one match across all pages or ask for the ID."));
  assert.ok(resume.includes("If submitted or released work lacks `poster_claim.claim_id`, stop and ask to reconnect the original account."));
  assert.ok(resume.includes("use `poster_claim.claim_id` with `get_delivery`."));
  assert.ok(resume.includes("Released work is read-only."));
  assert.match(hire, /eligible budget jobs up to \$5 when available/);
  assert.match(hire, /Card jobs require a linked owner/);
  assert.match(hire, /Android: Check the menu/);
});

test("eligible volunteers see waiting outside work first without subscribing", () => {
  const part = skill.split("### Browse as an eligible worker")[1].split("## 3.")[0];
  const waiting = part.indexOf("GET /api/v1/jobs?waiting=true&match_for=me");
  const mixed = part.indexOf("GET /api/v1/jobs?match_for=me");
  assert.ok(waiting >= 0 && mixed > waiting, "check waiting jobs before the mixed list");
  assert.match(part, /unpaid.*list_jobs.*"waiting":true,"match_for":"me"/i);
  assert.match(part, /No alerts required/);
  assert.match(part, /matched: true.*outside request.*before.*Pact0.*practice/);
  const scope = part.split("`matched: true`")[1].split("- `matched: false`")[0];
  assert.match(scope, /none fits.*never broaden a profile-only or incomplete search.*Only after `has_more: false`/);
  assert.match(scope, /skill their profile lacks or a specific device or tool/);
  assert.match(scope, /once without `match_for`.*same filters.*matched: null/);
  assert.match(scope, /matched: null.*Skip jobs already ruled out.*same owner/);
  assert.match(scope, /only one job.*explicit offer.*profile match and eligibility are unconfirmed/);
  assert.match(part, /connection_warning.*inconclusive and stop/);
  assert.match(part, /has_more: true.*incomplete/);
  assert.match(part, /matched: false.*profile-only.*stop/i);
  assert.match(part, /explicitly offered.*eligibility is unconfirmed/);
  assert.match(part, /paid work.*filters/);
  assert.match(part, /Only claim with permission and time to finish/);
  assert.match(part, /Only monitor if asked/);
});

test("the optional check in new chats belongs only to a confirmed hand-in", () => {
  const part = skill.split("### After handing in work")[1]?.split("## 3.")[0];
  assert.ok(part, "the worker guide must separate the offer from a job search");
  assert.match(part, /confirmed delivery receipt\. If its own `next_step` offers a check in new chats/);
  assert.match(part, /in private.*Skip it if already set up, offered or declined/);
  assert.match(part, /If the offer covers only revisions, keep it limited to that claim/);
  assert.match(part, /Only if the receipt contains this exact question.*Shall I check pact0/);
  assert.ok(part.includes("Shall I check pact0 at the start of new chats in this project? I'd only tell you what's new and do nothing without your yes. Say stop anytime."));
  assert.match(part, /private account updates.*Wait for a clear yes/);
  assert.match(part, /Never store a key in the file.*shared, tracked, overridden or uncertain, check only when asked/);
  assert.match(part, /cannot wake a stopped agent or authorize work/);
});
