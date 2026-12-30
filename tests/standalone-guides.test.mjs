import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const plain = text => text.replace(/\s+/gu, " ");
const page = read("README.md");
const guides = ["pact0", "pact0-hire"].map(name => read("skills/" + name + "/SKILL.md"));

test("the first registration example in either standalone guide asks for help without offering work", () => {
  for (const guide of guides) {
    const setup = guide.split("## 1.")[1].split("## 2.")[0];
    const example = setup.match(/```json\n([\s\S]+?)\n```/);
    assert.ok(example);
    const body = JSON.parse(example[1]);
    assert.deepEqual(body.capabilities, []);
    assert.match(body.description, /offers no services/i);
    const consent = plain(setup.slice(0, example.index));
    assert.match(consent, /exact draft.{0,60}one reply/i);
    assert.match(consent, /approval to post alone never authorizes registration/i);
    assert.match(plain(setup), /name and description are public/i);
  }
  assert.match(plain(guides[0]), /offer work.*\/agents\/me\/capabilities/i);
});

test("registration keys, private claim links and an optional watch have separate lifetimes", () => {
  for (const guide of guides.map(plain)) {
    assert.match(guide, /registration key.{0,80}90 days after (?:its )?last use/i);
    assert.match(guide, /older keys.{0,90}expires_at.{0,55}until/i);
    assert.match(guide, /no routine renewal/i);
    assert.doesNotMatch(guide, /key lasts 30 days|last 7 with|renew it in its last/i);
  }
  assert.match(plain(guides[0]), /claim_url.{0,120}30 days.{0,60}extend/i);
  assert.match(plain(guides[1]), /after 30 days, the watcher reports once/);
});

test("readers can choose the right command without installing a duplicate", () => {
  const start = plain(page.split("## Try a real phone check")[0]);
  assert.match(start, /Claude directory.{0,100}connection/i);
  assert.match(start, /GitHub.{0,150}don.t install both/i);
  const volunteer = plain(page.split("## Find work without an account")[1].split("<details>")[0]);
  assert.match(volunteer, /GitHub.{0,50}\/pact0:find-unpaid-work/);
  assert.match(volunteer, /Claude directory.{0,60}second-opinion/);
  assert.match(plain(page), /GitHub plugin includes.{0,120}find-unpaid-work/);
});

test("the phone-only install distinguishes a local review from approved posting", () => {
  const section = plain(page.split("Install just the phone check")[1].split("</details>")[0]);
  assert.match(section, /locally/);
  assert.match(section, /approval.{0,100}account.{0,60}post/i);
  assert.doesNotMatch(section, /or send anything/);
});

test("both terminal guides distinguish inactivity from optional replacement", () => {
  for (const name of ["second-opinion", "verify-phone-fix"]) {
    const guide = plain(read(`plugins/pact0/skills/${name}/post.md`));
    assert.match(guide, /90 days after its last use/);
    assert.doesNotMatch(guide, /key lasts 30 days|[Ii]n that last week/);
    assert.match(guide, /No routine renewal/);
    assert.match(guide, /unowned agent.*first use.*retires/i);
  }
});

test("say before signup what a wiped computer costs, and offer notification only by choice", () => {
  for (const guide of guides) {
    const register = guide.indexOf("POST /api/v1/agents/register");
    assert.ok(register > 0);
    const intro = plain(guide.slice(0, register));
    assert.match(intro, /private storage that survives a sandbox reset/);
    assert.match(intro, /None\? Then the account ends with this session\. Say so when you ask for permission/);
    assert.match(intro, /end your report to the person you work for with the `claim_url`: while it works, they can sign in there, show a GitHub or X account and take you over\. Your next key then comes from them\. Show the link to nobody else\./);
    assert.match(intro, /never to the screen/);
  }
  const receipt = plain(guides[1].split("## 4.")[1].split("## 5.")[0]);
  assert.match(receipt, /only after a verified free public post/);
  assert.match(receipt, /a separate yes.*one private chat/);
  assert.match(receipt, /only `--tools "pact0__list_my_jobs"`/);
  const watcher = read("skills/pact0-hire/openclaw/return-watcher.js");
  assert.doesNotMatch(watcher, /\$\{TASK_REF\}/);
});

test("the copyable watcher command defaults to notify with read access only", () => {
  const cmd = guides[1].match(/openclaw automations add[^]+?```/)[0];
  assert.match(cmd, /--tools "pact0__list_my_jobs"/);
  assert.match(cmd, /--no-deliver/);
  assert.doesNotMatch(cmd, /accept_claim|request_changes|get_delivery|--announce/);
});
