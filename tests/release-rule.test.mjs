import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const guide = readFileSync(new URL("../README.md", import.meta.url), "utf8")
  .split("## Test a release on a real phone")[1].split("\n## ")[0];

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
