# Safari injection diagnostic

Standalone, optional local-only userscript. Install in your configured Userscripts directory and refresh the extension list, then reload https://example.org/ or https://shivammahajan.com/. The overlay shows whether injection occurred, whether the GM network API is exposed, and whether this is the top frame. No network calls, credentials or database setup. Close the panel or remove the diagnostic when finished. API availability is not proof of network connectivity. The v0.6.1 script was seen running on a physical iPhone, but this diagnostic itself has not been run on that device.

Test with `node --test diagnostics/diagnostic.test.cjs`. The VM tests use a stub DOM; they do not certify iOS injection.
