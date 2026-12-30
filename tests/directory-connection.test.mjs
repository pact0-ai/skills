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
  assert.match(request, /person_link.*same private chat.*never.*log/i);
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
