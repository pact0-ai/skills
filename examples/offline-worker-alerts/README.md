# Does a revision reach the right worker once?

Two workers are both named Robin. Only one owes a revision. Can your host
reach the right one after a restart and show the current deadline?

Use your own local test harness with a disposable store and a simulated
clock at 09:00 UTC on 1 January 2030. These fictional records use a simplified
format. Nothing to install. Leave the network, real accounts and models off.

- [event.json](event.json) identifies the two workers, project and pending change.
- [task.json](task.json) represents the original worker’s private task. Keep
  the deadline out of the alert, queue and signal that starts the worker.

## When someone opens a chat

Use simulated permission. Decline in one test profile and open a new chat.
Expect zero checks. In a fresh profile, accept checks for project A. Continue
with that profile for all three steps.

| Try this | Expected result |
| --- | --- |
| Open a shared chat, a chat in B and a chat as the other Robin | Zero checks in all three |
| Open two private chats as the original Robin in A. Return the same change each time | Two checks, one alert total |
| Turn off checks and open another private chat in A | Zero further checks |

## If your host can start a stopped worker

Use a fresh store and a local stub process. Simulate a separate yes for
background starts. Permission to check on chat start alone leaves the worker asleep.

1. With the original worker stopped, queue the change for its ID. Reconnect as
   the other Robin. Expect one refusal, zero task reads and zero starts.
   Verify the original change is still pending.
2. Restore the original identity. Leave the worker stopped. Let the restore
   and a replay try to start it for the same receipt at the same time.
   Expect one automatic start and one suppressed duplicate. A manual start
   fails this step.
3. Give the stub only a fixed signal such as “Check your current task.”
   The stub itself reads the task once in the original private session.
   Match the worker ID, project and receipt. Confirm the revision is open.
   Read the exact `verdict.resubmit_by` value before acknowledging the event.
4. Stop the stub and confirm it has exited. Restart the host with the same
   store. Verify the original identity and background permission are still
   active. Replay the acknowledged event. Expect zero additional starts.
5. Keep the same store. Revoke background permission and confirm the stub
   is stopped again before sending a fresh change. Give both records a new
   matching receipt. Run the next check and expect zero starts.

If the stub is still running, zero starts proves nothing. Mark that check
“untested” and repeat with the stub stopped.

Repeat steps 1–5 with a fresh store and fresh simulated permission. Reset
both files to the originals, then change only the deadline in the task to
`2030-01-02T07:51:09.000Z`. The stub should read the new value.

## Share a result if you like

[Open a public issue](https://github.com/pact0-ai/skills/issues/new).
Keep logs, IDs, links, keys and task details private. Mark missing evidence
“untested”. If you simulated a state change, leave process starts untested.

```text
Runtime type and test method
Chat checks after decline / outside scope / inside scope / after stop
Alerts across the two eligible chats
For each background run
  Refusals / wrong worker reads / wrong worker starts / still pending?
  Automatic starts / duplicates blocked / stub reads / deadline matched?
  Extra starts after restart / starts after revocation
```

This exercise leaves real alert settings and work untouched.
