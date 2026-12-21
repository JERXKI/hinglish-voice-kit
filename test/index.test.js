import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  LANGS,
  mapRecognitionError,
  isSpeechRecognitionSupported,
  createRecognizer,
  pickBestVoice,
  getVoicesAsync,
  speak,
  cancelSpeech,
  containsDevanagari,
  detectScript,
  devanagariToRoman,
  cleanTranscript,
} from '../src/index.js';

/* ---------------- mocks ---------------- */

class FakeRecognition {
  static instances = [];
  constructor() {
    this.lang = '';
    this.started = 0;
    this.stopped = 0;
    FakeRecognition.instances.push(this);
  }
  start() { this.started += 1; if (this.onstart) this.onstart(); }
  stop() { this.stopped += 1; if (this.onend) this.onend(); }
  abort() { if (this.onend) this.onend(); }
  emitResult(transcript, isFinal = true) {
    const alt = [{ transcript, confidence: 0.9 }];
    alt.isFinal = isFinal;
    this.onresult({ resultIndex: 0, results: [alt] });
  }
  emitError(code) { this.onerror({ error: code }); }
  emitEnd() { this.onend(); }
}

class FakeUtterance {
  constructor(text) { this.text = text; }
}

function fakeSynth(voices = []) {
  return {
    voices,
    spoken: [],
    cancelled: 0,
    getVoices() { return this.voices; },
    speak(utterance) {
      this.spoken.push(utterance);
      if (utterance.onend) utterance.onend();
    },
    cancel() { this.cancelled += 1; },
  };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------------- errors & support ---------------- */

test('mapRecognitionError maps known codes with hints', () => {
  const denied = mapRecognitionError('not-allowed');
  assert.equal(denied.code, 'not-allowed');
  assert.equal(denied.fatal, true);
  assert.match(denied.hint, /microphone/i);

  const noSpeech = mapRecognitionError('no-speech');
  assert.equal(noSpeech.retryable, true);
  assert.equal(noSpeech.fatal, false);
});

test('mapRecognitionError handles unknown codes', () => {
  const mapped = mapRecognitionError('weird-code');
  assert.equal(mapped.code, 'weird-code');
  assert.ok(mapped.message.length > 0);
});

test('isSpeechRecognitionSupported checks standard and webkit constructors', () => {
  assert.equal(isSpeechRecognitionSupported({}), false);
  assert.equal(isSpeechRecognitionSupported({ SpeechRecognition: class {} }), true);
  assert.equal(isSpeechRecognitionSupported({ webkitSpeechRecognition: class {} }), true);
  assert.equal(isSpeechRecognitionSupported(null), false);
});

/* ---------------- recognizer ---------------- */

test('recognizer emits final and interim results', () => {
  FakeRecognition.instances = [];
  const recognizer = createRecognizer({ recognitionCtor: FakeRecognition });
  const results = [];
  recognizer.on('result', (r) => results.push(r));
  assert.equal(recognizer.supported, true);
  assert.equal(recognizer.lang, LANGS.HINDI_INDIA);
  assert.equal(recognizer.start(), true);
  assert.equal(recognizer.isListening, true);

  const rec = FakeRecognition.instances[0];
  assert.equal(rec.lang, 'hi-IN');
  assert.equal(rec.interimResults, true);

  rec.emitResult('namaste', false);
  rec.emitResult('namaste duniya', true);

  assert.equal(results[0].interimTranscript, 'namaste');
  assert.equal(results[0].isFinal, false);
  assert.equal(results[1].finalTranscript, 'namaste duniya');
  assert.equal(results[1].isFinal, true);
  assert.equal(results[1].alternatives[0].confidence, 0.9);
});

test('recognizer maps errors and stops wanting to listen on fatal errors', () => {
  FakeRecognition.instances = [];
  const recognizer = createRecognizer({ recognitionCtor: FakeRecognition, autoRestart: true });
  const errors = [];
  recognizer.on('error', (e) => errors.push(e));
  recognizer.start();
  const rec = FakeRecognition.instances[0];
  rec.emitError('not-allowed');
  rec.emitEnd();
  assert.equal(errors[0].fatal, true);
  assert.equal(rec.started, 1); // no auto-restart after a fatal error
});

test('recognizer auto-restarts after unexpected end, up to the cap', async () => {
  FakeRecognition.instances = [];
  const recognizer = createRecognizer({
    recognitionCtor: FakeRecognition,
    autoRestart: true,
    maxRestarts: 2,
    restartDelayMs: 1,
  });
  const errors = [];
  recognizer.on('error', (e) => errors.push(e));
  recognizer.start();
  const rec = FakeRecognition.instances[0];

  rec.emitEnd();
  await delay(10);
  assert.equal(rec.started, 2);

  rec.emitEnd();
  await delay(10);
  assert.equal(rec.started, 3);

  rec.emitEnd(); // budget exhausted
  await delay(10);
  assert.equal(rec.started, 3);
  assert.equal(errors.at(-1).code, 'max-restarts');
});

test('recognizer stop() prevents auto-restart', async () => {
  FakeRecognition.instances = [];
  const recognizer = createRecognizer({
    recognitionCtor: FakeRecognition,
    autoRestart: true,
    restartDelayMs: 1,
  });
  recognizer.start();
  recognizer.stop();
  await delay(10);
  assert.equal(FakeRecognition.instances[0].started, 1);
  assert.equal(recognizer.isListening, false);
});

test('unsupported recognizer reports an error instead of throwing', () => {
  const recognizer = createRecognizer({ env: {} });
  const errors = [];
  recognizer.on('error', (e) => errors.push(e));
  assert.equal(recognizer.supported, false);
  assert.equal(recognizer.start(), false);
  assert.equal(errors[0].code, 'unsupported');
});

test('setLang switches recognition language (hi-IN <-> en-IN)', () => {
  FakeRecognition.instances = [];
  const recognizer = createRecognizer({ recognitionCtor: FakeRecognition });
  recognizer.start();
  recognizer.setLang('en-IN');
  assert.equal(recognizer.lang, 'en-IN');
  assert.equal(FakeRecognition.instances[0].lang, 'en-IN');
});

/* ---------------- voices & speech ---------------- */

test('pickBestVoice prefers known-good Hindi voices', () => {
  const voices = [
    { name: 'Microsoft David', lang: 'en-US' },
    { name: 'Some Hindi Voice', lang: 'hi-IN' },
    { name: 'Google हिन्दी', lang: 'hi-IN' },
    { name: 'Lekha', lang: 'hi-IN', localService: true },
  ];
  assert.equal(pickBestVoice(voices, 'hi-IN').name, 'Google हिन्दी');
  assert.equal(pickBestVoice(voices, 'en-US').name, 'Microsoft David');
});

test('pickBestVoice returns null when no voice matches the language', () => {
  assert.equal(pickBestVoice([{ name: 'David', lang: 'en-US' }], 'hi-IN'), null);
  assert.equal(pickBestVoice([], 'hi-IN'), null);
  assert.equal(pickBestVoice(null, 'hi-IN'), null);
});

test('getVoicesAsync waits for voiceschanged', async () => {
  const listeners = {};
  const synth = {
    voices: [],
    getVoices() { return this.voices; },
    addEventListener(name, fn) { listeners[name] = fn; },
  };
  const promise = getVoicesAsync(synth, 1000);
  synth.voices = [{ name: 'Lekha', lang: 'hi-IN' }];
  listeners.voiceschanged();
  const voices = await promise;
  assert.equal(voices[0].name, 'Lekha');
});

test('speak uses best Hindi voice, sets lang/rate and resolves', async () => {
  const synth = fakeSynth([
    { name: 'David', lang: 'en-US' },
    { name: 'Google हिन्दी', lang: 'hi-IN' },
  ]);
  const result = await speak('नमस्ते दुनिया', { synth, utteranceCtor: FakeUtterance });
  assert.equal(result.voiceName, 'Google हिन्दी');
  assert.equal(synth.spoken[0].lang, 'hi-IN');
  assert.equal(synth.spoken[0].rate, 0.95);
  assert.equal(synth.cancelled, 1); // interrupt by default
});

test('speak with empty text is a no-op; unsupported synth rejects', async () => {
  const synth = fakeSynth();
  const result = await speak('   ', { synth, utteranceCtor: FakeUtterance });
  assert.equal(result.text, '');
  assert.equal(synth.spoken.length, 0);
  await assert.rejects(() => speak('hello', { synth: null, env: {} }), /not supported/);
});

test('cancelSpeech is safe without a synth', () => {
  assert.doesNotThrow(() => cancelSpeech(null));
  const synth = fakeSynth();
  cancelSpeech(synth);
  assert.equal(synth.cancelled, 1);
});

/* ---------------- script helpers ---------------- */

test('detectScript and containsDevanagari', () => {
  assert.equal(detectScript('नमस्ते'), 'devanagari');
  assert.equal(detectScript('namaste'), 'roman');
  assert.equal(detectScript('namaste दुनिया'), 'mixed');
  assert.equal(detectScript('123'), 'other');
  assert.equal(detectScript(''), 'empty');
  assert.equal(containsDevanagari('chai चाहिए'), true);
  assert.equal(containsDevanagari('chai chahiye'), false);
});

test('devanagariToRoman transliterates common Hindi words', () => {
  assert.equal(devanagariToRoman('नमस्ते'), 'namaste');
  assert.equal(devanagariToRoman('राम'), 'raam');
  assert.equal(devanagariToRoman('भारत'), 'bhaarat');
  assert.equal(devanagariToRoman('चाय'), 'chaay');
  assert.equal(devanagariToRoman('हिंदी'), 'hindee');
  assert.equal(devanagariToRoman('किताब'), 'kitaab');
  assert.equal(devanagariToRoman('hello दुनिया'), 'hello duniyaa');
  assert.equal(devanagariToRoman('१२३'), '123');
});

test('cleanTranscript collapses whitespace and punctuation spacing', () => {
  assert.equal(cleanTranscript('  namaste   duniya ! '), 'namaste duniya!');
  assert.equal(cleanTranscript(null), '');
});
