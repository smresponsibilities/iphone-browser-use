# Changelog

## 0.8.0 (experimental)

- Add opt-in bounded semantic observations with labelled links and document-local project field refs.
- Ref-bound drafts reject replaced, superseded and expired refs and retain visible approval.
- Add a semantic operator profile and browser/SQL regression coverage; no database migration.


## 0.7.2 (experimental)

- Fix retry-counter reset, visibility epoch races and invalid session expiry cleanup.
- Recheck destination eligibility even for mistakenly allowlisted private URLs.
- Add explicit metadata-only clipboard checkpoint for interrupted conversations.
- Add regression tests for default hidden pause, resume and checkpoint redaction.


## 0.7.1 (experimental)

- Opt-in hidden public reads, filter the queue before limiting results, and keep writes/navigation foreground-only.
- Open approved destinations in foreground or background tabs; local confirmation to disconnect and close only the calling tab.
- Session IDs, bounded operator inventory, and recovery guidance. No arbitrary browser tab access.
- The v0.6-series physical DIYPets read round trip returned three receipts; new v0.7 behavior awaits physical validation.

## 0.6.3

- Explicit clean-URL recovery for tracking parameters, fragments and approved index/trailing slash variants.
- Separate startup errors and private ChatGPT host exclusion.


## 0.6.1

- Fix expired action blocking, socket join timeout, missing heartbeat replies, navigation disconnect race and unconfirmed outcomes.
- Bound UTF-8 response size and retry rate; abort pending requests on visibility loss or disconnect when supported.
- Test stuck-socket HTTPS fallback and expired pending actions.


## 0.6.0 (experimental)

- Device-bound, expiring foreground sessions with automatic public reads after local consent.
- Separate approval and outcome receipts for draft actions.
- Optional WebSocket wake/receipt signals, with paired HTTPS queue fallback.
- Physical iPhone and hosted transport verification pending.


## 0.5.1

- Optional five-minute foreground command reception; per-command approval preserved.
- Split command fetch into exact-target and navigation queries to simplify REST filtering.
- Stop polling when the page becomes hidden or the user stops/minimizes the panel.


## 0.5.0

- Challenge and sensitive-page diagnostics, accessible labels and project-related placeholders.
- Compact panel, standalone native fields, optional local per-page approval and server URL allowlist.
- Up to four draft fields per approval, and occupancy-only verification.
- Retry after dynamic form loading. No challenge solving or automatic submission.


## 0.4.0

- Bounded public-page text and labelled project-field inspection.
- Explicit approval to insert one draft into an empty eligible field; no automatic submission.
- Navigation bound to the exact current approved page.
- Separate v0.4 relay table preserves earlier installations.
- Adds regression tests for malformed payloads, replaced fields, login forms and bounded text. Physical iPhone validation pending.

## 0.3.0

- Select from queued commands for the current page.
- Cancel or minimize a preview without sending it.
- Deduplicate link origins and reject changed previews before approval.
- Keep the v0.2 database schema.
- Unit tests pass locally; physical iPhone testing pending.

## 0.2.0

- Reusable, expiring command queue.
- Public-page title, heading, link and form-type inspection.
- Approval-based navigation to an exact allowlisted URL.
- Verified a link-reading round trip on a physical iPhone.

## 0.1.x

- Initial Userscripts panel and one-time title command.
- Fixed Safari initialization and approval-button issues.
- Verified a page-title round trip through Supabase on a physical iPhone.
