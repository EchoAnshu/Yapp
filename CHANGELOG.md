# Changelog

All notable changes to Yapp are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.5.0] - 2026-12-23

### Added

- Writing styles: `clean` (default), `email`, `chat`, `notes`, `prompt`, `developer` and `raw`. Styles run locally after clean-up, dictionary and snippet replacement; `raw` bypasses clean-up. Email preserves/splits paragraphs, Chat flattens line breaks, Notes and AI prompt turn prose into bullet/task layouts, and Developer wraps likely code paragraphs in fenced blocks. Settings has a Style selector, disabled when clean-up is off.
- App-aware writing profiles: the C# helper now tracks the last foreground process outside Yapp and emits `FOREGROUND <base64 exe\tname\ttitle>`; `src/apps.js` maps process names/titles to built-in profiles for AI chats, editors/terminals, mail, chat and notes. Settings adds a "Match style to the active app" toggle (off by default), a detected-app/effective-style hint, and an App rules editor for up to 50 process-name or window-title overrides. Rules beat automatic matching; the manual style is the fallback. Detection is local-only.
- AI command mode with a dedicated global shortcut (default `Left Ctrl + Left Shift + M`). The helper captures the current selection via `GETSELECTION` (`Ctrl+C` with clipboard preservation on empty copies); when no selection is found, main falls back to the last dictation's cleaned or raw text (capped at 12,000 characters). The overlay shows Command / Rewriting wording, history records `mode: "command"`, and the rewritten result uses the normal paste/copy flow.
- Groq chat rewrite client in `src/cloud.js`: `rewriteGroq` calls `https://api.groq.com/openai/v1/chat/completions` with `llama-3.3-70b-versatile`, a strict editor system prompt, bounded source/instruction sizes, a 45-second timeout, fence stripping and actionable HTTP/network/empty-response errors. Requires a saved Groq API key even when transcription uses the local engine.
- Command shortcut validation and capture: `src/keys.js` validates a modifier plus exactly one supported key, converts codes to canonical Electron accelerators and registers/unregisters with `globalShortcut`. Chords containing the whole talk chord are refused because the helper hook would trigger dictation first; registration failure is reported in Settings. The shortcut is suspended while shortcut capture is active so it cannot fire on itself.
- Phase 2 voice intelligence: local backtracking extended with Hinglish cues (`mera matlab`, `uski jagah`, `iski jagah`, `nahi nahi`, etc.) and `change X to Y` forms; deterministic voice edits (`delete/remove last word`, `delete/remove last sentence`, `undo that`, `start bullet list`, Hinglish `last word/sentence hata do`); smart numbered-list formatting from English and Hinglish spoken sequences; Hinglish output choice (`english` meaning by default or `roman` Hinglish); and a Smart lists toggle.
- Tests for writing styles, app profiles, command history mode, Groq rewrite mapping, command-key validation, helper foreground/selection parsing, quick command overlay wording and IPC command-key checks. Suite now has 146 tests (143 pass; 3 env-gated integration tests skipped by default).

### Changed

- Settings now includes the command shortcut selector, Writing style section, app-aware toggle, detected-app hint and app rule editor with unsaved/saved state. The smart lists toggle and labels were cleaned up.
- `cleanText` applies the resolved style at the end of the local pipeline and accepts `style: 'raw'` as a full bypass; `cleanOptions(appInfo)` resolves overrides, automatic app style and manual style consistently with history mode reporting.
- `startQuick` accepts command/session state; canceling during the pre-roll/starting phase now closes the quick overlay cleanly; overlay wording and processing text distinguish command mode from dictation.
- Phase 2 completion: quick and hands-free recordings auto-stop after 1.8 s of silence once at least 500 ms of speech has been detected; quick paste now awaits focus longer, hides the overlay before pasting, reports copied fallback when pasting fails, and gets out of the way even if the main window is not focused.
- `README.md`, `docs/ROADMAP.md` and `docs/REFERENCE_REVIEW.md` document styles, app profiles, command mode and its Groq key/privacy behavior.
- Version bumped to 0.5.0.

### Fixed

- Quick dictation now stops automatically after a spoken pause instead of waiting for a manual Stop, and still pastes/copies after stepping aside.
- Assistant-style quick cancel works while the quick session is still starting, and failed command shortcuts (for example one already owned by another app) show a clear Settings warning instead of silently doing nothing.

## [0.4.3] - 2026-12-18

### Added

- Quick dictation popup for the talk pad: clicking the pad starts hands-free listening and shows a compact floating bar with listening state, live level bars, timer, Stop and Cancel. The bar is always on top, non-activating (`focusable: false`) and hidden from the taskbar. Yapp steps aside when recording starts (hides to the tray, or minimizes if no tray) so the previous app keeps focus.
- Overlay UI (`renderer/overlay.html`, `renderer/overlay.css`, `renderer/overlay.js`) and sandboxed preload (`src/overlay-preload.js`) with only stop, cancel, state and level channels; `src/ipc.js` sender-checks overlay channels against `renderer/overlay.html`. Pure wording/state helpers live in `src/quick.js`.
- Popup states: Opening microphone, Listening (level bars + mm:ss timer + Stop/Cancel), Finishing/Canceling, Transcribing & cleaning, then Pasted, Copied, Enter pressed, Canceled, or a clear error (no speech, too short, nothing left after cleanup, transcription failure). Results hide automatically.
- Unit tests for overlay wording/states and overlay IPC trust (`tests/quick.test.js`, `tests/ipc.test.js`).

### Changed

- Studio copy now explains the floating quick-dictation popup. `handleCapture` carries quick-session state, reports progress/results to the overlay, and if Yapp regained focus before pasting it steps aside again before `Ctrl+V` so text still lands in the external app. Auto-paste off still reports Copied; `cleaned.enter` still sends Enter.
- Version bumped to 0.4.3.

## [0.4.2] - 2026-12-18

### Added

- Code-signing pipeline (bring your own certificate): `npm run dist:signed` (`electron-builder.signed.js`) signs `Yapp.exe`, `yapp-helper.exe`, `whisper-cli.exe`, `whisper-server.exe`, the NSIS installer/uninstaller and the portable exe with SHA-256 and an RFC 3161 timestamp, using a PFX (`CSC_LINK`/`CSC_KEY_PASSWORD`) or a certificate in the Windows certificate store (`YAPP_SIGN_CERT_SUBJECT`/`YAPP_SIGN_CERT_SHA1`).
- Azure Trusted Signing support: `npm run dist:azure` (`electron-builder.azure.js`) driven by the `AZURE_*` environment variables.
- `npm run verify:sign` (`scripts/verify-signing.ps1`) checks the packaged executables and `dist\Yapp-*.exe` artifacts for signatures and prints status and signer; `docs/SIGNING.md` covers setup, verification, a self-signed test recipe and troubleshooting.
- `.gitignore` excludes `*.pfx`, `*.p12` and `*.pvk`.

### Changed

- `yapp-helper.exe` is copied from a filtered `bin` directory entry in `extraResources` so electron-builder's signing transformer reaches it; the packaged layout is unchanged.
- Signed builds force signing (`forceCodeSigning`), so missing credentials fail the build instead of silently producing unsigned files. Default `npm run dist` still builds unsigned and the current `dist` artifacts are unsigned (no real certificate is configured).
- Version bumped to 0.4.2.

## [0.4.1] - 2026-12-18

### Added

- Start with Windows: an opt-in toggle in Settings -> System and a matching checkbox in the tray menu. It adds a `Yapp` entry to the current user's Windows startup so Yapp opens quietly in the tray when you sign in (`--autostart`), with no window and no recording until you use your talk keys.
- `startWithWindows` setting (off by default) saved in `yapp.json`; the startup entry is re-synced to it at launch so moving or updating the app keeps the right path.

### Fixed

- App user model ID now matches the installer's `appId` (`com.yapp.dictation`).
- Packaged builds again find `assets\icon.png` and `assets\tray.png` (now bundled under `resources\assets`), so the tray icon and menu exist, closing the window hides to the tray, and Start with Windows can launch hidden in the tray.

### Changed

- Version bumped to 0.4.1.

## [0.4.0] - 2026-12-18

### Added

- Windows packaging with electron-builder: `dist\Yapp-Setup-<version>.exe` (per-user NSIS installer with selectable folder and shortcuts) and `dist\Yapp-<version>-portable.exe` (single-file portable). Both bundle `yapp-helper.exe`, `whisper-cli.exe`/`whisper-server.exe` with DLLs, and the `ggml-small.en.bin` + `ggml-small.bin` models, so packaged installs work offline without `npm run setup`.
- `npm run dist` script and `build` configuration in `package.json`; `electron-builder` added as a dev dependency.

### Changed

- Version bumped to 0.4.0. Builds are unsigned, so Windows SmartScreen warns until code signing is configured.

## [0.3.3] - 2026-12-18

### Changed

- Hinglish spelling is closer to how people actually type: middle schwas are dropped (`karna`, `isko`, `kamra`, `sakte`), common words use everyday spellings (`nahi`, `theek`, `hoon`, `mein`, `kyun`, `ye`, `wo`, `wala`, `hum`, `naam`, `baat`, `kuch`, `maine`, `tumhe`, `humein`, `haan`), `ड़`/`ढ़` become `d`/`dh` (`padhna`, `ladka`), and `च्छ` becomes `chh` (`achha`).
- Common English loanwords in Devanagari output are written in English (`meeting`, `cancel`, `confirm`, `ticket`, `train`, `phone`, `laptop`, `college`, `school`, `English`, `message`, `computer`, ...).
- The Hinglish cloud prompt now includes naturally spelled Hinglish examples so the model types `theek`, `hoon`, `nahi`, `mein` more often.
- Version bumped to 0.3.3.

## [0.3.2] - 2026-12-18

### Fixed

- Auto-detect no longer pastes Hindi in Devanagari: transcripts that come back in Devanagari are converted to Roman Hinglish (explicit "Hindi" still keeps Devanagari).
- The Spoken language selector now explains the script for Hinglish, Auto-detect and Hindi on both Studio and Settings.

### Changed

- Version bumped to 0.3.2.

## [0.3.1] - 2026-12-18

### Fixed

- A talk key pressed before the speech engine is ready (for example Groq cloud selected without a saved key) now shows the reason immediately instead of starting a recording that could only fail afterwards.
- Recordings with no speech now show "No speech detected. Check that your microphone is not muted." in the status bar instead of doing nothing silently; the message clears when the next recording starts.
- The helper is restarted automatically when a recording fails to start or stop in time, so a stalled microphone can no longer leave dictation stuck, and stale temp recordings are removed on the next start.
- Temp recordings that are still held by the helper when clean-up runs are now retried briefly.

### Changed

- The native helper reports an error and ends the recording if the microphone delivers no audio for 4 seconds.
- Version bumped to 0.3.1.

## [0.3.0] - 2026-12-18

### Added

- Optional Groq cloud engine: Settings -> Transcription engine switches between local whisper.cpp and Groq's `whisper-large-v3` / `whisper-large-v3-turbo`. Much better Hindi, Hinglish and non-English accuracy, plus faster transcription on slow CPUs.
- Encrypted API key storage: the Groq key is encrypted with Electron `safeStorage` (Windows DPAPI) into `yapp.json`, never sent to the renderer, never logged, and removable from Settings.
- Spoken-language quick selector on the Studio screen, kept in sync with the Settings select.
- Cloud-aware UI: engine card with model picker, key status, "Get a free key" link; status bar, talk pad, hints and System card describe the active engine and never claim "stays on this computer" while Groq is on.
- `src/cloud.js` client with key validation/unquoting, Hinglish -> `hi` mapping, friendly HTTP/network/timeout errors, and tests including an env-gated live Groq check (`YAPP_TEST_GROQ_KEY`).
- IPC methods `setGroqKey`, `clearGroqKey` and `openGroqConsole`.

### Changed

- Hinglish prompt is now an explicit instruction with a Roman-script example ("Transcribe Hindi and English exactly as spoken. Write everything in Roman letters..."), which tested better against Windows Hindi TTS than the previous short hint.
- Local whisper-server is stopped when Groq cloud is selected so the model memory is freed; switching back re-warms it.
- Store sanitizer keeps only a base64-encoded encrypted `cloudKey` (4000 char cap); settings sanitize `engine` and `groqModel`.
- Version bumped to 0.3.0.

### Notes

- Local Hindi/Hinglish was tested with Microsoft Hemant/Kalpana/Heera TTS: the local `small` model transcribes Hindi but mishears words ("aasakti hai", "habh rahi") and the Devanagari-to-Latin fallback is mechanical ("miting", "kanpharm"). Groq large-v3 is recommended for Hinglish.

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
