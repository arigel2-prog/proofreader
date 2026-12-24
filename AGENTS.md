# Notes for AI reviewers and coding agents

Proofreader is a Chrome extension and an Outlook add-in. Read README.md and PRIVACY.md first.

## Test
- `npm ci && npm test`
- `python3 tests/browser_test.py` (real Chromium, after a build)

## Code Review Rules
- Privacy comes first. Look for private details that can leave the computer without a label from `shared/redact.js`.
- API keys must go only to the provider that the person chose. Content scripts must never get them.
- Text from emails and from AI answers is untrusted. It must be escaped before it goes into HTML.
- Applying a change must never alter the signature or the earlier emails in a thread.
- Sound must never be saved, and must never go to a cloud service before the person agrees.
- The private translation and private dictation must never fall back to a cloud service.
- The check on Send must never block an email because of an error in Proofreader.
- `outlook-addin/launchevent.js` runs in an old JavaScript engine. No DOM.
- Put no personal data, names of real clients or keys in this repository.
