import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const skill = readFileSync(new URL("../plugins/pact0/skills/second-opinion/SKILL.md", import.meta.url), "utf8");

test("the skill picker sees first-reader questions and local-only limits before loading the skill", () => {
  const [, description] = skill.match(/^---\nname: second-opinion\ndescription: ([^\n]+)\n---/u) ?? [];
  assert.ok(description, "missing discovery text in frontmatter");
  const lead = description.split(/[.?]/u)[0];
  assert.match(lead, /first.time|newcomer/i);
  assert.match(lead, /public/i);
  assert.match(lead, /README/i);
  assert.match(lead, /stuck|hesitate|confus/i);
  assert.match(description, /free/i);
  assert.match(description, /private/i);
  assert.match(description, /local/i);
  assert.match(description, /human-only/i);
  assert.match(description, /paid requests/i);
  // It is the only text Claude sees before it chooses. Longer than this, and it is cut off in the middle.
  assert.ok(description.length <= 1024, `${description.length} characters`);
  assert.match(description, /say what you can see yourself, then offer/i, "help first");
  // Something that stops every visitor is fixed first, and the outside look isn't forgotten after that.
  assert.match(skill.replace(/\s+/g, " "), /say to fix that first\. .{0,160}Once it's fixed, show the draft with the offer/);
  for (const intent of [/unpaid work/i, /volunteer link/i, /delivery/i, /named invitation/i, /MCP/i]) {
    assert.match(description, intent);
  }
});
