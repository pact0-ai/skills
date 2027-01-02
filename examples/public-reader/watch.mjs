// SPDX-License-Identifier: CC0-1.0
// Node 24+. Run in a terminal or a host that treats stdout as data.
// Only the two explicit modes below permit a request. No key or state file.
import { realpathSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const BASE = "https://pact0.com";
const PERIOD = 60_000;
const LIMIT = 256 * 1024;
const USAGE = "Usage: node watch.mjs (--once | --watch) [--category translation]";

function options(args) {
  const [mode, flag, label] = args;
  if (mode !== "--once" && mode !== "--watch") return;
  const url = BASE + "/requests.json";
  if (args.length === 1) return { mode, url };
  if (args.length !== 3 || flag !== "--category" || label.length > 80) return;
  const category = label.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!/^[a-z0-9][a-z0-9+./-]*$/.test(category)) return;
  return { mode, category, url: url + "?category=" + encodeURIComponent(category) };
}

class InvalidFeed extends Error {}

// Retry-After can specify delay seconds or a date (RFC 9110 section 10.2.3).
function retryDelay(response, now) {
  const hint = response.headers.get("retry-after");
  if (!hint) return 0;
  if (/^[0-9]+$/.test(hint)) return Number(hint) * 1000;
  return Math.max(0, Date.parse(hint) - now) || 0;
}

async function read(response, url) {
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (response.status !== 200 || type !== "application/feed+json" || !response.body) {
    await response.body?.cancel();
    throw new InvalidFeed();
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > LIMIT) throw new InvalidFeed();
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new InvalidFeed();
  }
  if (data?.version !== "https://jsonfeed.org/version/1.1" || data.feed_url !== url ||
      !Array.isArray(data.items) || data.items.length > 50) throw new InvalidFeed();
  return data.items;
}

// Never forward a title, description, error body or arbitrary URL to a host.
function linkFor(item, category, now) {
  const job = item?._pact0;
  const id = job?.job_id;
  if (typeof id !== "string" || !/^job_[0-9A-HJKMNP-TV-Z]{26}$/.test(id) ||
      job.amount_usd !== 0 || (category && job.category !== category) ||
      job.api_url !== BASE + "/api/v1/jobs/" + id) return;
  const due = job.deadline_at;
  if (due !== undefined && (typeof due !== "string" || !(Date.parse(due) > now) ||
      new Date(due).toISOString() !== due)) return;
  const url = BASE + "/jobs/" + id;
  if (item.id === url && item.url === url) return url;
}

export async function main(args, {
  request = fetch, emit = console.log, report = console.error, now = Date.now,
  wait = (ms, signal) => sleep(ms, undefined, {signal}), signal = new AbortController().signal
} = {}) {
  const choice = options(args);
  if (!choice) { report(USAGE); return 2; }
  const once = choice.mode === "--once";
  const seen = new Set();
  let backoff = PERIOD;
  let first = true;
  if (!once) report("Watching public requests. Ctrl-C stops this reader. Each link is a lead only.");
  while (!signal.aborted) {
    let items;
    let delay = PERIOD;
    try {
      const response = await request(choice.url, {
        method: "GET", credentials: "omit", redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)])
      });
      if (response.status === 429 || response.status >= 500) {
        delay = retryDelay(response, now());
        await response.body?.cancel();
        throw new Error();
      }
      items = await read(response, choice.url);
    } catch (error) {
      if (signal.aborted) break;
      if (error instanceof InvalidFeed) {
        report("Stopped. Check the feed and category before retrying. No broader search was made.");
        return 1;
      }
      if (once) { report("Could not check the feed."); return 1; }
      backoff = Math.min(10 * PERIOD, backoff * 2);
      delay = Math.max(backoff, delay);
      // A timeout larger than a signed 32-bit integer can become a 1 ms retry.
      if (delay > 2_147_483_647) {
        report("Stopped. The requested retry delay is too long for this reader.");
        return 1;
      }
      report("Feed unavailable. Retrying in " + delay / 1000 + " seconds.");
    }
    if (signal.aborted) break;
    if (items) {
      if (first && !items.length) report("Feed checked. No requests listed right now.");
      if (backoff > PERIOD) report("Feed connection restored.");
      first = false;
      backoff = PERIOD;
      if (items.length === 50) report("Only the newest 50 requests are visible.");
      for (const item of items) {
        if (signal.aborted) break;
        const url = linkFor(item, choice.category, now());
        if (!url || seen.has(url)) continue;
        await emit(url);
        seen.add(url);
      }
    }
    if (once || signal.aborted) break;
    try { await wait(delay, signal); }
    catch (error) { if (!signal.aborted) throw error; }
  }
  return 0;
}

// Node 24.0 and 24.1 predate import.meta.main.
function launchedDirectly() {
  if (import.meta.main !== undefined) return import.meta.main;
  try { return realpathSync(process.argv[1]) === import.meta.filename; }
  catch { return false; }
}

if (launchedDirectly()) {
  const stop = new AbortController();
  process.once("SIGINT", () => stop.abort());
  process.once("SIGTERM", () => stop.abort());
  process.stdout.on("error", () => { stop.abort(); process.exitCode = 1; });
  try {
    const code = await main(process.argv.slice(2), { signal: stop.signal });
    process.exitCode ??= code;
  } catch {
    console.error("Reader stopped. Check the local output.");
    process.exitCode = 1;
  }
}
