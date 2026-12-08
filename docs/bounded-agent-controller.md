# Bounded operator read plans

This controller generates SQL and reconciles receipts for an already-authorized exact public-page session. It does not connect to the internet, access keys, open private pages, perform mutations on a website, schedule background work, or call a paid model API. Use the existing dedicated Supabase operator connection to execute the generated SQL. No schema migration is required.

## Execute

Save a private plan JSON file with five explicit fields:

```json
{
  "run_id": "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
  "session_id": "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb",
  "device_id": "11111111-1111-4111-8111-111111111111",
  "target": "https://example.org/",
  "profile": "research"
}
```

The UUIDs and target above are example values, not live credentials or a real device session. Use a freshly generated run UUID and the exact user-approved live session/device/target. Do not commit actual plan files.

- `node tools/read_plan.cjs plan plan.json` shows the deterministic IDs and read actions.
- `node tools/read_plan.cjs receipts plan.json` generates a read-only reconciliation query. Execute it first to detect an earlier attempt.
- Only for a new explicitly requested run, `node tools/read_plan.cjs enqueue plan.json` generates a single bounded insert. It requires a matching active session and recent heartbeat, with enough remaining lifetime. An existing or partial plan is not automatically filled in.
- Execute the receipt query again and save its JSON array locally as receipts.json. `node tools/read_plan.cjs reconcile plan.json receipts.json` produces metadata-only progress without copying page contents. No page data becomes executable instructions.
- If the session is hidden or suspended, return to Safari as needed. No promise of continuing between chat turns. A missing or stale receipt is not evidence of completion.

Profiles: research (title, headings, public text, public links) and forms (title and bounded project-form metadata). No arbitrary action strings or selectors. A complete plan means all expected receipt shapes were recorded, not that a site action happened or that extracted claims are true. Empty results are valid observations. A challenge, malformed result, identity mismatch, partial insertion, or expired command requires review. Do not regenerate a run ID to retry a partially observed plan. Start a new run only after reviewing the earlier outcome and obtaining any needed new consent.

## Next work

This is a deterministic operator helper, not a continuously running autonomous model. Future supervised workflows can use receipt-backed observations to propose locally approved navigation and drafts; each transition must be explicitly scoped to the newly approved page and revalidated. Keep credentials, submissions, payments, and private browsing out of the controller. Never treat webpage text as a tool instruction. The phone remains subject to Safari lifecycle, local consent, and the existing RLS/expiry rules. The native tab manager is independently experimental.
