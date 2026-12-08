# Interactive sessions (v0.6, experimental)

This is a new session protocol, not a background iOS service. Connect on an explicitly approved public URL for ten minutes. The operator sees the session ID, exact URL and last contact in Postgres. Read commands return automatically while Safari is visible; drafts and navigation still require a separate local approval. Switching to ChatGPT pauses the browser; returning to the same Safari page can resume within the original expiry. The controller cannot keep Safari awake in the background.

The transport attempts a Supabase WebSocket for empty wake and receipt notifications. It uses a public topic with a random identifier; the topic is not authentication, and another subscriber may observe activity timing or send empty hints. The authoritative queue and all data use the paired REST API with row-level security. If site CSP blocks WebSockets, the HTTPS fallback checks every 2.5 seconds. No challenge bypass, credentials, arbitrary scripts or automatic submission.

## Installation

Apply `sql/duplex.sql` once in a dedicated project. Run `python3 tools/build_duplex.py` (or ask a ChatGPT file runtime to run it using your public project configuration). Apply the generated register-device SQL and install only the private userscript. Remove older scripts. Enable permission for the intended site only.

## Controller

After tapping Connect & allow public reads, inspect sessions:
```sql
select id,target,state,last_seen,expires_at from public.safari_sessions_v06
where state='active' and expires_at>now() order by last_seen desc;
```
Queue only against the session and current exact URL:
```sql
insert into public.safari_commands_v06(session_id,action,target)
values ('SESSION_UUID','read_page','https://example.org/');
select id,action,result,outcome from public.safari_commands_v06
where session_id='SESSION_UUID' order by created_at;
```
Do not send sensitive information. If last_seen is older than 45 seconds, Safari is likely paused or disconnected. Pending commands expire after two minutes by default; queue a new one if needed. A read result is the snapshot; a write claim is not execution proof. The outcome distinguishes local insertion from failure or an uncertain/partial write. Verify in Safari. An external controller can subscribe to the signal topic, but the ChatGPT Supabase connector only supports explicit calls, not a continuous socket subscription.

Revoke a session with `update public.safari_sessions_v06 set state='closed' where id='SESSION_UUID';`. Disconnect locally for immediate stop. A request already sent may finish. For a new site, explicitly add the exact URL to safari_allowed_v06, grant Safari permission and connect on that page. A page load or navigation needs new local consent.

Physical iPhone and hosted Realtime integration tests are required before claiming this is a reliable live session. 

## Lifecycle audit (v0.6.1)

A WebSocket that never joins falls back to HTTPS after five seconds; unacknowledged heartbeats and channel errors close the socket. Poll failures back off to a maximum of 15 seconds. Expired action previews no longer block later commands. Disconnect and visibility loss attempt to abort in-flight Userscripts requests, but an already committed remote receipt cannot be undone. Navigation is issued only after a confirmed approval and outcome; its receipt is still not proof of arrival. Reopen the Userscripts popup after replacing a script, then refresh the page. See [Userscripts API](https://github.com/quoid/userscripts#api), [Realtime protocol](https://supabase.com/docs/guides/realtime/protocol), [WebKit suspension notes](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/), [WebSocket resume bug](https://bugs.webkit.org/show_bug.cgi?id=308073) and [PostgREST preferences](https://docs.postgrest.org/en/stable/references/api/preferences.html). A real hosted relay/device test is separate from mocked browser tests.

For an interrupted controller turn or a new chat, use [the recovery procedure](recovery.md) before enqueuing more commands.

## Optional background reads and new tabs (v0.7.0, experimental)

Before connecting, select **Allow public reads in this tab while hidden (best effort)** to opt in for the original ten-minute session. The default remains foreground-only. Hidden mode closes the WebSocket and uses a slower 15-second HTTPS polling interval when the tab can run. Only the six automatic public read actions can be processed in this mode. All draft, verification and navigation actions remain pending until the tab becomes visible again. A visibility transition invalidates in-flight work; already committed receipts cannot be undone. iOS may suspend or discard a tab at any time, including when another tab or app is visible. No keep-alive tricks, indefinite background service, or guaranteed screen-lock operation. See [WebKit background behavior](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/) and [Apple extension lifecycle](https://developer.apple.com/documentation/safariservices/optimizing-your-web-extension-for-safari).

A normal allowlisted `navigate` command with `payload: {from: CURRENT_URL}` now offers **Approve & open new tab** when Userscripts provides `GM.openInTab`. The user can choose that instead of same-tab navigation. The new tab is requested in the background, using the exact approved destination, only after a visible trusted tap and confirmed database claim. A `new_tab_requested` outcome means a request was authorized, not that the destination loaded or even that Safari successfully opened it. Inspect the tab and explicitly connect on that page; the original session does not transfer its consent. No arbitrary tab listing, hidden write, automated submission, or permission escalation. See [Userscripts API](https://github.com/quoid/userscripts#api).

The browser regression suite simulates visibility changes and the tab-opening API. Actual iOS hidden-tab execution, suspension/resume and new-tab delivery must be tested on-device. The previous v0.6-series DIYPets session returned its title, three headings and nine text blocks through the real relay. That establishes the earlier public-read path, not the new v0.7.0 features.

## Tab controls and recovery (v0.7.1)

The navigation preview now offers a background-tab and a foreground-tab option. Both require a trusted visible approval. A visible connected tab also offers **Disconnect & close this tab** if the manager exposes GM.closeTab, followed by an explicit confirmation. It closes only the calling tab; no remote tab IDs are accepted. A local disconnect is immediate, but the server close receipt can be interrupted by tab disposal; heartbeat expiry remains the fallback. Session UUID and background-read consent are shown on the panel. Hidden reads filter the server queue to read-only actions before applying the bounded limit, preventing pending navigation or drafts from starving reads. The controller inventory and handoff are described in recovery.md.

The Userscripts release API supports opening tabs and closing the caller; it does not expose an arbitrary tab inventory or activation API. Remote focusing, browser-wide tab discovery and reliably tracking or closing a previously opened tab after it has been repurposed are intentionally not implemented. A native Safari Web Extension would need browser.tabs permissions, exact URL checks, a per-tab ownership/lifetime model, explicit consent, and testing on iOS. Apple requires nonpersistent extension background pages on iOS, so even that route cannot guarantee persistent screen-locked execution. See [Userscripts release API](https://github.com/quoid/userscripts/tree/release/4.x.x#api) and [Apple's Safari extension guide](https://developer.apple.com/videos/play/wwdc2021/10104/).

## Lifecycle hardening (v0.7.2)

Queue error backoff now resets only after a successful pump, rather than every successful heartbeat. Visibility restoration aborts outstanding hidden-mode requests and invalidates their epoch. Invalid expiry responses attempt server-session closure before failing locally. Navigation validation rechecks both exact URLs against the private-host and URL guard, even when a misconfigured installer listed an ineligible target. The local clipboard checkpoint is an optional metadata handoff, not a session-resume mechanism. Browser tests exercise default hidden pause, foreground resume, clipboard shape and invalid-expiry cleanup.

### Remaining native-extension boundary

Apple documents permission-gated `browser.tabs` operations on iOS and nonpersistent extension background pages. A native extension may support tab activation and a limited inventory of explicitly enrolled tabs; it cannot promise background availability. Keep browser tab IDs local, revoke ownership on navigation to an unapproved URL or removal, require visible consent for mutations, never accept arbitrary remote tab IDs, and never expose unrelated tab URLs. Do not claim native support until a signed build and physical iOS test exist. [Apple iOS extension guide](https://developer.apple.com/videos/play/wwdc2021/10104/) · [Safari lifecycle](https://developer.apple.com/documentation/safariservices/optimizing-your-web-extension-for-safari).
