![Yapp](./banner.png)

# Yapp

Hold a key, speak, release. Yapp types what you said, right where the cursor is.

Yapp is private, local voice typing for Windows. Your voice is transcribed on this computer with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and pasted into whatever app has focus. Nothing is uploaded, and Yapp makes no network requests at runtime.

Yapp is an independent, clean-room project inspired by [Voxa](https://github.com/bennettc1213/voxa). It shares no code with it; see `docs/REFERENCE_REVIEW.md`.

## Features

- **Talk keys** - hold a chord (default `Left Ctrl + Left Alt`, up to 3 keys) and speak. Release to transcribe and paste. A quick tap toggles hands-free listening; tap again to finish. `Esc` cancels a recording.
- **On-device transcription** - whisper.cpp with a GGML model (`ggml-small.en.bin` by default), multi-threaded, language selectable (English, Hinglish, auto, Spanish, French, German, Italian, Portuguese, Dutch, Russian, Hindi, Japanese, Korean, Chinese). A warm whisper-server keeps the model in memory, so each dictation only pays for decoding.
- **Hinglish** - Hindi + English speech typed in Roman letters ("kal meeting hai"): pick Hinglish in Settings. It uses the multilingual model with a Roman-script prompt, plus a rule-based Devanagari-to-Latin fallback.
- **Clean-up** - removes fillers ("um", "uh", ...) and stuttered words, resolves self-corrections ("actually", "no wait", "I mean"), supports "scratch that" / "delete that", turns spoken punctuation into symbols, and fixes capitalization.
- **Spoken commands** - `new line`, `new paragraph`, `comma`, `period`, `question mark`, `exclamation mark`, `full stop`, `open/close parenthesis`, `open/close bracket`, `open/close brace`, `open/close quote`, `ellipsis`, `semicolon`, `colon`, `dash`, `press tab`, `press enter`.
- **Dictionary and snippets** - replace words or phrases after transcription; dictionary targets are also passed to whisper as a prompt so names come out right the first time. Snippets expand a spoken trigger into a longer block of text. Try them on the spot in the Words tab.
- **History** - the last 300 dictations, searchable and copyable, with today's words, average words per minute and estimated typing time saved. Raw and cleaned text are both kept.
- **Controls** - microphone picker, paste or copy-only, clean-up on/off (raw mode), system/light/dark theme, tray icon, single instance.
- **Private by design** - no accounts, no telemetry, no cloud APIs. The renderer is sandboxed with context isolation, a strict Content Security Policy, validated IPC senders, and no remote assets.

## Requirements

- Windows 10/11 (x64)
- [Node.js](https://nodejs.org) 18 or newer (tested on Node 24)
- .NET Framework 4 `csc.exe` (ships with Windows) to build the small native helper
- About 500 MB per model (English-only by default, multilingual optional)

## Quick start

```powershell
npm install
npm run setup          # downloads whisper.cpp and a model to %USERPROFILE%\whisper
npm run build:helper   # compiles helpers\YappHelper.cs to bin\yapp-helper.exe
npm start
```

If the engine and model are already on disk, `setup` skips the download. For Hinglish, Hindi or any non-English language, also fetch the multilingual model once:

```powershell
npm run setup -- -Model small
```

Options:

```powershell
npm run setup -- -Model base.en          # smaller, faster, less accurate model
npm run setup -- -EngineDir D:\whisper   # install somewhere else
npm run setup -- -Force                  # re-download
```

`setup` installs `whisper-cli.exe` (with its DLLs) into `<EngineDir>\bin` and `ggml-<Model>.bin` into `<EngineDir>`. `bin\` in the repository is ignored by git.

### Finding the engine at runtime

Yapp looks for the engine and helper in this order:

1. `YAPP_WHISPER_CLI`, `YAPP_WHISPER_MODEL`, `YAPP_HELPER` environment variables
2. `<app>\bin\whisper\whisper-cli.exe`, `<app>\bin\models\ggml-*.bin`, `<app>\bin\yapp-helper.exe`
3. `%USERPROFILE%\whisper\bin\whisper-cli.exe`, `%USERPROFILE%\whisper\ggml-{small,base}.en.bin`

## Using Yapp

| Action | How |
| --- | --- |
| Talk | Hold your talk keys, speak, release |
| Hands-free | Tap the talk keys once (or click the talk pad), then tap again to finish |
| Cancel | Press `Esc` while listening |
| Change the chord | Studio or Settings -> Change shortcut, then hold the keys you want (up to 3 valid keys, e.g. modifiers, letters, digits, F-keys); `Esc` cancels |
| Finish a sentence | Say "press enter" at the end to send Enter after pasting |
| Undo a phrase | Say "actually ..." / "no wait ..." / "I mean ..." or "scratch that" |

After each dictation the cleaned text is pasted with `Ctrl+V` (or copied to the clipboard if auto-paste is off). Pasting uses the clipboard, so the clipboard will hold the dictated text afterwards.

Recordings under 0.3 seconds or with no speech energy are discarded without calling the engine, so an accidental tap never produces a hallucinated word.

### Settings

| Setting | Default | Notes |
| --- | --- | --- |
| Talk keys | Left Ctrl + Left Alt | 1-3 keys; `Esc` cannot be used |
| Microphone | System default | Names come from WinMM and are capped at 31 characters by Windows |
| Language | English | English uses the `.en` model; Hinglish, Hindi and other languages need the multilingual model (`npm run setup -- -Model small`); `auto` detects it |
| Hands-free tap | On | Off means hold-to-talk only |
| Paste automatically | On | Off copies to the clipboard instead |
| Clean up dictation | On | Master switch; off keeps raw whisper output |
| Remove filler words | On | |
| Spoken punctuation | On | |
| Capitalize sentences | On | |

## Data

Everything is stored in one JSON file: `%APPDATA%\Yapp\yapp.json` (settings, dictionary, snippets, history; history is capped at 300 entries). Writes are atomic (temp file + rename), debounced, and flushed on quit. Temporary recordings live in `%TEMP%\yapp` and are deleted right after transcription; stale files older than a day are swept at startup.

Reset everything by quitting Yapp and deleting that file. The Settings tab has a button that opens the folder.

## Development

```powershell
npm test               # node --test: unit tests + IPC/cleanup/history/dictation/helper/whisper
npm run smoke          # boots Electron, waits for the renderer, exits 0 with SMOKE_OK
npm run build:helper   # rebuild bin\yapp-helper.exe after editing helpers\YappHelper.cs
npm run icons          # regenerate assets\icon.png and assets\tray.png
```

The whisper integration test is skipped unless pointed at real files:

```powershell
$env:YAPP_WHISPER_CLI = "$HOME\whisper\bin\whisper-cli.exe"
$env:YAPP_WHISPER_MODEL = "$HOME\whisper\ggml-small.en.bin"
$env:YAPP_TEST_WAV = "C:\path\to\16k-mono.wav"
node --test
```

### How it fits together

```
helpers/YappHelper.cs   C# 5 helper (csc.exe): low-level keyboard hook, WinMM waveIn
                        recorder with level events, SendInput paste/enter/tab, clipboard
src/main.js             Electron main: window, tray, settings store, capture pipeline
src/dictation.js        Talk-key state machine (idle -> starting -> recording/locked -> stopping)
src/helper.js           Line-protocol client for the helper (spawn, restart with backoff, events)
src/engine.js           Persistent whisper-server client (warm model, per-request language/prompt)
src/whisper.js          whisper-cli fallback runner, server JSON parser, noise filtering
src/hinglish.js         Dependency-free Devanagari -> Latin transliteration
src/cleanup.js          Pure, rule-based transcript cleanup
src/audio.js            WAV loudness stats used to skip silent recordings
src/history.js          History entries, search, stats
src/config.js           Settings schema, limits, sanitizers
src/keys.js             DOM key code -> Windows virtual key mapping
src/store.js            Atomic JSON store with debounced save and flush
src/ipc.js, preload.js  Narrow IPC surface, sender validation, contextBridge API
renderer/               index.html, styles.css, app.js (no framework, no remote assets)
```

The helper owns the global keyboard hook and the microphone, so recording starts in milliseconds even after long idle periods (the selected input device is opened ahead of time and the helper is warmed at startup). Main process, helper, and renderer talk only through small line-based or IPC protocols; all validation and cleanup logic is in plain Node modules covered by tests.

## Limitations

- Not packaged yet - run from source with `npm start`. `electron-builder` packaging is on the roadmap.
- CPU-only inference: once the engine is warm, a typical sentence takes a couple of seconds depending on the machine. The model loads once at startup; the first dictation after launch can be slower. `ggml-base.en.bin` is lighter; larger models can be used by pointing `YAPP_WHISPER_MODEL` at them.
- Windows only (the helper uses WinMM and Win32 hooks).
- Microphone names are truncated at 31 characters by WinMM.
- No auto-start with Windows yet; use a shortcut in your Startup folder.
- Pasting sends `Ctrl+V`, which most apps accept; some terminals expect `Ctrl+Shift+V`.

## Third-party components

Yapp downloads and runs Electron, whisper.cpp (with bundled OpenBLAS) and OpenAI Whisper GGML weights. Each keeps its own license; see `THIRD_PARTY_NOTICES.md`.

## License

MIT - see `LICENSE`.
