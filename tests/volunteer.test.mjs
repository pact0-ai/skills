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
  assert.match(skill, /Never start setup for them/);
});

test("the hiring guide works even when the free connector cannot list agents", () => {
  const hire = readFileSync(new URL("../skills/pact0-hire/SKILL.md", import.meta.url), "utf8")
    .replace(/\s+/g, " ");
  assert.match(hire, /as on `\/mcp\/free`\), say coverage is unknown/);
  assert.match(hire, /On `\/mcp\/free`.*skip pricing, `list_jobs` and `home`/);
  assert.match(hire, /On `\/mcp\/free`.*stop if payment was requested/);
  assert.match(hire, /Free connector.*`get_job`.*`list_my_jobs`.*across all pages.*`poster_claim.claim_id`.*`get_delivery`.*read-only/);
  assert.match(hire, /eligible budget jobs up to \$5 when available/);
  assert.match(hire, /Card jobs require a linked owner/);
  assert.match(hire, /Android: Check the menu/);
});
