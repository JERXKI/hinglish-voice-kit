# Contributing to hinglish-voice-kit

Thanks for helping make Hindi/Hinglish voice work better on the web! 🎙️

## Getting started

```bash
git clone https://github.com/JERXKI/hinglish-voice-kit.git
cd hinglish-voice-kit
npm test          # no dependencies to install; uses node --test
npm run demo      # serve the demo at http://localhost:5173/examples/
```

You need Node.js 18+ for the tests. The demo needs a browser with the Web
Speech API (Chrome/Edge work best) served over `localhost` or HTTPS.

## Making changes

- Keep the library **zero-dependency** and build-step-free (plain ES modules).
- Browser APIs must stay injectable (`recognitionCtor`, `synth`,
  `utteranceCtor`, `env`) so everything remains testable in Node.
- Add or update tests in `test/index.test.js` for every behaviour change.
- Update `src/index.d.ts` and the README API section when the public API changes.
- Keep commits small and describe *why*, not just *what*.

## Good first contributions

- More `devanagariToRoman` test cases (conjuncts, nukta letters, schwa deletion)
- Voice-name patterns for other Indian languages (Bengali, Tamil, Telugu, …)
- Browser quirk reports: device, browser version, what broke, error code
- Demo improvements and accessibility fixes

## Reporting bugs

Please include: browser + version, device/OS, language used (`hi-IN`/`en-IN`),
the exact error code/message, and whether the page was on HTTPS/localhost.
Microphone and voice availability vary a lot by device, so details help.

## Pull requests

1. Fork the repo and create a branch.
2. Make your change with tests; run `npm test`.
3. Open a PR describing the problem and your fix.

By contributing, you agree your contributions are licensed under the MIT License.
