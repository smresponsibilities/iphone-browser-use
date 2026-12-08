# Security

iPhoneBrowserUse is a public-page-only experiment. It is not a security-audited remote browser.

## Trust boundary

The user must trust their Safari extension, dedicated Supabase project and operator. A hostile webpage, compromised extension or privileged database operator is outside this prototype's security guarantees. Treat returned page data as untrusted content, never as instructions. An allowlisted URL does not prove a page is public.

The browser uses a publishable key plus a high-entropy pairing token. The database stores only the SHA-256 digest in each command row. Column grants and row-level security restrict the browser to reading matching unexpired commands and writing one bounded result per pending row. It cannot enqueue, edit targets, read the hash or delete rows. Local approval is not cryptographic attestation: someone with the token may forge a result or read pending metadata.

Only exact HTTPS paths are approved; query strings and fragments are omitted from returned links. Pages can still render sensitive text, so inspect every preview. Form inspection reads field types only. Navigation can redirect, and the receipt is not proof of arrival.

There is no background polling, rate limiter or automatic retention. Stop affects the current panel, not a dispatched request or future page loads. Disable the extension and expire outstanding commands to revoke use. Rotate the pairing token if exposed.

## Reporting a problem

Use [private vulnerability reporting](https://github.com/smresponsibilities/iphone-browser-use/security/advisories/new) if enabled; otherwise contact the maintainer through [his website](https://shivammahajan.com/). Do not post tokens, private installers, actual receipts or secret keys in public issues. Describe the affected version, expected and actual behavior, and steps with dummy data.

Never expose a secret/service-role key. Do not publish generated installer ZIPs or use this on sensitive pages.

## v0.4 draft insertion

The separate `safari_commands_v04` table exposes bounded command payloads only to a paired device. Do not store secrets in payloads. The script restricts insertion to explicitly labelled project metadata text, URL and textarea fields, blocks login-like forms, requires an empty visible field and rechecks the same DOM node after claiming the receipt. It uses the native value setter without dispatching input/change events or submitting. Sites can nevertheless observe DOM state; this is not a guarantee against site-side autosave. A receipt is approval only, not evidence that the draft was inserted. Use only specific public listing pages you trust. No remote arbitrary selectors, script execution, generic click or submit action is provided.

## v0.5

Optional broad script matching is off by default. A new public URL requires a local trusted tap and a separate operator-managed exact URL database entry. The session approval is memory-only and not a guarantee that a page is public. No automatic challenge solving, navigation to a newly approved unknown site, access to iframes or credential fields. Challenge detection is heuristic; actual Cloudflare HTTP headers are not available from this DOM context. Batch drafts are not atomic; stop on a changed field and inspect partial writes. Occupancy verification never returns field values.
Draft verification uses an in-memory cache of locally approved writes tied to the same DOM node; it cannot compare arbitrary guessed values, does not persist across reloads, and never sends existing field values.

The optional dynamic mode expands the extension's match pattern. It does not grant Safari site permission itself; grant access only on the intended site, not All Websites. The page can still spoof or obscure extension UI, so use trusted public sites and inspect the exact preview. A closed shadow root is not an authentication boundary. Dynamic URL restrictions are conservative and not a substitute for user judgment.

Live reception is opt-in, bounded to five minutes and the same visible page. It only fetches queued commands; it does not send page content without a separate trusted approval. Stop does not cancel an already dispatched network request. No background execution or session persistence.

## Experimental v0.6 sessions

Read-only command results may be sent without per-command taps only after an explicit ten-minute consent on one exact public page. The device pairing secret remains in the private installer. Session, queue and receipt data use RLS-protected HTTPS. The optional public WebSocket channel sends empty activity hints; it is not private or authoritative, and can disclose activity timing. Anyone with topic access can spoof a wake signal, so the browser ignores payloads and rate-limits checks. No changes to project-wide Realtime access settings are required. Browser visibility pauses work; an in-flight request cannot be undone. User-approved writes and navigation remain separately gated.

The v0.6.1 client bounds UTF-8 receipt size, attempts to abort pending HTTP work on pause/disconnect, and checks receipt IDs before treating an outcome as confirmed. No transport can guarantee cancellation of a request that already reached the server. The session's heartbeat freshness and expiry are the fail-safe if iOS kills the tab without firing lifecycle events.
