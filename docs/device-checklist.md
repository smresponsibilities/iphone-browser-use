# Physical iPhone release gate

Use a dedicated project and a public test page. Do not test on real submissions until these checks pass.

1. Install v0.4 and remove earlier scripts. Queue a title read; approve and verify the receipt.
2. Queue a page text read. Cancel; verify no receipt. Repeat and approve.
3. Inspect fields on a known listing form. Check that passwords, hidden fields and existing values are not returned.
4. On a controlled test form, queue one draft; review the exact field and text. Approve, inspect the field and verify no submit occurred. Repeat with an already-filled field; it must refuse.
5. Change the DOM or navigate between preview and approval. It must refuse or report that the receipt did not prove insertion.
6. Test an expired command, wrong pairing, wrong source navigation and a replay. None should trigger a new action.
7. Stop/close, disable the extension, and expire outstanding commands.

Record iOS version, Userscripts version, command IDs (dummy data only) and observed behavior. A successful database receipt alone is not a physical-device pass.

## v0.5 additions

Test a manual security challenge, empty/late-loading form, standalone input, batch with a replaced field, occupancy check, and a new public page requiring both local and server approval. Check that no network call occurs before local activation. Verify the compact panel is usable with Safari's keyboard open.