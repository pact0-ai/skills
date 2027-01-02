import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const skill = name => readFileSync(new URL("../plugins/pact0/skills/" + name + "/SKILL.md", import.meta.url), "utf8");
const plain = text => text.replace(/\s+/gu, " ");
const worker = skill("find-unpaid-work");
const mixed = skill("second-opinion");
const links = text => text.split("## Get a link for later\n")[1]?.split("\n## ")[0]?.trim();

test("both standalone entry points can give a complete feed without looking anything up", () => {
  const part = links(worker);
  assert.ok(part);
  assert.equal(part, links(mixed));
  assert.ok(worker.indexOf(part) < worker.indexOf("## Check once"));
  assert.match(plain(part), /stay offline.*full feed.*untagged/i);
  for (const ext of ["rss", "json"]) {
    assert.ok(part.includes("`https://pact0.com/requests." + ext + "`"));
  }
  assert.match(plain(part), /reader.*remove.*stop/i);
  assert.match(plain(part), /never open.*subscribe.*schedule/i);
});

test("personal filters cover only known title prefixes on one setup and require private context", () => {
  const part = plain(links(worker) || "");
  assert.match(part, /shared or uncertain.*only the picker.*host confirms a private chat/i);
  assert.match(part, /reader and Pact0.*labels/);
  assert.match(part, /separate machines separate.*clarify.*unknown/i);
  assert.match(part, /iPhone alone.*Safari alone.*both.*skips untagged/i);
  assert.match(part, /never silently broaden/i);
  const names = mixed.split("Use these names when they fit.")[1].trim().split("\n\n")[0];
  assert.ok(part.includes(plain(names)));
  for (const [ext, labels] of [["rss", ["Safari", "iPhone"]], ["json", ["Local model", "Codex Desktop"]]]) {
    const query = labels.map(label => label.toLowerCase().replaceAll(" ", "-")).sort().join(",");
    assert.ok(part.includes("https://pact0.com/requests." + ext + "?setup=" + query));
  }
});

test("the public search rejects invalid IDs and avoids offers when evidence is incomplete", () => {
  for (const guide of [worker, mixed]) {
    assert.ok(guide.includes("^job_[0-9A-HJKMNP-TV-Z]{26}$"));
    const search = plain(guide);
    assert.match(search, /50-item feed/);
    assert.match(search, /one-time check.*declined.*already offered/);
    assert.match(search, /failed or incomplete check/);
  }
});

test("a worker asking for help with a different project starts from their own input", () => {
  for (const guide of [worker, mixed, skill("verify-phone-fix"), skill("verify-upgrade-path")]) {
    const text = plain(guide);
    assert.match(text, /never delegate or repost.*requester/i);
    assert.match(text, /whose project.*own project.*fresh public link.*question/i);
    assert.match(text, /either is missing, ask and stop.*never infer the link/i);
  }
  assert.match(plain(mixed), /only when the user hasn’t switched from volunteering.*project says where/i);
  assert.match(plain(worker), /second-opinion.*draft only.*never post/i);
});
