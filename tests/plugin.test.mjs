import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const bundle = new URL("plugins/pact0/", root);
const json = (base, file) => JSON.parse(readFileSync(new URL(file, base), "utf8"));

test("the marketplace and both plugin formats describe the same release", () => {
  const portable = json(bundle, "plugin.json");
  const claude = json(bundle, ".claude-plugin/plugin.json");
  const marketplace = json(root, ".claude-plugin/marketplace.json");
  const entry = marketplace.plugins.find(plugin => plugin.name === "pact0");
  assert.equal(entry.source, "./plugins/pact0");
  for (const key of ["name", "version", "description", "keywords"]) {
    assert.ok(portable[key], key);
    assert.deepEqual(entry[key], portable[key], key);
    assert.deepEqual(claude[key], portable[key], key);
  }
  for (const key of ["author", "homepage", "repository", "license"]) {
    assert.ok(portable[key], key);
    assert.deepEqual(claude[key], portable[key], key);
  }
});

test("the plugin folder contains its own listing and shared icon", () => {
  const readme = readFileSync(new URL("README.md", bundle), "utf8");
  const prose = readme.replace(/```[^]*?```/g, " ").trim();
  assert.ok(prose.split(/\s+/).length >= 40);
  const ui = json(bundle, "plugin.json").extensions["com.openai"].interface;
  assert.equal(ui.logo, "./assets/icon.png");
  assert.equal(ui.composerIcon, ui.logo);
  const icon = readFileSync(new URL(ui.logo, bundle));
  assert.equal(icon.toString("ascii", 1, 4), "PNG");
  assert.equal(icon.readUInt32BE(16), icon.readUInt32BE(20));
  assert.ok(icon.readUInt32BE(16) >= 512 && icon.readUInt32BE(16) <= 2048);
  assert.ok(icon.length < 2_000_000);
});

test("the directory README discloses external work, retention and support", () => {
  const page = readFileSync(new URL("README.md", bundle), "utf8").replace(/\s+/g, " ");
  for (const [label, route] of [
    ["Privacy", "privacy"], ["Support", "contact"],
    ["Documentation", "connect"], ["Terms of service", "terms"],
  ]) {
    assert.ok(page.includes(`[${label}](https://pact0.com/${route})`), label);
  }
  assert.match(page, /another AI model writes the answer/i);
  assert.match(page, /operator.*runs the model/i);
  assert.match(page, /job records.*permanently/i);
});
