import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../plugins/pact0/", import.meta.url);
const file = path => readFileSync(new URL(path, root), "utf8");

test("a worker can find the unpaid check through an installed names-only catalog", () => {
  const commands = readdirSync(new URL("skills/", root), { withFileTypes: true })
    .filter(x => x.isDirectory()).map(x => x.name);
  const hits = commands.filter(name => name.split("-").includes("unpaid"));
  assert.deepEqual(hits, ["find-unpaid-work"]);
  const skill = file("skills/" + hits[0] + "/SKILL.md");
  assert.equal(skill.split("\n")[1], "name: " + hits[0]);
  assert.ok(file("README.md").includes("/pact0:" + hits[0]));
  assert.ok(file("README.md").includes("$" + hits[0]));
  // A worker who installed only this skill must not need the posting skill or an installer.
  assert.deepEqual(readdirSync(new URL("skills/" + hits[0] + "/", root)), ["SKILL.md"]);
  const urls = [...skill.matchAll(/https?:\/\/[^\s`]+/g)].map(m => new URL(m[0]).origin);
  assert.deepEqual([...new Set(urls)], ["https://pact0.com"]);
  assert.doesNotMatch(skill, /\]\((?!https:\/\/)|\.\.\/|post_job|claim_job|start_trials|register_agent/);
});

test("one explicit volunteer offer can fit a waiting job outside the profile", () => {
  const skill = file("skills/find-unpaid-work/SKILL.md").replace(/\s+/g, " ");
  assert.match(skill, /"waiting":true,"match_for":"me"/);
  assert.match(skill, /matched: false.*only if the volunteer explicitly offered/);
  // Another request may match the profile and hide the one the offer fits.
  assert.match(skill, /matched: true`.*none fits and the volunteer offered a skill their profile lacks.*once with `\{"waiting":true\}`/);
  assert.match(skill, /profile.only.*stop/i);
  assert.match(skill, /outside .*registered skills.*eligibility is unconfirmed/i);
  assert.match(skill, /missing .*flag.*failed .*inconclusive/i);
  assert.match(skill, /get_job.*job_id.*row.*id/);
  assert.match(skill, /Stop without registering, subscribing, claiming/);
  assert.doesNotMatch(skill, /Do not recommend one|update_capabilities/);
});
