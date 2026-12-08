# iPhoneBrowserUse

Use ChatGPT to read public pages and prepare project listings in Safari on your iPhone. No Mac, PC, rented browser or separate model API key.

I started this because I wanted to submit and verify project listings from my iPhone without paying a browser automation provider. The first working version sent a page title from Safari back to ChatGPT through Supabase. The next one returned links from the same page.

**Status:** experimental, approval-based browser bridge. Title, link and page-text receipts have been verified on a physical iPhone, including receipts from external domains. Draft insertion is experimental; v0.5 supports up to four eligible fields per approval. No automatic clicking or submission. v0.5 has not yet been tested on a physical iPhone.

## How it works

```text
ChatGPT (Supabase integration)
          |
          v
Your dedicated Supabase project
          |
          v
Userscripts in Safari on your iPhone
          |
          v
Review preview → approve → return result
```

Safari stays on your phone. Supabase holds short-lived commands and their results. The script checks for commands only when you tap a button. It does not run an AI model or take over your entire phone.

## What you can do

| Command | Result |
| --- | --- |
| `read_title` | Page title |
| `read_headings` | A bounded list of headings |
| `read_links` | Approved URLs or external link origins |
| `inspect_forms` | Types of form fields, not their values |
| `read_page` | Up to 25 bounded visible public text blocks |
| `inspect_fields` | Labels and positions of eligible project metadata fields |
| `fill_field` | One explicitly approved draft in an empty field; no input/change events or submit |
| `fill_batch` | Up to four approved drafts in distinct empty fields |
| `verify_fields` | Local draft match or occupancy status, without returning existing values |
| `navigate` | Approval receipt for an exact approved destination |

v0.5 preserves command selection, cancellation and preview rechecks. It uses a new table so existing v0.2/v0.3/v0.4 installs do not lose their receipts. Navigation approval does not prove the destination loaded.

## Set up on an iPhone

You need Safari, [Userscripts](https://apps.apple.com/app/userscripts/id1463298887), a free [Supabase](https://supabase.com/dashboard) organization with room for a project, and either the Supabase SQL editor or a ChatGPT session with access to its Supabase integration. ChatGPT integration availability depends on your account. The SQL editor can be used to test the bridge even without an AI integration.

1. Install Userscripts from the App Store. In Settings → Apps → Safari → Extensions, enable Userscripts. Open the app and select a folder in Files.
2. Create a Supabase organization on the Free plan. Connect the integration to that organization if using ChatGPT. If you see "No organizations found", create an organization and retry authorization.
3. Create a dedicated Free project. Confirm the quoted project cost is zero; don't upgrade or add paid services. Never point this at an application database.
4. Choose a few exact HTTPS public page URLs (including their trailing slashes where applicable). Generate a private installer as described below. Apply the generated SQL only to the new project's SQL editor.
5. Download the installer ZIP to Files, tap to extract it and move its `.user.js` file into your Userscripts folder. Remove earlier bridge scripts. Open an approved URL in Safari, enable Userscripts for that domain and refresh.
6. Queue a title command using the SHA-256 pairing hash. Tap **Check for commands** in the Safari panel. Review the preview and tap **Approve exact preview**. Query the receipt from the database and confirm its ID and result.

### Generate an installer

The checked-in script is a template, not a ready-to-run extension. It deliberately contains placeholders. Obtain your own project's reference and **publishable** key from its dashboard; never use a secret or service-role key.

For a phone-only setup, give your ChatGPT session this repository and ask it to run `tools/build.py` in its file runtime, using your chosen URLs and your own project's publishable key. Ask for a private ZIP and the generated setup SQL/hash, not for the secret token in chat. If file execution or the integration is unavailable, you can run the builder on a computer instead.

```sh
python3 tools/build.py
```

The builder generates a random pairing token and writes the private files to `private-build/`. Review the exact URL allowlist in the script and SQL. Keep the installer private. The hash is used when queuing commands; the raw token remains in the generated script.

For a new installation, apply `private-build/setup.sql` once. If upgrading from v0.2/v0.3/v0.4, apply the v0.5 setup SQL once: it creates a new table and leaves the old one alone. Generate a new pairing token, install the new script and queue commands in the new table.

### Your first command

In the SQL editor or authorized integration, replace the example values with the generated hash and an approved URL.

```sql
insert into public.safari_commands_v05 (pairing_hash, action, target)
values ('YOUR_SHA256_HASH', 'read_title', 'https://example.org/')
returning id, expires_at;

select id, action, target, result, expires_at
from public.safari_commands_v05
order by created_at desc limit 10;
```

Commands expire in 30 minutes by default. The maximum is one hour. A command is complete only when the database contains its result. For navigation, queue a separate title read after arrival.

## When something goes wrong

- **No organizations found:** create a free Supabase organization, then reconnect.
- **No panel:** check the script folder, extension permission, exact URL and that only the latest script is installed. Refresh Safari.
- **No command:** check the pairing hash, expiry and target URL. Queue a new command if expired.
- **Relay HTTP error:** check the project is active, the publishable key is enabled and setup SQL ran in that project. Do not loosen access policies to make the error disappear.
- **Preview changed:** check the command again and review the new preview.
- **Stop:** close the panel, disable Userscripts if you want it to stay off, and expire pending commands. A request already dispatched cannot be undone.

## Privacy and limits

Only use deliberately approved public pages. Never enable this on mail, payment, account, login or other sensitive pages. Every result requires an on-device approval; no arbitrary JavaScript, automatic clicks, credential access or automatic form submissions are supported. Field insertion is experimental: sites may observe value changes and some frameworks require manual typing. Only approve a draft on a deliberately approved project-listing page; review it and submit yourself. Safari must be open. The script cannot guarantee that a URL is public merely because it is allowlisted; review each preview. See [SECURITY.md](SECURITY.md) for the actual trust boundary.

No separate browser API fee was needed for the prototype. Supabase free-tier eligibility and ChatGPT access limits still apply. This is not a claim of unlimited free usage or support for every LLM app.

## Tests

```sh
node --check src/safari-bridge.user.js
node --test tests/security.test.cjs
```

The CI suite runs Node tests, installer checks, PostgreSQL permission tests and Chromium touch-driven scenarios with a simulated relay. These do not substitute for physical Safari testing. See the [public test run](https://github.com/smresponsibilities/iphone-browser-use/actions/runs/48108165335) and [device checklist](docs/device-checklist.md).

## Author

[Shivam Mahajan](https://shivammahajan.com/) · [GitHub](https://github.com/smresponsibilities)

Built as a practical experiment in using an existing AI chat subscription with the browser already on my phone. If you try it, please report your iOS version, the command type and what happened, without sharing your private pairing token or live receipts.

MIT licensed. Independent project; not affiliated with Apple, OpenAI or Supabase.

## Example: prepare a project listing

Choose a specific public submission URL in the installer, not an entire website or any login/account page. Queue `read_page` to read instructions and `inspect_fields` to find eligible fields. Both require a preview and a tap on the phone.

After reviewing the field metadata, queue one draft. The example below is illustrative: use the exact form index, field index, label and type returned by your own inspection. Never put passwords, contact details, payment information or other sensitive data in a command.

```sql
insert into public.safari_commands_v05 (pairing_hash, action, target, payload)
values ('YOUR_SHA256_HASH', 'fill_field', 'https://example.org/',
        '{"form":0,"field":0,"label":"Project website","type":"url","text":"https://example.org/"}'::jsonb);
```

Review **Approve and insert text (no submit)**. The bridge will only write to the exact eligible empty field. A database receipt records approval, not successful insertion. Inspect Safari to verify the text. If the form framework ignores the value, type or paste manually. Submit using the website's own button after review. Do not use this workflow for mass submissions or to circumvent site rules.

For navigation, set `payload` to `{"from":"https://example.org/"}` with the exact current approved page and use the approved destination as `target`. Other read commands use the default empty payload.

## New sites and v0.5 diagnostics

The builder defaults to fixed sites. Opt into the additional-site mode only if needed. In that mode grant Safari extension permission only for the individual public website; tap Approve this public page on each new page load. The database operator must separately add its exact URL to `public.safari_allowed_v05` before queuing commands. Never enable on account, email, payment or private pages. Additional sites must be opened manually; no automatic cross-site permission.

Security challenges return a status instead of empty fields. Minimize the panel, complete verification yourself if appropriate, then check again; the bridge never attempts to solve or bypass verification. The inspector briefly waits for late-loading fields (up to 1.4 seconds). Check again after the form loads if needed. Labels, accessible names and exact project-related placeholders are supported, including standalone native controls. Iframes, shadow-root controls, custom widgets and unlabeled inputs require manual entry.

`fill_batch` accepts up to four distinct field payloads in a `fields` array. Review all text before approval. It prechecks all fields, then inserts in order; a site change may cause a partial write, so inspect the result. `verify_fields` accepts the same field descriptors without text and reports whether a field still matches an approved draft written during this page load, or empty/nonempty/unavailable when no matching local history exists. Never returns raw field values. No events or submissions are triggered by the script.

Inspection diagnostics include bounded counts of native controls and forms; they never include form values. If a new page changes its URL through client-side routing, refresh and explicitly approve the new exact URL.

### Live reception (v0.5.1)

On an approved public page, tap **Start live command reception**. For up to five minutes the bridge checks for pending commands every three seconds while the page is visible. Each result, navigation or draft still requires a separate approval. Polling pauses while a preview is pending and stops on page hide, minimize, stop, expiry or request error. This is foreground polling, not a persistent WebSocket or an iOS background service. ChatGPT must still query receipts in its own active turn. No automatic page-data transfer or submission.

## Experimental interactive session (v0.6)

See [interactive session setup](docs/duplex.md). Automatic public-page reads after local consent, session-bound commands, explicit action approval and optional WebSocket signals. The existing v0.5 installer is unchanged.

If a chat reaches its context or usage limit, see [recovering an interrupted session](docs/recovery.md). Browser access is independent of the conversation, but ChatGPT limits still apply. Do not automatically replay uncertain actions.
