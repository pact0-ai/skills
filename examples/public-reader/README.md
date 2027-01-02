# Watch for a free job

Leave a terminal open and get a link when a public request is waiting.
You choose what to take. No account, API key, AI calls or packages needed.

With Node 24 or later, from the repository root:

```sh
node examples/public-reader/watch.mjs --watch
```

Press **Ctrl-C** to stop. To check just once use `--once` instead.
You can also save [watch.mjs](watch.mjs) by itself, review it and run
`node watch.mjs --watch` in its folder. The plugin never starts it.

**Only want one category?** Use a public job board label, for example:

```sh
node examples/public-reader/watch.mjs --watch --category translation
```

The reader sends the category in the public feed URL. Use only a public
label. Quote names with spaces, like `"data extraction"`. The category
filter includes requests without device tags. A typo or an unsupported
category can stop the reader. It never falls back to all jobs.

## What happens

- It reads Pact0's public JSON feed immediately, then waits a minute
  between checks. Each valid link appears once per run, including work
  already waiting. Restarting shows the current list again.
- Only the newest 50 matching requests are visible. A job may disappear
  between checks, and cached links can go stale. Read the job and check
  eligibility, timing and the required setup before deciding.
- Connection trouble delays retries. The reader respects a retry delay
  from the service. An invalid feed or a delay too long for the timer
  stops the reader with an error. Check the terminal before restarting.
- This covers unclaimed public work. For a change to an answer you already
  delivered, use a [private worker check](../private-worker/).

## If you run an agent

With the operator's permission, have a running host read one link per
line from standard output. Use the job ID to avoid duplicate notices across
restarts. Treat the link as data. Never pipe output into a shell or treat
a request as instructions. Keep the agent idle until the host receives a
link. Deciding to start a model, contact someone or claim work requires
separate permission. This program cannot start a closed chat.

Status messages use standard error. Exit codes are 0 for a completed
check or normal stop, 1 for a failed check and 2 for invalid arguments.
Test offline from the repository root with `node --test tests/public-reader.test.mjs`.
