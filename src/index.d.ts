export declare const LANGS: Readonly<{
  HINDI_INDIA: 'hi-IN';
  ENGLISH_INDIA: 'en-IN';
  HINDI: 'hi';
  ENGLISH: 'en';
}>;

export interface MappedRecognitionError {
  code: string;
  message: string;
  hint: string;
  retryable: boolean;
  fatal: boolean;
}

export declare function mapRecognitionError(code: string): MappedRecognitionError;
export declare function getRecognitionCtor(env?: object): (new () => unknown) | null;
export declare function isSpeechRecognitionSupported(env?: object): boolean;
export declare function isSpeechSynthesisSupported(env?: object): boolean;

export interface RecognitionAlternative {
  transcript: string;
  confidence: number | null;
  isFinal: boolean;
}

export interface RecognitionResult {
  transcript: string;
  interimTranscript: string;
  finalTranscript: string;
  isFinal: boolean;
  alternatives: RecognitionAlternative[];
}

export interface RecognizerOptions {
  lang?: string;
  interimResults?: boolean;
  continuous?: boolean;
  maxAlternatives?: number;
  autoRestart?: boolean;
  maxRestarts?: number;
  restartDelayMs?: number;
  recognitionCtor?: new () => unknown;
  env?: object;
}

export type RecognizerEvent =
  | 'result' | 'error' | 'start' | 'end'
  | 'speechstart' | 'speechend' | 'nomatch';

export interface Recognizer {
  start(): boolean;
  stop(): void;
  abort(): void;
  on(event: 'result', fn: (result: RecognitionResult) => void): () => void;
  on(event: 'error', fn: (error: MappedRecognitionError) => void): () => void;
  on(event: RecognizerEvent, fn: (payload?: unknown) => void): () => void;
  off(event: RecognizerEvent, fn: (...args: never[]) => void): void;
  setLang(lang: string): void;
  readonly isListening: boolean;
  readonly supported: boolean;
  readonly lang: string;
}

export declare function createRecognizer(options?: RecognizerOptions): Recognizer;

export interface VoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
  voiceURI?: string;
}

export declare function pickBestVoice<T extends VoiceLike>(voices: T[], lang?: string): T | null;
export declare function getVoicesAsync(synth?: object, timeoutMs?: number): Promise<VoiceLike[]>;

export interface SpeakOptions {
  lang?: string;
  voice?: VoiceLike;
  rate?: number;
  pitch?: number;
  volume?: number;
  interrupt?: boolean;
  synth?: object;
  utteranceCtor?: new (text: string) => unknown;
  env?: object;
}

export interface SpeakResult {
  text: string;
  lang: string;
  voiceName: string | null;
}

export declare function speak(text: string, options?: SpeakOptions): Promise<SpeakResult>;
export declare function cancelSpeech(synth?: object): void;

export declare function containsDevanagari(text: string): boolean;
export declare function detectScript(
  text: string,
): 'devanagari' | 'roman' | 'mixed' | 'other' | 'empty';
export declare function devanagariToRoman(text: string): string;
export declare function cleanTranscript(text: string): string;

declare const hinglishVoiceKit: {
  LANGS: typeof LANGS;
  mapRecognitionError: typeof mapRecognitionError;
  getRecognitionCtor: typeof getRecognitionCtor;
  isSpeechRecognitionSupported: typeof isSpeechRecognitionSupported;
  isSpeechSynthesisSupported: typeof isSpeechSynthesisSupported;
  createRecognizer: typeof createRecognizer;
  pickBestVoice: typeof pickBestVoice;
  getVoicesAsync: typeof getVoicesAsync;
  speak: typeof speak;
  cancelSpeech: typeof cancelSpeech;
  containsDevanagari: typeof containsDevanagari;
  detectScript: typeof detectScript;
  devanagariToRoman: typeof devanagariToRoman;
  cleanTranscript: typeof cleanTranscript;
};

export default hinglishVoiceKit;
