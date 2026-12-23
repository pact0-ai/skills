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
