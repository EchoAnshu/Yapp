# Changelog

All notable changes to Yapp are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-18

### Added

- Hinglish language option: Hindi + English speech transcribed with the multilingual model and written in Roman letters, with a dependency-free Devanagari-to-Latin transliteration fallback and a Roman-script prompt to keep whisper in Latin script.
- Multilingual model support: `ggml-small.bin` (and base/medium/large variants) are discovered next to the English models; `npm run setup -- -Model small` installs the multilingual model. English keeps using the `.en` model for speed and accuracy.
- Persistent `whisper-server` engine: the model is loaded once at startup and kept warm, so dictations only pay for decoding. Automatic fallback to the one-shot CLI if the server is unavailable or crashes.
- Model-aware status: Settings shows the model in use and whether the engine is warm; a clear hint appears when a language needs the multilingual model.
- `YAPP_WHISPER_SERVER` environment variable and `serverPath`/`pickModel` engine resolution.

### Changed

- Faster dictation: warm-server decoding replaces a model load on every recording (roughly halves the wait on this machine).
- `npm run setup` downloads with `curl.exe` when available (streams reliably, no progress-bar slowdown), falling back to `Invoke-WebRequest`.
- Version bumped to 0.2.0.

### Fixed

- Whisper hallucinating on silent clips is already gated by loudness; Hinglish short clips additionally avoid the temperature-fallback loop via the Roman-script prompt.

## [0.1.0] - 2026-12-17

First public version.

### Added

- Hold-to-talk dictation with a rebindable chord (default `Left Ctrl + Left Alt`), single-tap hands-free mode, and `Esc` to cancel.
- Local transcription through whisper.cpp with `ggml-small.en.bin` by default, multi-threaded decoding, and selectable languages.
- Clean-up pipeline: filler removal, stutter collapsing, "actually / no wait / I mean" self-corrections, "scratch that / delete that", spoken punctuation, "press enter" / "press tab", and sentence capitalization.
- Dictionary replacements (also supplied to whisper as a prompt) and snippet expansions, with a live preview in the Words tab.
- History of the last 300 dictations with search, copy, delete, clear, and stats; raw and cleaned text stored per entry.
- Settings for talk keys, microphone, language, hands-free, auto-paste, clean-up switches, and theme.
- Native C# helper (`helpers/YappHelper.cs`, compiled with `csc.exe`): low-level keyboard hook, WinMM recorder with level meter events, SendInput paste, Enter, and Tab, clipboard set with retries.
- Electron shell with sandboxed renderer, context isolation, strict CSP, sender-validated IPC, tray icon, single-instance lock, and close-to-tray.
- Atomic JSON store at `%APPDATA%\Yapp\yapp.json` with debounced saves and flush on quit.
- Silence and minimum-duration gate so empty recordings never reach the speech model.
- Scripts: `setup.ps1` (whisper.cpp + model download), `build-helper.ps1`, `make-icons.ps1`.
- Tests: 77 Node tests covering clean-up, history, config, keys, audio, store, whisper, helper protocol, dictation state machine, and paths; `--smoke` mode for Electron.
