![Yapp](./banner.png)

# Yapp

Hold a key, speak, release. Yapp types what you said, right where the cursor is.

Yapp is local-first voice typing for Windows. Your voice is transcribed on this computer with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and pasted into whatever app has focus. Nothing is uploaded by default, and Yapp makes no network requests at runtime unless you switch on the optional Groq cloud engine.

Yapp is an independent, clean-room project inspired by [Voxa](https://github.com/bennettc1213/voxa). It shares no code with it; see `docs/REFERENCE_REVIEW.md`.

## Features

- **Talk keys** - hold a chord (default `Left Ctrl + Left Alt`, up to 3 keys) and speak. Release to transcribe and paste. A quick tap toggles hands-free listening; tap again to finish. `Esc` cancels a recording.
- **Quick dictation popup** - click the talk pad instead of using the chord. Yapp steps aside and a compact always-on-top bar (which never takes focus) shows listening state, live levels, a timer and Stop/Cancel. Stop to clean and paste into the app you were in; Cancel or `Esc` discards it. Yapp waits in the tray afterwards.
- **On-device transcription** - whisper.cpp with a GGML model (`ggml-small.en.bin` by default), multi-threaded, language selectable (English, Hinglish, auto, Spanish, French, German, Italian, Portuguese, Dutch, Russian, Hindi, Japanese, Korean, Chinese). A warm whisper-server keeps the model in memory, so each dictation only pays for decoding.
- **Hinglish** - Hindi + English speech typed in Roman letters ("kal meeting hai"): pick Hinglish on the Studio screen or in Settings. For the best accuracy use the Groq cloud engine (`whisper-large-v3`); the local engine uses the multilingual model with a Roman-script prompt, plus a rule-based Devanagari-to-Latin fallback (typed-Hinglish spellings like `karna`, `nahi`, `theek`, `meeting`), and is noticeably less accurate on Hindi.
- **Groq cloud engine (optional)** - switch Settings -> Transcription engine to Groq cloud to transcribe with `whisper-large-v3` (or `whisper-large-v3-turbo`) instead of the local model. Much better Hindi, Hinglish and non-English accuracy, and faster on slow CPUs. Off by default; the API key is encrypted with the operating system's secure storage (Electron `safeStorage`) and is never written to the renderer, logs or command lines. Recordings are uploaded only while this engine is selected.
- **Clean-up** - removes fillers ("um", "uh", ...) and stuttered words, resolves self-corrections ("actually", "no wait", "I mean"), supports "scratch that" / "delete that", turns spoken punctuation into symbols, and fixes capitalization.
- **Spoken commands** - `new line`, `new paragraph`, `comma`, `period`, `question mark`, `exclamation mark`, `full stop`, `open/close parenthesis`, `open/close bracket`, `open/close brace`, `open/close quote`, `ellipsis`, `semicolon`, `colon`, `dash`, `press tab`, `press enter`.
- **Dictionary and snippets** - replace words or phrases after transcription; dictionary targets are also passed to whisper as a prompt so names come out right the first time. Snippets expand a spoken trigger into a longer block of text. Try them on the spot in the Words tab.
- **History** - the last 300 dictations, searchable and copyable, with today's words, average words per minute and estimated typing time saved. Raw and cleaned text are both kept.
- **Controls** - transcription engine (local or Groq cloud), microphone picker, paste or copy-only, clean-up on/off (raw mode), system/light/dark theme, tray icon, single instance.
- **Private by default** - no accounts, no telemetry; audio leaves the computer only if you explicitly turn on Groq cloud, and the key can be removed at any time. The renderer is sandboxed with context isolation, a strict Content Security Policy, validated IPC senders, and no remote assets.

## Requirements

- Windows 10/11 (x64)
- [Node.js](https://nodejs.org) 18 or newer (tested on Node 24)
- .NET Framework 4 `csc.exe` (ships with Windows) to build the small native helper
- About 500 MB per model for the local engine (English-only by default, multilingual optional); no model is needed if you only use Groq cloud
- A free [Groq API key](https://console.groq.com/keys) for the optional Groq cloud engine

## Quick start

```powershell
npm install
npm run setup          # downloads whisper.cpp and a model to %USERPROFILE%\whisper (skip if you only want Groq cloud)
npm run build:helper   # compiles helpers\YappHelper.cs to bin\yapp-helper.exe
npm start
```

If the engine and model are already on disk, `setup` skips the download. For the local engine with Hinglish, Hindi or any non-English language, also fetch the multilingual model once:

```powershell
npm run setup -- -Model small
```

To use Groq cloud instead, open Settings -> Transcription engine, pick Groq cloud, paste a free key from [console.groq.com/keys](https://console.groq.com/keys), and press Save key. No download is needed; Hinglish, Hindi and every other language work as soon as the key is saved.

Options:

```powershell
npm run setup -- -Model base.en          # smaller, faster, less accurate model
npm run setup -- -EngineDir D:\whisper   # install somewhere else
npm run setup -- -Force                  # re-download
```

`setup` installs `whisper-cli.exe` (with its DLLs) into `<EngineDir>\bin` and `ggml-<Model>.bin` into `<EngineDir>`. `bin\` in the repository is ignored by git.

### Finding the engine at runtime

Yapp looks for the engine and helper in this order:

1. `YAPP_WHISPER_CLI`, `YAPP_WHISPER_SERVER`, `YAPP_WHISPER_MODEL`, `YAPP_HELPER` environment variables
2. `<app>\bin\whisper\whisper-cli.exe`, `<app>\bin\whisper\whisper-server.exe`, `<app>\bin\models\ggml-*.bin`, `<app>\bin\yapp-helper.exe`
3. `%USERPROFILE%\whisper\bin\whisper-cli.exe`, `%USERPROFILE%\whisper\bin\whisper-server.exe`, `%USERPROFILE%\whisper\ggml-{small,base}.en.bin`, `%USERPROFILE%\whisper\ggml-{small,base}.bin`

## Using Yapp

| Action | How |
| --- | --- |
| Talk | Hold your talk keys, speak, release |
| Hands-free | Tap the talk keys once, then tap again to finish; clicking the talk pad starts quick dictation with the floating popup |
| Quick popup | Click the talk pad. Yapp steps aside so your previous app keeps focus; click Stop in the popup (or tap the talk keys) to clean and paste, or Cancel/`Esc` to discard. Click the tray icon to reopen Yapp |
| Cancel | Press `Esc` while listening, or click Cancel in the popup |
| Change the chord | Studio or Settings -> Change shortcut, then hold the keys you want (up to 3 valid keys, e.g. modifiers, letters, digits, F-keys); `Esc` cancels |
| Finish a sentence | Say "press enter" at the end to send Enter after pasting |
| Undo a phrase | Say "actually ..." / "no wait ..." / "I mean ..." or "scratch that" |

Spoken language has its own quick selector on the Studio screen (also in Settings), so you can flip between English and Hinglish without opening Settings.

After each dictation the cleaned text is pasted with `Ctrl+V` (or copied to the clipboard if auto-paste is off). Pasting uses the clipboard, so the clipboard will hold the dictated text afterwards. In quick mode, Stop transcribes and cleans the recording, pastes into the app that has focus, reports Pasted or Copied in the bar, and hides the bar; Yapp stays in the tray until you reopen it. If Yapp itself regained focus before pasting, it steps aside again first.

Recordings under 0.3 seconds or with no speech energy are discarded without calling the engine, so an accidental tap never produces a hallucinated word.

### Settings

| Setting | Default | Notes |
| --- | --- | --- |
| Talk keys | Left Ctrl + Left Alt | 1-3 keys; `Esc` cannot be used |
| Microphone | System default | Names come from WinMM and are capped at 31 characters by Windows |
| Language | English | English uses the `.en` model locally; Hinglish, Hindi and other languages need the multilingual model locally (`npm run setup -- -Model small`), or Groq cloud; `auto` detects the language and converts Devanagari results to Roman letters (pick Hindi to keep Devanagari) |
| Transcription engine | On this computer | `On this computer` = whisper.cpp locally; `Groq cloud` = upload to Groq `whisper-large-v3` (or `whisper-large-v3-turbo`) with your API key |
| Groq API key | empty | Stored encrypted in `yapp.json` via OS secure storage; never shown again after saving; Remove deletes it |
| Hands-free tap | On | Off means hold-to-talk only |
| Paste automatically | On | Off copies to the clipboard instead |
| Start with Windows | Off | Opens Yapp in the tray when you sign in; also available in the tray menu. Off until you turn it on |
| Clean up dictation | On | Master switch; off keeps raw whisper output |
| Remove filler words | On | |
| Spoken punctuation | On | |
| Capitalize sentences | On | |

### Groq cloud engine

The local engine is private and works offline, but the `small` model is mediocre at Hindi and code-mixed Hinglish (it slips into Devanagari, mishears common words and produces stiff transliterations). Groq runs OpenAI's `whisper-large-v3` on fast hardware, which handles Hindi, English and Hinglish mixed together far better and returns Roman-script text when asked.

1. Create a free API key at [console.groq.com/keys](https://console.groq.com/keys).
2. In Yapp open Settings -> Transcription engine and choose **Groq cloud**.
3. Paste the key and press **Save key**. The status bar and System card switch to `Ready · Groq cloud · whisper-large-v3 · key saved`, and the local whisper-server is stopped to free memory.
4. Pick your language (Hinglish, Hindi, English, ...) and dictate as usual.

Notes:

- `whisper-large-v3` is the most accurate, especially for Hinglish; `whisper-large-v3-turbo` is faster and cheaper with slightly lower accuracy.
- Recordings are uploaded to Groq only while this engine is selected. Switching back to **On this computer** stops all network use.
- The key is encrypted with Windows DPAPI through Electron `safeStorage`, is never sent to the renderer window, never logged, and never put on a command line. Removing the key deletes it from `yapp.json`.
- Groq's free tier has rate limits; a 429 shows "Groq rate limit reached. Wait a moment and try again." A rejected key shows "Groq rejected the API key. Check it in Settings."
- Local dictionary words are still sent as the transcription prompt; clean-up, snippets and history work the same with both engines.

## Data

Everything is stored in one JSON file: `%APPDATA%\Yapp\yapp.json` (settings, dictionary, snippets, history; history is capped at 300 entries). If you save a Groq API key, the file also holds `cloudKey`: the key encrypted by Windows DPAPI (base64), never plain text. Writes are atomic (temp file + rename), debounced, and flushed on quit. Temporary recordings live in `%TEMP%\yapp` and are deleted right after transcription; stale files older than a day are swept at startup.

Reset everything by quitting Yapp and deleting that file. The Settings tab has a button that opens the folder.

## Development

```powershell
npm test               # node --test: unit tests + IPC/cleanup/history/dictation/helper/whisper
npm run smoke          # boots Electron, waits for the renderer, exits 0 with SMOKE_OK
npm run build:helper   # rebuild bin\yapp-helper.exe after editing helpers\YappHelper.cs
npm run icons          # regenerate assets\icon.png and assets\tray.png
npm run dist           # electron-builder: NSIS installer + portable exe in dist\
```

### Packaging

`npm run dist` produces `dist\Yapp-Setup-<version>.exe` (per-user NSIS installer, install folder selectable, Start menu and desktop shortcuts) and `dist\Yapp-<version>-portable.exe` (single-file portable). Both bundle `yapp-helper.exe`, `whisper-cli.exe`/`whisper-server.exe` with their DLLs, and the `ggml-small.en.bin` and `ggml-small.bin` models, so the installed app needs no `npm run setup` and no internet for on-device dictation (about 2 GB installed). Before building, `bin\` must be populated (it is gitignored): `npm run build:helper`, whisper binaries in `bin\whisper`, and the two models in `bin\models`. The default build is unsigned, so SmartScreen warns on first run. Signing is wired up but needs your own certificate: `npm run dist:signed` signs with a PFX (`CSC_LINK`/`CSC_KEY_PASSWORD`) or an installed certificate-store EV/HSM certificate, `npm run dist:azure` signs with Azure Trusted Signing, and `npm run verify:sign` checks the output; see `docs/SIGNING.md`.

The whisper and Groq integration tests are skipped unless pointed at real files/keys:

```powershell
$env:YAPP_WHISPER_CLI = "$HOME\whisper\bin\whisper-cli.exe"
$env:YAPP_WHISPER_SERVER = "$HOME\whisper\bin\whisper-server.exe"
$env:YAPP_WHISPER_MODEL = "$HOME\whisper\ggml-small.en.bin"
$env:YAPP_TEST_WAV = "C:\path\to\16k-mono.wav"
$env:YAPP_TEST_GROQ_KEY = "gsk_..."   # optional live Groq test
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
src/cloud.js            Optional Groq transcription client (key checks, language/error mapping, upload)
src/whisper.js          whisper-cli fallback runner, server JSON parser, noise filtering
src/hinglish.js         Dependency-free Devanagari -> Latin transliteration
src/cleanup.js          Pure, rule-based transcript cleanup
src/audio.js            WAV loudness stats used to skip silent recordings
src/history.js          History entries, search, stats
src/config.js           Settings schema, limits, sanitizers
src/keys.js             DOM key code -> Windows virtual key mapping
src/store.js            Atomic JSON store with debounced save and flush
src/ipc.js, preload.js  Narrow IPC surface, sender validation, contextBridge API
src/quick.js            Quick popup state/wording helpers (pure)
src/overlay-preload.js  Overlay-only bridge: stop, cancel, state, level
renderer/               index.html, styles.css, app.js, overlay.html/css/js (no framework, no remote assets)
```

The helper owns the global keyboard hook and the microphone, so recording starts in milliseconds even after long idle periods (the selected input device is opened ahead of time and the helper is warmed at startup). Main process, helper, and renderer talk only through small line-based or IPC protocols; all validation and cleanup logic is in plain Node modules covered by tests.

## Limitations

- The default installer and portable builds are unsigned, so Windows SmartScreen shows a warning ("More info" -> "Run anyway"); a trusted signature requires your own code-signing certificate or Azure Trusted Signing account (`docs/SIGNING.md`). The installers are large (about 1 GB each) because both speech models are bundled.
- Local CPU-only inference: once the engine is warm, a typical sentence takes a couple of seconds depending on the machine. The model loads once at startup; the first dictation after launch can be slower. `ggml-base.en.bin` is lighter; larger models can be used by pointing `YAPP_WHISPER_MODEL` at them.
- Local Hindi/Hinglish accuracy is limited by the `small` model (tested with Windows Hindi TTS: it mishears words and often drops into Devanagari). Use Groq cloud for accurate Hinglish, or a larger local model.
- Groq cloud needs an internet connection, a Groq account/API key and is subject to Groq's rate limits and terms; audio is uploaded only while that engine is selected.
- Windows only (the helper uses WinMM and Win32 hooks).
- Microphone names are truncated at 31 characters by WinMM.
- Start with Windows is opt-in: it adds a `Yapp` value to the current user's Windows startup (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`) and launches hidden in the tray; turn it off in Settings -> System or from the tray menu.
- Pasting sends `Ctrl+V`, which most apps accept; some terminals expect `Ctrl+Shift+V`.
- The quick popup is deliberately non-activating so pasting keeps its target. Its Stop and Cancel buttons are mouse controls; `Esc` works while the talk-key hook is available. Hiding Yapp for quick dictation needs the tray (or minimizing if the tray is unavailable).

## Third-party components

Yapp downloads and runs Electron, whisper.cpp (with bundled OpenBLAS) and OpenAI Whisper GGML weights. Each keeps its own license; see `THIRD_PARTY_NOTICES.md`. The optional Groq cloud engine calls Groq's transcription API with your own key; Groq's service terms apply to that use.

## License

MIT - see `LICENSE`.
