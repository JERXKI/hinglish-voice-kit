/**
 * hinglish-voice-kit
 * Zero-dependency Hindi / Hinglish voice helpers for web apps.
 *
 * Wraps the Web Speech API (SpeechRecognition + speechSynthesis) with:
 *  - hi-IN / en-IN recognition, interim results and safe auto-restart
 *  - friendly, mapped recognition errors
 *  - a "best Hindi voice" picker for text-to-speech
 *  - Devanagari / Roman script helpers
 *
 * Everything is injectable (recognitionCtor / synth / utteranceCtor) so the
 * library can be unit-tested in Node without a browser.
 */

export const LANGS = Object.freeze({
  HINDI_INDIA: 'hi-IN',
  ENGLISH_INDIA: 'en-IN',
  HINDI: 'hi',
  ENGLISH: 'en',
});

const ERROR_INFO = {
  'not-allowed': {
    message: 'Microphone permission was denied.',
    hint: 'Allow microphone access in the browser site settings, then try again. Recognition also requires a secure context (HTTPS or localhost).',
    retryable: false,
  },
  'service-not-allowed': {
    message: 'Speech recognition service is not allowed here.',
    hint: 'The browser blocked the recognition service. Check site permissions and that the page is served over HTTPS.',
    retryable: false,
  },
  'no-speech': {
    message: 'No speech was detected.',
    hint: 'Speak closer to the microphone and try again.',
    retryable: true,
  },
  'audio-capture': {
    message: 'No microphone could be captured.',
    hint: 'Check that a microphone is connected and not in use by another app.',
    retryable: true,
  },
  network: {
    message: 'Network error during speech recognition.',
    hint: 'Most browsers send audio to a server for recognition. Check your connection and retry.',
    retryable: true,
  },
  aborted: {
    message: 'Speech recognition was aborted.',
    hint: 'Recognition was stopped before it finished.',
    retryable: true,
  },
  'language-not-supported': {
    message: 'The requested language is not supported by this browser.',
    hint: 'Try hi-IN or en-IN, or fall back to the browser default language.',
    retryable: false,
  },
  'bad-grammar': {
    message: 'The speech grammar was invalid.',
    hint: 'Remove custom grammars or fix their syntax.',
    retryable: false,
  },
};

/**
 * Map a raw SpeechRecognition error code to a friendly, structured error.
 * @param {string} code Raw `event.error` value from the browser.
 * @returns {{code: string, message: string, hint: string, retryable: boolean, fatal: boolean}}
 */
export function mapRecognitionError(code) {
  const info = ERROR_INFO[code] || {
    message: `Speech recognition error: ${code || 'unknown'}.`,
    hint: 'Try again. If it keeps happening, check microphone permission and network.',
    retryable: true,
  };
  return { code: code || 'unknown', ...info, fatal: !info.retryable };
}

/**
 * Find the SpeechRecognition constructor in an environment.
 * @param {object} [env] Defaults to globalThis.
 * @returns {Function|null}
 */
export function getRecognitionCtor(env = globalThis) {
  if (!env) return null;
  return env.SpeechRecognition || env.webkitSpeechRecognition || null;
}

/** @param {object} [env] @returns {boolean} */
export function isSpeechRecognitionSupported(env = globalThis) {
  return getRecognitionCtor(env) !== null;
}

/** @param {object} [env] @returns {boolean} */
export function isSpeechSynthesisSupported(env = globalThis) {
  return Boolean(env && env.speechSynthesis && typeof env.speechSynthesis.speak === 'function');
}

function defaultEnv() {
  return typeof globalThis !== 'undefined' ? globalThis : {};
}

/**
 * Create a speech recognizer for Hindi / Hinglish (or any BCP-47 language).
 *
 * @param {object} [options]
 * @param {string} [options.lang='hi-IN'] BCP-47 language tag.
 * @param {boolean} [options.interimResults=true] Emit partial transcripts.
 * @param {boolean} [options.continuous=false] Keep listening after a result.
 * @param {number} [options.maxAlternatives=1]
 * @param {boolean} [options.autoRestart=false] Restart after unexpected `end`
 *   (browsers, especially Chrome/Android, stop recognition on silence).
 * @param {number} [options.maxRestarts=5] Cap on consecutive auto-restarts.
 * @param {number} [options.restartDelayMs=250]
 * @param {Function} [options.recognitionCtor] Injectable constructor (tests).
 * @param {object} [options.env] Environment to look up the constructor in.
 * @returns {{
 *   start: () => boolean, stop: () => void, abort: () => void,
 *   on: (event: string, fn: Function) => Function,
 *   off: (event: string, fn: Function) => void,
 *   setLang: (lang: string) => void,
 *   readonly isListening: boolean, readonly supported: boolean,
 *   readonly lang: string,
 * }}
 *
 * Events: 'result' ({transcript, interimTranscript, finalTranscript, isFinal,
 * alternatives}), 'error' (mapped error), 'start', 'end', 'speechstart',
 * 'speechend', 'nomatch'.
 */
export function createRecognizer(options = {}) {
  const {
    lang = LANGS.HINDI_INDIA,
    interimResults = true,
    continuous = false,
    maxAlternatives = 1,
    autoRestart = false,
    maxRestarts = 5,
    restartDelayMs = 250,
    recognitionCtor,
    env = defaultEnv(),
  } = options;

  const Ctor = recognitionCtor || getRecognitionCtor(env);
  const listeners = new Map();
  let recognition = null;
  let listening = false;
  let wantListening = false;
  let restarts = 0;
  let restartTimer = null;
  let currentLang = lang;

  function emit(event, payload) {
    const fns = listeners.get(event);
    if (!fns) return;
    for (const fn of [...fns]) {
      try { fn(payload); } catch { /* a listener bug must not kill recognition */ }
    }
  }

  function build() {
    const rec = new Ctor();
    rec.lang = currentLang;
    rec.interimResults = interimResults;
    rec.continuous = continuous;
    rec.maxAlternatives = maxAlternatives;

    rec.onstart = () => { listening = true; emit('start'); };
    rec.onspeechstart = () => emit('speechstart');
    rec.onspeechend = () => emit('speechend');
    rec.onnomatch = (event) => emit('nomatch', event);

    rec.onresult = (event) => {
      restarts = 0; // progress was made; reset the auto-restart budget
      let interimTranscript = '';
      let finalTranscript = '';
      const alternatives = [];
      const results = event.results || [];
      for (let i = event.resultIndex || 0; i < results.length; i += 1) {
        const result = results[i];
        const best = result[0] || { transcript: '' };
        if (result.isFinal) finalTranscript += best.transcript;
        else interimTranscript += best.transcript;
        for (let j = 0; j < result.length; j += 1) {
          alternatives.push({
            transcript: result[j].transcript,
            confidence: result[j].confidence ?? null,
            isFinal: Boolean(result.isFinal),
          });
        }
      }
      emit('result', {
        transcript: (finalTranscript + interimTranscript).trim(),
        interimTranscript: interimTranscript.trim(),
        finalTranscript: finalTranscript.trim(),
        isFinal: finalTranscript.length > 0 && interimTranscript.length === 0,
        alternatives,
      });
    };

    rec.onerror = (event) => {
      const mapped = mapRecognitionError(event && event.error);
      if (mapped.fatal) wantListening = false;
      emit('error', mapped);
    };

    rec.onend = () => {
      listening = false;
      emit('end');
      if (wantListening && autoRestart && restarts < maxRestarts) {
        restarts += 1;
        restartTimer = setTimeout(() => {
          restartTimer = null;
          if (wantListening) startInternal();
        }, restartDelayMs);
        if (restartTimer && typeof restartTimer.unref === 'function') restartTimer.unref();
      } else if (wantListening && autoRestart) {
        wantListening = false;
        emit('error', {
          code: 'max-restarts',
          message: 'Speech recognition kept stopping and auto-restart limit was reached.',
          hint: 'Start recognition again manually.',
          retryable: true,
          fatal: false,
        });
      }
    };
    return rec;
  }

  function startInternal() {
    if (!Ctor) {
      emit('error', {
        code: 'unsupported',
        message: 'Speech recognition is not supported in this browser.',
        hint: 'Use Chrome/Edge, or provide a typed-input fallback (Safari support is limited).',
        retryable: false,
        fatal: true,
      });
      return false;
    }
    if (listening) return true;
    if (!recognition) recognition = build();
    recognition.lang = currentLang;
    try {
      recognition.start();
      listening = true;
      return true;
    } catch (err) {
      // InvalidStateError: start() called while already started.
      if (err && err.name === 'InvalidStateError') { listening = true; return true; }
      emit('error', {
        code: 'start-failed',
        message: `Could not start speech recognition: ${err && err.message ? err.message : err}`,
        hint: 'Check microphone permission and secure context (HTTPS/localhost).',
        retryable: true,
        fatal: false,
      });
      return false;
    }
  }

  return {
    start() {
      wantListening = true;
      restarts = 0;
      return startInternal();
    },
    stop() {
      wantListening = false;
      if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
      if (recognition && listening) {
        try { recognition.stop(); } catch { /* already stopped */ }
      }
      listening = false;
    },
    abort() {
      wantListening = false;
      if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
      if (recognition) {
        try { recognition.abort(); } catch { /* already stopped */ }
      }
      listening = false;
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => this.off(event, fn);
    },
    off(event, fn) {
      const fns = listeners.get(event);
      if (fns) fns.delete(fn);
    },
    setLang(nextLang) {
      currentLang = nextLang;
      if (recognition) recognition.lang = nextLang;
    },
    get isListening() { return listening; },
    get supported() { return Ctor !== null; },
    get lang() { return currentLang; },
  };
}

/* ------------------------------------------------------------------ */
/* Text-to-speech                                                      */
/* ------------------------------------------------------------------ */

// Voice names that are known to pronounce Hindi well, best first.
const PREFERRED_HINDI_VOICE_PATTERNS = [
  /google\s*(हिन्दी|hindi)/i,
  /microsoft\s*(swara|madhur|kalpana|hemant)/i,
  /lekha/i, // Apple Hindi voice (iOS/macOS)
  /hindi/i,
  /हिन्दी|हिंदी/,
];

function voiceScore(voice, lang) {
  if (!voice) return -Infinity;
  const voiceLang = (voice.lang || '').toLowerCase().replace('_', '-');
  const wanted = (lang || LANGS.HINDI_INDIA).toLowerCase();
  const wantedBase = wanted.split('-')[0];
  let score = 0;
  if (voiceLang === wanted) score += 100;
  else if (voiceLang.startsWith(`${wantedBase}-`)) score += 60;
  else if (voiceLang === wantedBase) score += 50;
  else if (wantedBase === 'hi' && voiceLang.startsWith('hi')) score += 50;
  else return -Infinity; // wrong language entirely

  if (wantedBase === 'hi') {
    PREFERRED_HINDI_VOICE_PATTERNS.forEach((pattern, index) => {
      if (pattern.test(voice.name || '')) score += (PREFERRED_HINDI_VOICE_PATTERNS.length - index) * 10;
    });
  }
  if (voice.localService) score += 5; // works offline, usually lower latency
  if (voice.default) score += 2;
  return score;
}

/**
 * Pick the best voice for a language (defaults to Hindi, hi-IN).
 * Returns null when no voice matches the language at all — in that case,
 * speak() still sets utterance.lang and lets the browser choose.
 * @param {Array<object>} voices From speechSynthesis.getVoices().
 * @param {string} [lang='hi-IN']
 * @returns {object|null}
 */
export function pickBestVoice(voices, lang = LANGS.HINDI_INDIA) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const voice of voices) {
    const score = voiceScore(voice, lang);
    if (score > bestScore) { bestScore = score; best = voice; }
  }
  return bestScore === -Infinity ? null : best;
}

/**
 * getVoices() often returns [] on first call; wait for `voiceschanged`.
 * @param {object} [synth] speechSynthesis-like object.
 * @param {number} [timeoutMs=1000]
 * @returns {Promise<Array<object>>}
 */
export function getVoicesAsync(synth, timeoutMs = 1000) {
  const target = synth || defaultEnv().speechSynthesis;
  if (!target || typeof target.getVoices !== 'function') return Promise.resolve([]);
  const immediate = target.getVoices() || [];
  if (immediate.length > 0) return Promise.resolve(immediate);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve(target.getVoices() || []);
    };
    if (typeof target.addEventListener === 'function') {
      target.addEventListener('voiceschanged', finish, { once: true });
    } else if ('onvoiceschanged' in target) {
      const previous = target.onvoiceschanged;
      target.onvoiceschanged = (event) => {
        if (typeof previous === 'function') previous(event);
        finish();
      };
    }
    setTimeout(finish, timeoutMs);
  });
}

/**
 * Speak text, preferring the best Hindi voice. Devanagari text is pronounced
 * far more reliably than Roman Hinglish by Hindi voices — pass Devanagari
 * for speech even if your UI shows Roman script.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {string} [options.lang='hi-IN']
 * @param {object} [options.voice] Explicit voice; skips auto-picking.
 * @param {number} [options.rate=0.95] 0.1–10 (browser-clamped).
 * @param {number} [options.pitch=1]
 * @param {number} [options.volume=1]
 * @param {boolean} [options.interrupt=true] Cancel current speech first.
 * @param {object} [options.synth] Injectable speechSynthesis (tests).
 * @param {Function} [options.utteranceCtor] Injectable utterance ctor (tests).
 * @param {object} [options.env]
 * @returns {Promise<{text: string, lang: string, voiceName: string|null}>}
 *   Resolves on utterance end, rejects on utterance error / unsupported.
 */
export async function speak(text, options = {}) {
  const {
    lang = LANGS.HINDI_INDIA,
    voice,
    rate = 0.95,
    pitch = 1,
    volume = 1,
    interrupt = true,
    synth,
    utteranceCtor,
    env = defaultEnv(),
  } = options;

  const target = synth || env.speechSynthesis;
  const Utterance = utteranceCtor || env.SpeechSynthesisUtterance;
  if (!target || typeof target.speak !== 'function' || !Utterance) {
    throw new Error('Speech synthesis is not supported in this browser.');
  }
  const clean = String(text ?? '').trim();
  if (!clean) return { text: clean, lang, voiceName: null };

  const chosenVoice = voice || pickBestVoice(await getVoicesAsync(target), lang);
  const utterance = new Utterance(clean);
  utterance.lang = lang;
  if (chosenVoice) utterance.voice = chosenVoice;
  utterance.rate = rate;
  utterance.pitch = pitch;
  utterance.volume = volume;

  if (interrupt && typeof target.cancel === 'function') target.cancel();

  return new Promise((resolve, reject) => {
    utterance.onend = () => resolve({
      text: clean,
      lang,
      voiceName: chosenVoice ? chosenVoice.name : null,
    });
    utterance.onerror = (event) => {
      // 'interrupted'/'canceled' happen when a new utterance replaces this one.
      if (event && (event.error === 'interrupted' || event.error === 'canceled')) {
        resolve({ text: clean, lang, voiceName: chosenVoice ? chosenVoice.name : null });
        return;
      }
      reject(new Error(`Speech synthesis error: ${event && event.error ? event.error : 'unknown'}`));
    };
    target.speak(utterance);
  });
}

/** Cancel any current speech. @param {object} [synth] */
export function cancelSpeech(synth) {
  const target = synth || defaultEnv().speechSynthesis;
  if (target && typeof target.cancel === 'function') target.cancel();
}

/* ------------------------------------------------------------------ */
/* Script helpers                                                      */
/* ------------------------------------------------------------------ */

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LATIN_RE = /[A-Za-z]/;

/** @param {string} text @returns {boolean} */
export function containsDevanagari(text) {
  return DEVANAGARI_RE.test(String(text ?? ''));
}

/**
 * Detect the dominant script of a string.
 * @param {string} text
 * @returns {'devanagari'|'roman'|'mixed'|'other'|'empty'}
 */
export function detectScript(text) {
  const value = String(text ?? '');
  const hasDevanagari = DEVANAGARI_RE.test(value);
  const hasLatin = LATIN_RE.test(value);
  if (hasDevanagari && hasLatin) return 'mixed';
  if (hasDevanagari) return 'devanagari';
  if (hasLatin) return 'roman';
  return value.trim() ? 'other' : 'empty';
}

// Approximate Devanagari -> Roman transliteration (for display/search,
// not a linguistic-grade transliterator). Handles independent vowels,
// consonants, matras, halant, anusvara and common conjunct behaviour
// via the inherent-vowel rule.
const INDEPENDENT_VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ऑ': 'o', 'ऍ': 'e', 'ॲ': 'a',
};
const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
};
const MATRAS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
};
const HALANT = '्';
const NUKTA = '़';

/**
 * Transliterate Devanagari text to Roman (Hinglish-style) script.
 * Non-Devanagari characters pass through unchanged.
 * @example devanagariToRoman('नमस्ते') // 'namaste'
 * @param {string} text
 * @returns {string}
 */
export function devanagariToRoman(text) {
  const chars = [...String(text ?? '')];
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    // Consonant possibly followed by nukta (e.g. ड + ़ = ड़).
    const withNukta = chars[i + 1] === NUKTA ? ch + NUKTA : null;
    const consonant = (withNukta && CONSONANTS[withNukta]) || CONSONANTS[ch];
    if (consonant) {
      if (withNukta && CONSONANTS[withNukta]) i += 1;
      const next = chars[i + 1];
      if (next === HALANT) {
        out += consonant;
        i += 1; // consume halant; next consonant adds its own vowel
      } else if (MATRAS[next]) {
        out += consonant + MATRAS[next];
        i += 1;
      } else {
        // Inherent vowel. Drop it at the end of a word (Hindi schwa
        // deletion approximation): राम -> "raam", not "raama".
        const after = chars[i + 1];
        const wordEnd = after === undefined || /[\s.,!?;:'"()\-]/.test(after);
        out += wordEnd ? consonant : `${consonant}a`;
      }
      continue;
    }
    if (INDEPENDENT_VOWELS[ch]) { out += INDEPENDENT_VOWELS[ch]; continue; }
    if (ch === 'ं' || ch === 'ँ') { out += 'n'; continue; }
    if (ch === 'ः') { out += 'h'; continue; }
    if (ch === '।') { out += '.'; continue; }
    if (/[०-९]/.test(ch)) { out += String(ch.charCodeAt(0) - 0x0966); continue; }
    if (ch === HALANT || ch === NUKTA || MATRAS[ch]) continue; // stray marks
    out += ch;
  }
  return out;
}

/**
 * Clean a raw transcript for display/matching: collapse whitespace and
 * trim surrounding punctuation spaces.
 * @param {string} text
 * @returns {string}
 */
export function cleanTranscript(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

export default {
  LANGS,
  mapRecognitionError,
  getRecognitionCtor,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  createRecognizer,
  pickBestVoice,
  getVoicesAsync,
  speak,
  cancelSpeech,
  containsDevanagari,
  detectScript,
  devanagariToRoman,
  cleanTranscript,
};
