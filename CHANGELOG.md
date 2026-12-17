# Changelog

All notable changes to Yapp are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
