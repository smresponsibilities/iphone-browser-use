# Recover after a ChatGPT limit or interrupted turn

The phone and the controller have independent lifetimes. A ChatGPT message limit, context limit, failed connector call or a closed conversation does not cancel queued database commands. The bridge cannot inspect your ChatGPT quota or tell when a conversation stops responding.

## If ChatGPT stops

Tap Disconnect in the Safari panel before leaving an interrupted workflow. A dispatched request may already have committed. If Safari was closed or killed, its heartbeat becomes stale after 45 seconds; sessions expire after ten minutes and commands expire after two minutes by default. A stale heartbeat does not mean a command was never executed. Do not approve old drafts when returning to the page.

| Problem | Recovery |
| --- | --- |
| Conversation too long | Open a new chat, provide a short task checkpoint, and reconnect Safari. |
| Model or account usage limit | Wait for the applicable reset or use an available supported model. A new chat does not reset an account limit. |
| Supabase integration limit or error | Stop issuing commands. Check the integration and its provider status; use the SQL editor for read-only reconciliation if needed. |
| Tool call timeout or lost reply | Inspect the existing command ID before retrying. A database insert or receipt may have succeeded. |
| Safari suspended, reloaded or offline | Disconnect or reopen the approved page and connect again. Reconcile the old session first. |

See OpenAI's [context limits](https://help.openai.com/en/articles/20001639-why-does-chatgpt-say-context-window-full-or-chat-memory-full) and [app usage limits](https://help.openai.com/en/articles/20001497-troubleshooting-plugins-and-apps-in-chatgpt). This project does not bypass these limits.

## Recover from the database

Run [recovery.sql](../sql/recovery.sql) in the dedicated project's SQL editor or through an authorized operator. It reports session and command metadata only, never page text, draft contents or pairing secrets. Select the intended session; do not assume the latest session is yours if multiple devices are registered.

A command with no result has no recorded claim; a request may still be in flight. A draft or navigation command with a result but no outcome is uncertain, not permission to repeat it. An outcome of inserted_locally means the draft was inserted, not submitted. A navigation_requested outcome is not proof of arrival. Inspect the actual page for uncertain actions. Never infer a successful submission from this bridge.

To revoke a known, still-active session as operator, substitute its UUID in the following statement. The expiry predicate avoids updating expired sessions, whose trigger rejects updates.

```sql
update public.safari_sessions_v06
set state='closed'
where id='SESSION_UUID' and state='active' and expires_at>now()
returning id,state;
```

Start a fresh, locally approved session before continuing. Do not copy pending actions into it automatically.

## Keep a checkpoint outside the conversation

Record the dedicated project reference privately, intended public URL, task goal, session ID, last command ID, observed result status, and next intended step. Keep this in a private note or ChatGPT Project. Do not save publishable keys, pairing tokens, raw page contents or private installers in a public issue. A ChatGPT Project can help organize context but does not remove plan limits.

Use one short prompt in the new conversation:

> Resume iPhoneBrowserUse using my dedicated Supabase project. Read docs/duplex.md and docs/recovery.md from the repository. My goal is [goal], approved page is [URL], previous session is [UUID], last command is [UUID]. Inspect session and command metadata first. Do not replay or submit anything. Reconcile uncertain actions and ask me to reconnect if the session is stale. Batch only necessary public reads and keep a compact checkpoint for the next turn.

## Avoid duplicate work

Generate a command UUID before inserting; keep it in the checkpoint. If the insert times out, query that ID before considering a retry. Use ON CONFLICT (id) DO NOTHING for the same logical command and check that the stored session, action and target match. Do not generate a new ID simply because the response was lost. Do not retry an expired or uncertain write automatically.

Keep tool output small: request only the session/command IDs and statuses needed to proceed; fetch a bounded result only when relevant. Group independent read-only observations in a single operator turn, not an unrestricted batch of writes. The controller is still turn-based and does not run while the model is unavailable.

## Multi-tab continuation

Each connected document has its own session UUID, shown in the v0.7.1 panel. Two tabs on the same URL may therefore have different sessions. Use the explicit session UUID, device and target to select a queue; never select a session by URL alone. The inventory in recovery.sql reports pending commands, receipts and new-tab requests, not the list of actual Safari tabs. Heartbeat freshness does not establish visibility. The paired device is the RLS trust boundary; per-session routing is enforced by the official client and operator queries, not isolation from a compromised pairing token.

For a new conversation, keep the exact session UUID and command UUIDs, plus the approved URL and next intended step. Reconcile the existing rows before sending anything else. A new page still requires explicit local consent. If a new-tab request is recorded, verify that the destination actually opened before creating another request; an independently consented destination session is evidence of arrival but does not uniquely prove which request opened it.

## Copyable checkpoint (v0.7.2)

Tap **Copy session checkpoint** in the visible bridge panel when the userscript manager supports `GM.setClipboard`. Paste the JSON privately into the next chat along with your next goal. It contains only version, exact previously approved public target, session UUID, expiry, background-read choice, local connection status, last confirmed command UUID, action and receipt status. No pairing key, page content, draft data or access token. The checkpoint is a hint; consult the database for authoritative receipts and expiry. Local disconnected status is not proof that the server close succeeded. Never resume old consent or replay an uncertain action just because a checkpoint exists. Copy before leaving a page if you need its metadata; the client does not automatically persist it.

The upstream Userscripts issue [#667](https://github.com/quoid/userscripts/issues/667) documents shared tab-bound storage between scripts and a planned API deprecation. Do not use GM.getTab/GM.saveTab as an ownership proof or store credentials/consent in it. A native extension is the appropriate boundary for tab identity, scoped to extension-managed tabs and current granted host permissions.
