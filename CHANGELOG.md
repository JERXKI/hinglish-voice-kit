# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-21

### Added

- `createRecognizer` — hi-IN/en-IN speech recognition wrapper with interim
  results, capped auto-restart, and friendly mapped errors.
- `mapRecognitionError` — structured `{ code, message, hint, retryable, fatal }` errors.
- `speak`, `pickBestVoice`, `getVoicesAsync`, `cancelSpeech` — text-to-speech
  with best-Hindi-voice picking.
- Script helpers: `containsDevanagari`, `detectScript`, `devanagariToRoman`,
  `cleanTranscript`.
- TypeScript types, browser demo in `examples/`, unit tests, GitHub Actions CI.
