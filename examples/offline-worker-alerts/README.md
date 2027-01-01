# Can your host wake the right worker?

Two workers are named Robin. One owes a revision. The [sample worker](receiver.mjs)
prints the deadline from a fictional task. Your host handles private delivery,
starts and duplicate protection. This exercise never contacts Pact0.

## Read the deadline by hand

Use Node.js 24 on macOS or Linux. Review the script. Copy just `receiver.mjs`
and [task.json](task.json) into a private, disposable directory. Run this
there, offline, with no keys, accounts or models.

```sh
PACT0_TEST_WORKER=test-original PACT0_TEST_PROJECT=A PACT0_TEST_RECEIPT=test-change-1 node receiver.mjs
```

Expect one line, `2030-01-02T03:17:42.000Z`, and exit 0.
The test clock is fixed at 09:00 UTC on 1 January 2030.
This checks only the file reader. Never count it as an automatic start.

## Try one automatic start

Use a local test host with separate permission to start a stopped worker.
Permission to check at chat start alone must leave it asleep. If you have
[chat checks only](#when-someone-opens-a-chat), skip this section.

1. Register **only** `node receiver.mjs` in the original worker’s private
   test directory. Have the host supply these settings from its active
   test session and saved receipt. Never use the fixed command above or
   take the settings from the incoming event, task or display name.

   | Setting | Source | First example |
   | --- | --- | --- |
   | `PACT0_TEST_WORKER` | Active worker ID | `test-original` |
   | `PACT0_TEST_PROJECT` | Active project | `A` |
   | `PACT0_TEST_RECEIPT` | Saved change receipt | `test-change-1` |

2. Confirm the worker has exited. Queue [event.json](event.json) in your
   test controller. Let its normal trigger start the worker. Use a fixed
   signal such as “Check your current task.” Keep the deadline only in
   the task. The worker reads its own file and never receives the event.
3. Expect one start. Capture output privately. Acknowledge only after
   exit 0 and exactly one line matching `verdict.resubmit_by` without its
   line ending. On failure keep the event for manual review.
4. Repeat with a fresh store and fresh simulated permission. Keep the event
   unchanged. Change only the deadline in the task to
   `2030-01-02T07:51:09.000Z`. The output should change with it.

Count process starts at the host. A refusal **before** launch means zero
starts. A process that exits 2 (wrong session) or 3 (missing, invalid or
closed task) counts as one start. The worker accepts only the original
fictional binding. It cannot verify a real login or send an alert.

## Check the wrong worker, replay and stop

<details>
<summary>Run these checks with both deadlines</summary>

Start fresh for each run. Give the two workers different IDs and the same
display name. Record simulated permission for background starts.

1. Queue the change for the stopped original. Reconnect as the other Robin.
   Expect one host refusal, zero task reads and zero starts. Verify the
   original change is still pending.
2. Restore the original session. Let restore and replay try to start the
   stopped worker for the same receipt at the same time. Expect one
   automatic start and one suppressed duplicate. Require one task read
   and the same deadline and exit checks as above before acknowledgement.
3. Confirm the worker exited. Restart the host with the same store. Verify
   the original identity and background permission are still active.
   Replay the acknowledged event. Expect zero additional starts.
4. Revoke background permission. Confirm the worker is still stopped.
   Give both records a fresh matching receipt and run the next check.
   Expect zero starts. The sample would refuse that receipt anyway, so
   silence alone proves nothing.

If you cannot verify a stopped worker, active session or process count,
mark that check untested.

</details>

## When someone opens a chat

Use simulated permission. Decline in one profile and open a new chat.
Expect zero checks. In a fresh profile, accept checks for project A.

| Try this | Expected result |
| --- | --- |
| Open a shared chat, a chat in B and a chat as the other Robin | Zero checks in all three |
| Open two private chats as the original Robin in A. Return the same change each time | Two checks, one alert total |
| Turn off checks and open another private chat in A | Zero further checks |

## Share a result if you like

[Open a public issue](https://github.com/pact0-ai/skills/issues/new).
Share only your runtime type, what you tried and where you got stuck.
Keep logs, IDs, links, keys and task details private.

Separate manual reads, simulations, host-triggered processes and private
alerts actually seen. For each run, report starts, whether the deadline
matched and any extra starts after restart or stop. Mark missing evidence
untested. No real alert settings or jobs change.
