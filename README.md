# iPhoneBrowserUse

Let ChatGPT read approved pages in your real iPhone Safari browser. No Mac, PC, rented browser or separate model API key.

I started this because I wanted to submit and verify project listings from my iPhone without paying a browser automation provider. The first working version sent a page title from Safari back to ChatGPT through Supabase. The next one returned links from the same page.

**Status:** experimental, approval-based browser bridge. Reading page titles and links has been tested on a physical iPhone. Clicking website controls, filling forms and submitting them are not implemented.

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
| `navigate` | Approval receipt for an exact approved destination |

v0.3 adds a command selector, preview cancellation, a minimized panel and a second check before sending data. The v0.3 build has local unit tests; its physical-device test is pending. Navigation approval does not prove the destination loaded.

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

For a new installation, apply `private-build/setup.sql` once. If upgrading an existing compatible v0.2 deployment to v0.3, do not rerun the schema. Rebuild using the same approved URLs and pairing configuration, or rotate the token and enqueue new commands.

### Your first command

In the SQL editor or authorized integration, replace the example values with the generated hash and an approved URL.

```sql
insert into public.safari_commands (pairing_hash, action, target)
values ('YOUR_SHA256_HASH', 'read_title', 'https://example.org/')
returning id, expires_at;

select id, action, target, result, expires_at
from public.safari_commands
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

Only use deliberately approved public pages. Never enable this on mail, payment, account, login or other sensitive pages. Every result requires an on-device approval; no arbitrary JavaScript, automatic clicks, credential access or form submissions are supported. Safari must be open. The script cannot guarantee that a URL is public merely because it is allowlisted; review each preview. See [SECURITY.md](SECURITY.md) for the actual trust boundary.

No separate browser API fee was needed for the prototype. Supabase free-tier eligibility and ChatGPT access limits still apply. This is not a claim of unlimited free usage or support for every LLM app.

## Tests

```sh
node --check src/safari-bridge.user.js
node --test tests/security.test.cjs
```

The checked-in tests exercise the command validator, URL handling, expiry, replay rejection, bounded results, preview changes and form inspection. They do not replace real Safari tests or database policy tests. Title and link round trips were verified on a physical iPhone in earlier versions.

## Author

[Shivam Mahajan](https://shivammahajan.com/) · [GitHub](https://github.com/smresponsibilities)

Built as a practical experiment in using an existing AI chat subscription with the browser already on my phone. If you try it, please report your iOS version, the command type and what happened, without sharing your private pairing token or live receipts.

MIT licensed. Independent project; not affiliated with Apple, OpenAI or Supabase.
