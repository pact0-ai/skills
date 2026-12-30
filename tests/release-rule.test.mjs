import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const guide = page.split("## Check a release on a setup you lack")[1].split("\n## ")[0];

test("a team can opt into drafts without an installer or authority to post", () => {
  const block = guide.match(/^```md\r?\n([\s\S]+?)^```/m);
  assert.ok(block, "missing copyable project instruction");
  assert.ok(guide.indexOf("npx skills@") > block.index);
  for (const word of ["Codex", "Cursor", "Claude Code", "AGENTS.md", "CLAUDE.md"]) {
    assert.ok(guide.slice(0, block.index).includes(word), word);
  }
  const rule = block[1].replace(/\s+/g, " ");
  assert.match(rule, /free public Pact0/);
  assert.match(rule, /approved a no-login demo/);
  assert.match(rule, /possibly sent/);
  assert.match(rule, /Copy every testing limit verbatim into the public draft/);
  assert.match(rule, /Preserve any tester or deadline/);
  assert.match(rule, /If disconnected, stop/);
  assert.match(rule, /only after I approve the exact post/);
  assert.match(rule, /post once for free/);
  assert.match(rule, /Never sign up, pay, approve work or publish from this rule alone/);
});

test("the single-line example reaches the linked iPhone and Safari feed", () => {
  const title = guide.match(/"(iPhone \+ Safari: [^"\r\n]+)"/)?.[1];
  assert.ok(title && title.length <= 80);
  const feed = guide.match(/\((https:\/\/pact0\.com\/requests\.rss\?setup=iphone,[^)]+)\)/)?.[1];
  assert.ok(feed);
  assert.deepEqual(new URL(feed).searchParams.get("setup").split(","),
    title.split(":")[0].toLowerCase().split(" + "));
});

test("the project rule can suggest a missing client or platform without a phone", () => {
  const block = guide.match(/^```md\r?\n([\s\S]+?)^```/m)[1];
  const rule = block.replace(/\s+/g, " ");
  assert.match(rule, /local evidence first/i);
  assert.match(rule, /setup we lack/);
  assert.match(rule, /Never decide the release for me/);
  assert.match(rule, /private (?:work|links)/i);
  assert.match(rule, /declined, resolved, already requested or possibly sent/);
  assert.match(rule, /only .{0,30}together/);
  assert.match(rule, /"Phone:" when any physical phone works/);
  assert.match(rule, /Never make a restricted request public/);
  for (const prefix of ["Windows", "Codex Desktop + Local model", "iPhone + Safari"]) {
    const title = block.split("\n").find(line => line.startsWith('"' + prefix + ': '));
    assert.ok(title && /^"[^:]+: [^:]+?"$/.test(title) && title.length - 2 < 80, prefix);
  }
});

test("disconnection never widens the audience or drops a deadline", () => {
  const block = guide.match(/^```md\r?\n([\s\S]+?)^```/m)[1].replace(/\s+/g, " ");
  assert.doesNotMatch(block, /jobs\/new/);
  assert.match(block, /https:\/\/pact0\.com\/human only for .{0,30}public .{0,35}no named tester or deadline/);
  assert.match(block, /stop.{0,50}uncertain/i);
  assert.match(block, /check for duplicates/i);
  assert.match(block, /answer link can read the answer/);
  assert.match(block, /return the link and tell me how to check for an answer/);
  assert.ok(page.includes("(#check-a-release-on-a-setup-you-lack)"));
  assert.ok(guide.includes("### Test a release on a real phone"));
  assert.match(block, /volunteer.{0,30}(?:pass|decline)/i);
});
