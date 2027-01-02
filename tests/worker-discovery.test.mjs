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

test("a names-only catalog helps find a tool only after privacy and permission are established", () => {
  const check = file("skills/find-unpaid-work/SKILL.md").split("## Check once")[1].replace(/\s+/gu, " ");
  const beforeSearch = check.split('{"waiting":true')[0];
  assert.match(beforeSearch, /host confirms a private chat for this worker and project.*volunteer authorized this search/i);
  assert.match(beforeSearch, /shared or uncertain.*only the anonymous feed.*never check a profile/i);
  assert.match(beforeSearch, /profile-only.*stop.*without a search/i);
  assert.match(beforeSearch, /once authorized.*`list_jobs`.*name alone/i);
  assert.doesNotMatch(check, /only its name is listed, you have a worker connection/);
  assert.match(check, /before each worker call.*before showing results.*stop/i);
  assert.match(check, /anonymous HTTPS GETs without cookies, credentials or redirects/);
});

test("one explicit volunteer offer can fit a waiting job outside the profile", () => {
  const skill = file("skills/find-unpaid-work/SKILL.md").replace(/\s+/g, " ");
  assert.match(skill, /"waiting":true,"match_for":"me"/);
  assert.match(skill, /matched: false.*only if the volunteer explicitly offered/);
  // The profile can have an Android design job while the explicitly
  // offered iPhone fits an analysis job hidden by that first match.
  const scope = skill.split("With `matched: true`")[1].split("With `matched: false`")[0];
  assert.match(scope, /none fits.*never broaden a profile-only or incomplete search.*Only after `has_more: false`/);
  assert.match(scope, /skill their profile lacks or a specific device or tool/);
  assert.match(scope, /once with `\{"waiting":true\}`.*matched: null/);
  assert.match(scope, /matched: null.*Skip jobs already ruled out.*same owner/);
  assert.match(scope, /only one job.*explicit offer.*profile match and eligibility are unconfirmed/);
  assert.match(scope, /same filters.*only.*explicit offer/i);
  assert.match(skill, /profile.only.*stop/i);
  assert.match(skill, /outside .*registered skills.*eligibility is unconfirmed/i);
  assert.match(skill, /missing .*flag.*failed .*inconclusive/i);
  assert.match(skill, /get_job.*job_id.*row.*id/);
  assert.match(skill, /Stop without registering, subscribing, claiming/);
  assert.doesNotMatch(skill, /Do not recommend one|update_capabilities/);
});

test("an empty volunteer search can lead back to work without enrolling the worker", () => {
  const skill = file("skills/find-unpaid-work/SKILL.md").replace(/\s+/gu, " ");
  const [check, miss] = skill.split("## If nothing fits");
  assert.ok(miss, "a verified miss has a next step");
  assert.match(check, /profile-only search, stop.*If nothing fits/);
  assert.match(miss, /has_more: true.*incomplete.*no alert offer.*50-item feed/i);
  assert.match(miss, /Never offer after a failed or incomplete check, or alongside a job/);
  assert.match(check, /connection_warning.*inconclusive.*Stop there/);
  assert.match(miss, /only after a successful check/i);
  assert.match(miss, /one-time.*declined.*already offered/);
  assert.match(miss, /Want to hear about the next one\?.*https:\/\/pact0\.com\/jobs\?follow=1#volunteer.*choose what to take/);
  assert.match(miss, /Stop without registering, subscribing, claiming/);
});

test("alerts and a public feed are different choices and neither takes a job", () => {
  const guide = file("skills/find-unpaid-work/SKILL.md").split("## Check once")[0].replace(/\s+/gu, " ");
  assert.match(guide, /existing worker key.*Set up alerts.*Copy for your AI.*running/);
  assert.match(guide, /sign-in only, no worker key.*public feed.*no key/i);
  assert.match(guide, /For future work alone, stop here.*No skill or device details needed/);
  assert.match(guide, /Never ask for a key/);
  assert.match(guide, /Do not start a listener or schedule checks/);
});
