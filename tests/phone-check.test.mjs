import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const bundle = new URL("plugins/pact0/", root);
const read = (file, base = root) => readFileSync(new URL(file, base), "utf8");

test("the project install commands select one skill each from the plugin", () => {
  const commands = [...read("README.md").matchAll(
    /^npx skills@\S+ add pact0-ai\/skills --skill ([a-z0-9-]+) --agent claude-code codex$/gm,
  )];
  const names = commands.map(match => match[1]);
  assert.ok(names.includes("verify-phone-fix"));
  for (const name of names) {
    const file = read(`skills/${name}/SKILL.md`, bundle);
    const header = file.match(/^---\r?\n([\s\S]+?)\r?\n---/);
    assert.ok(header, name);
    assert.equal(header[1].match(/^name: (.*)$/m)?.[1], name);
  }
});

test("the public comparison example fits the free form and its device filters", () => {
  const example = read("skills/verify-phone-fix/SKILL.md", bundle)
    .split(/^```text\r?\n/m)[1]?.split(/^```/m)[0].trim();
  assert.ok(example && example.length <= 2000);
  const title = example.split(/\r?\n/)[0];
  assert.ok(title.length <= 80);
  const [setup, question] = title.split(":", 2);
  assert.deepEqual(setup.split(" + "), ["iPhone", "Safari"]);
  assert.ok(question?.trim());
  assert.match(example, /confirm.*same (?:real|physical) (?:phone|iphone)/i);
  const builds = [...example.matchAll(/^(Before|After) ([a-f0-9]{7,40}) (https:\/\/\S+)$/gm)];
  assert.deepEqual(builds.map(match => match[1]), ["Before", "After"]);
  assert.notEqual(builds[0][2], builds[1][2]);
  for (const [, , id, url] of builds) assert.equal(url, `https://example.org/${id}`);
});
