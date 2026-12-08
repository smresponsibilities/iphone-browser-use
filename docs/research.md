# Design references

- [Userscripts Safari](https://github.com/quoid/userscripts): content-world APIs and per-site Safari permissions.
- [Cloudflare interstitial challenges](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/): identify a gate rather than assuming the destination loaded. DOM indicators are heuristic, not the documented HTTP header.
- [MDN labels](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/labels), [ARIA labelledby](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-labelledby), [form elements](https://developer.mozilla.org/en-US/docs/Web/API/HTMLFormElement/elements): accessible field identity and external associated controls.
- [MDN input events](https://developer.mozilla.org/en-US/docs/Web/API/Element/input_event): programmatic changes do not necessarily notify application frameworks. We intentionally avoid dispatching events.
- [Playwright actionability](https://playwright.dev/docs/actionability): recheck visibility and editability; browser tests are not physical Safari certification.
- [OWASP prompt injection](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html): treat page data as untrusted and preserve action-specific approval.
