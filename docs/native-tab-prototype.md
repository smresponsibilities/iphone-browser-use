# Native Safari tab prototype

This is an independent local-only proof of the browser.tabs boundary. It does **not** replace the working userscript or connect to Supabase. No content scripts, private-page inspection, tab-wide permission, remote messages, auto-submission, credentials or persistence are included.

Open, inspect and focus only the exact public portfolio URLs configured in native/background.js. The local extension popup must initiate every action. The list contains only tabs opened by this instance, not the user's general Safari history. An opaque handle, not the browser's numeric ID, is returned. Entries expire after 10 minutes; the extension loses ownership on removal, replacement, navigation, reload, denied URL access, or background unload. The tab may remain open but is not silently recovered. Close requires the tab to be active, a local confirmation, and exact URL revalidation. Safari's tab APIs are not an atomic compare-and-remove transaction; a navigation or focus change between validation and the operation is a residual platform race.

## Build and physical test

See Apple's [Safari Web Extension packager](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari) and [permissions](https://developer.apple.com/documentation/safariservices/managing-safari-web-extension-permissions). On a Mac with Xcode, use xcrun safari-web-extension-packager native (older tool name safari-web-extension-converter). Inspect --help for supported options, choose iOS and Swift, build the generated project and enable the extension on the test device. No signed IPA or iOS build is claimed. Use only a permitted signing method; the iPhone must grant the host permission.

The Linux CI validates the JavaScript contract using mocked tab APIs. Required physical acceptance: open background and foreground tabs; focus an approved tab; close only an active managed tab with confirmation; forget without closing; navigate outside the allowlist and confirm ownership is dropped; suspend/reload the extension and verify stale handles fail closed. If Safari omits sender.url or tab.url, the prototype refuses the operation; verify behavior rather than weakening checks.

Native relay integration is a separate step: design scoped session handles, bind current exact URLs and local consent, then add the transport only after these device tests. Apple's iOS nonpersistent background page requirement remains: no guaranteed continuous execution or locked-screen service. No live database changes.

## CI build evidence

The native-contract job exercises the broker plus the actual mobile-sized popup using a mocked extension runtime. Screenshot evidence is from the popup harness, not from physical Safari. Competing focus/close calls are rejected instead of queued; a failed mutation is never automatically replayed.

On macOS CI (or a Mac with Xcode and an installed iPhone simulator), run `bash tools/certify_native_ios.sh`. The script detects Apple's packager name, generates an iOS-only Swift wrapper, copies resources, discovers the containing-app scheme, builds for the simulator without developer credentials, checks the embedded Safari extension point and exact resource hashes, then installs and launches the containing app. It captures a launch/process record, simulator screenshot and simulator app ZIP. The containing app launch does not certify that Safari enabled the extension, that permissions were granted, or that actual tab APIs worked. The simulator ZIP is not a device-installable IPA. Device signing and the physical test remain separate gates. No Apple account credentials are needed for this CI gate. No App Store/TestFlight upload.
