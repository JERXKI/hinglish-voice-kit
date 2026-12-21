# hinglish-voice-kit

Zero-dependency JavaScript helpers for **Hindi / Hinglish voice** in web apps,
built on the browser's Web Speech API.

- 🎙️ **Speech recognition** tuned for `hi-IN` / `en-IN` — interim results,
  safe auto-restart (Chrome stops listening on silence), friendly mapped errors
- 🔊 **Text-to-speech** with a best-Hindi-voice picker (Google हिन्दी,
  Microsoft Swara/Madhur, Apple Lekha, …)
- 🔤 **Script helpers** — detect Devanagari vs Roman, transliterate
  Devanagari → Roman Hinglish (`नमस्ते` → `namaste`)
- 🧪 Fully unit-tested in Node (browser APIs are injectable), TypeScript types included
- 📦 No dependencies, no build step, plain ES modules

## Install

```bash
npm install hinglish-voice-kit
```

Or use it directly in the browser as an ES module:

```html
<script type="module">
  import { createRecognizer, speak } from 'https://unpkg.com/hinglish-voice-kit/src/index.js';
</script>
```

> Note: speech recognition requires a **secure context** (HTTPS or
> `localhost`) and microphone permission.

## Quick start

### Listen (Hindi speech → text)

```js
import { createRecognizer } from 'hinglish-voice-kit';

const recognizer = createRecognizer({
  lang: 'hi-IN',        // or 'en-IN' for Hinglish spoken in English script
  interimResults: true, // live partial transcripts
  autoRestart: true,    // keep listening when the browser stops on silence
});

recognizer.on('result', ({ transcript, isFinal }) => {
  console.log(isFinal ? 'Final:' : 'Listening…', transcript);
});

recognizer.on('error', (error) => {
  // error = { code, message, hint, retryable, fatal }
  console.warn(error.message, '—', error.hint);
});

recognizer.start();
// recognizer.stop();
```

### Speak (text → Hindi voice)

```js
import { speak } from 'hinglish-voice-kit';

// Devanagari text is pronounced far more reliably than Roman Hinglish,
// even if your UI displays Roman script.
await speak('नमस्ते! आप कैसे हैं?', { lang: 'hi-IN', rate: 0.95 });
```

### Script helpers

```js
import { detectScript, devanagariToRoman, cleanTranscript } from 'hinglish-voice-kit';

detectScript('namaste दुनिया');      // 'mixed'
devanagariToRoman('भारत');            // 'bhaarat'
devanagariToRoman('चाय चाहिए');       // 'chaay chaahie' (approximate)
cleanTranscript('  namaste   ! ');    // 'namaste!'
```

## API

### `createRecognizer(options?)`

| Option | Default | Description |
|---|---|---|
| `lang` | `'hi-IN'` | BCP-47 language tag |
| `interimResults` | `true` | Emit partial transcripts |
| `continuous` | `false` | Keep listening after a final result |
| `maxAlternatives` | `1` | Recognition alternatives per result |
| `autoRestart` | `false` | Restart after unexpected `end` |
| `maxRestarts` | `5` | Cap on consecutive auto-restarts |
| `restartDelayMs` | `250` | Delay before auto-restart |
| `recognitionCtor` | — | Injectable constructor (for tests) |
| `env` | `globalThis` | Environment to look up the constructor in |

Returns `{ start, stop, abort, on, off, setLang, isListening, supported, lang }`.

Events: `result` (`{ transcript, interimTranscript, finalTranscript, isFinal,
alternatives }`), `error` (mapped error, see below), `start`, `end`,
`speechstart`, `speechend`, `nomatch`.

### `mapRecognitionError(code)`

Maps a raw browser error code (`not-allowed`, `no-speech`, `network`, …) to
`{ code, message, hint, retryable, fatal }` so you can show users something
helpful instead of `event.error`.

### `speak(text, options?)`

Options: `lang` (`'hi-IN'`), `voice`, `rate` (`0.95`), `pitch`, `volume`,
`interrupt` (`true` — cancel current speech first), plus injectable
`synth` / `utteranceCtor` / `env` for tests. Returns a Promise that resolves
when speech ends.

### `pickBestVoice(voices, lang?)` / `getVoicesAsync(synth?, timeoutMs?)`

`getVoices()` often returns `[]` on first call; `getVoicesAsync` waits for
`voiceschanged`. `pickBestVoice` scores voices by language match and known
good Hindi voice names, returning `null` when nothing matches the language.

### `cancelSpeech(synth?)`

Stops any current speech.

### Script helpers

`containsDevanagari(text)`, `detectScript(text)`
(`'devanagari' | 'roman' | 'mixed' | 'other' | 'empty'`),
`devanagariToRoman(text)` (approximate transliteration for display/search),
`cleanTranscript(text)`.

### Support checks

`isSpeechRecognitionSupported(env?)`, `isSpeechSynthesisSupported(env?)`,
`getRecognitionCtor(env?)`, and the `LANGS` constants.

## Browser support & limitations

| Browser | Recognition | Synthesis |
|---|---|---|
| Chrome / Edge (desktop & Android) | ✅ | ✅ |
| Safari (macOS / iOS) | ⚠️ Limited / prefixed, may need user gesture | ✅ |
| Firefox | ❌ (not shipped) | ✅ |

Honest limitations:

- Recognition quality, languages and offline behaviour depend entirely on
  the browser/OS. Most browsers send audio to a server for recognition.
- Available TTS voices depend on the device. If no Hindi voice is installed,
  `speak()` still sets `lang: 'hi-IN'` and the browser picks something —
  pronunciation may be poor. Devanagari input helps a lot.
- `devanagariToRoman` is an approximation for display/search, not a
  linguistic-grade transliterator (schwa deletion and conjuncts are
  best-effort).
- Always provide a typed-input fallback for unsupported browsers.

## Demo

Open `examples/index.html` through a local server (ES modules + microphone
need `localhost`/HTTPS):

```bash
npm run demo
# then open http://localhost:5173/examples/
```

## Development

```bash
npm test   # node --test, no dependencies to install
```

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Good first contributions: more transliteration test cases, voice-name
patterns for other Indian languages, and browser quirk reports.

## License

[MIT](LICENSE)
