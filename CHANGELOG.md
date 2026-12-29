# Changelog

All notable changes to Yapp are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.8.0] - 2026-12-24

### Added

- Groq key test in Transcription. **Test key** validates a pasted (unsaved) or saved encrypted key locally, then sends one minimal text-only chat request (`"Reply with OK."`, `temperature: 0`, `max_tokens: 1`, 15-second timeout) and shows inline success or a mapped failure. The key is never placed in the request body and is never echoed in status or error messages. New `testGroqKey` client, `groq:test-key` IPC route, preload/API method, and unit tests cover success, invalid keys, HTTP/parse/network/timeout failures, and key redaction.
- Command preview. With the new `commandPreview` setting on (default), a command rewrite opens in Yapp as an editable **Command preview** card with **Insert** (`Ctrl+Enter`), **Copy**, and **Discard**. History is recorded only when you Insert or Copy; edits are capped at 50,000 characters. Starting a new capture, copying, or discarding clears the preview. The overlay flashes **Rewrite ready** and the main window opens for review.
- Saved command instructions. Shortcuts now includes a **Saved instructions** manager: up to 20 entries, each with a unique label (up to 40 characters) and full instruction (up to 500 characters), stored locally in `yapp.json`. `src/command.js` resolves a spoken label against saved instructions ignoring case and punctuation; partial or unmatched speech is sent as spoken. The data model, sanitizer, `instructions:set` IPC route, preload/API method, and tests are included.
- One-step undo for the last inserted rewrite. The helper now accepts `UNDO [id]` (acknowledged with `UNDONE <id>`) and sends `Ctrl+Z`. After a command rewrite is pasted (directly or from the preview), Yapp keeps a 20-second undo state and shows **Undo** in the overlay for 5 seconds; the main window shows an Undo bar with dismiss. Undo restores the original target and revalidates it first, steps Yapp aside, waits for the helper acknowledgement so Yapp does not reclaim focus before `Ctrl+Z` is delivered, and reports if the target changed or the window expired. A new capture, Copy, or Discard clears undo state; Copy and Discard themselves cannot be undone.
- Sound cues with mute. The native helper plays short queued start/stop tones via a background `Console.Beep` queue without blocking input. The new `soundCues` setting is on by default and exposed as a **Sound cues** checkbox in General. The start cue plays once per capture after recording actually begins; the stop cue is skipped for canceled captures.
- Terminal-aware paste. `src/apps.js` now detects terminal and shell processes (and strong terminal window-title fallbacks, excluding browsers) and selects `Ctrl+Shift+V` for them while keeping `Ctrl+V` elsewhere. The helper paste protocol is backward-compatible: `PASTE [-s] [id] <base64>`; `-s` sends `Ctrl+Shift+V`. Dictation and command preview insertion both use the selected shortcut.
- Overlay **Undo** control (`overlay:undo` trusted IPC route) with styles and tests.
- Support link. Settings → About → Links now includes **Buy me a coffee**, which opens `https://buymeacoffee.com/semicolonerror` in the default browser through a trusted `app:open-coffee` IPC route.
- Tests expanded to 257 total (254 pass, 3 environment-gated integration tests skipped). New tests cover saved-instruction resolution, terminal detection and paste shortcut selection, helper focus/acknowledged-undo/cue/`-s` protocol, Groq key test, IPC routing, preview/undo overlay wording, settings/instruction sanitization, paste-target identity/stale-foreground rejection/refocus/fallback, app-aware language preservation, wake-word editing commands and false triggers, external-action refusal, preview replacement/undo restoration, and the coffee-link IPC route.

### Changed

- `package.json` and `package-lock.json` are now `0.8.0`. The rebuilt helper is 31,232 bytes (SHA-256 `3B9C34187EE230DD882B50376976E9E1980EC2C7F23D41EF2CB6203E4E877CDC`); packaged `resources\bin\yapp-helper.exe` matches `bin\yapp-helper.exe` by SHA-256.
- Unsigned 0.8.0 artifacts remain essentially the same size as 0.7.0: `Yapp-Setup-0.8.0.exe` 112,945,531 bytes (107.7 MiB), `Yapp-0.8.0-portable.exe` 102,595,297 bytes (97.8 MiB), `win-unpacked` 309.88 MiB (25 files), clean per-user install 310.05 MiB (26 files). No runtimes, models, or locales were added.
- Command mode now defaults to the editable preview; users who want the previous immediate paste/copy behavior can turn off **Preview rewrites first** in Shortcuts. With preview off, the command result still pastes or copies directly and now offers Undo after a paste.
- The main data payload (`getData`) now includes saved instructions so the renderer can list and edit them; `sanitizeData` defaults older profiles to empty instructions and enables `soundCues` and `commandPreview` by default.
- README, roadmap, reference review, changelog, and activity log updated for 0.8.0, including privacy notes for key tests, preview retention, saved instructions, terminal paste, undo limitations, and manual real-app checks.
- Verified the native helper with a real Electron target: normal paste, `Ctrl+Shift+V` (`-s`), acknowledged and legacy `Ctrl+Z` undo, exact-window focus restoration, and queued start/stop cues all worked. Packaged, clean-installed, and portable builds each launched in isolated profiles and passed version, helper/hook, saved-instruction persistence, key-test guidance, preview, missing-key, and overlay checks with no renderer console errors; global shortcut registration was skipped in the final run because the already-running dev instance held the hotkeys. The dev UI probe passed (`UI_080_OK`).

### Fixed

- Dictation started from Yapp's own window (or with only a legacy foreground record that lacks `hwnd`/`pid`) could copy instead of pasting after switching to Gmail, WhatsApp, or another target. `src/target.js` now rejects legacy records as paste destinations and resolves the fresh foreground app after Yapp steps aside; that resolved target is used for dictation paste, Enter, terminal shortcut selection, command-preview insertion, and undo state. When the capture started with a strong target and Yapp's hidden window still holds the foreground after stepping aside, the helper restores focus to that exact captured window with `FOCUS <id> <target>` only if no other external app is in front; a deliberate app switch still copies. If no external app is in front, Yapp copies with a clear "No target app was in front" notice and overlay wording. Verified with isolated Electron/Edge flow probes: key-driven dictation, strong-target command-preview Insert (text landed in the Edge textarea), and rewrite Undo from Yapp (text reverted), plus UI-started dictation (legacy target) when the user returns to Edge before stopping, all pasted correctly and restored the clipboard. Command preview with only a legacy or null target and UI-start with no target focus remain copy fallbacks. Packaged, clean-installed, and portable `0.8.0` builds were rebuilt and re-verified after this fix.
- Fixed a stale foreground-cache bug: `HelperClient.foreground` can keep an earlier hotkey's strong window record while Yapp is in front, so starting dictation or a command from inside Yapp could incorrectly trust that old window and paste into it. `legacyForegroundTarget` now rejects cached records with a window or process identity and keeps only weak legacy hints for fresh re-resolution; main uses it for key, UI, and command target selection and for app context, and an empty `DOWN` clears the cached foreground. Added regression tests; 225 tests (222 pass, 3 skipped) pass and packaged, installed, and portable builds were rebuilt and re-verified after this fix.
- Fixed saved instructions not reaching the renderer: `getData` previously omitted `store.data.instructions`, leaving the list undefined in the UI until a save. It is now included and verified through the dev UI and packaged/installed/portable probes.
- Terminal pasting no longer requires a manual `Ctrl+Shift+V` in recognized terminals, and target changes are still checked before paste and Undo.
- Auto language handling previously translated notes and Notion even though email and AI prompts are the contexts that should force English. `src/apps.js` now gives Notepad/WordPad a Plain text profile (`text`, Natural/Clean) that preserves spoken language, preserves spoken language for notes/Notion, and keeps English for email and AI prompts; renderer and language hints match. Context and semantic tests cover general text preservation versus Gmail translation and Notion Roman Hinglish correction.
- Ordinary dictation starting with "Yapp" was not recognized as an editing command, while unrestrained parsing risked treating every wake-word sentence as one. `src/command.js` now recognizes common wake prefixes, fillers, polite wrappers, Hinglish edits, and saved-label precedence; it rejects descriptive Hinglish/English statements and questions without a clear edit. External commands (send, schedule, call, open, search, pay) are refused locally with scheduling details and missing-field messages. `src/main.js` routes voice-triggered rewrites to selected text or the latest recent dictation at the same target, revalidates targets/selections, falls back to preview when the target cannot be verified, never pastes command text, and keeps external actions out of clipboard/history/preview/undo state.
- Preview and undo replacement could overwrite newer text or lose the original dictation: recent memory was forgotten before paste, selection changes were not rechecked, and undo only sent `Ctrl+Z`. Recent dictations are now tracked per target (15 minutes, 12 entries), forgotten only after successful replacement, confirmed as latest before undo, and restored on undo or paste failure (clipboard fallback if restoration fails); direct and preview paths both revalidate targets/selections, retain previews after verification refusal, and sync recent memory after undo. An isolated Electron/Edge audit probe passed preview/direct recent replacement, selected verification, newer-dictation guard, direct and preview paste-failure restoration, and external-action safety with zero renderer console errors.

## [0.7.0] - 2026-12-23

### Added

- Redesigned compact settings window (760×520, dark by default) with eight tabs: General, Shortcuts, Transcription, Writing Styles, Dictionary, Snippets, History, and About. The new look uses a `yapp.` wordmark and the tagline "Stop typing. Start yapping."
- New non-focusable overlay pill with a live waveform, timer, state labels, and Stop/Cancel controls. It never steals focus from the target app and is driven through a narrow `window.yappOverlay` bridge.
- Groq-first defaults: Groq cloud transcription, Toggle talk mode on `F8`, AI rewriting on, and English meaning for Hinglish output. The app shows a clear missing-key error and overlay message instead of failing silently.
- Optional offline transcription manager in the Transcription tab. It shows model sizes, storage location, install state, and download/remove controls, never downloads on its own, and stores files under `userData/offline`. The packaged build no longer bundles whisper.cpp or any model weights.
- Semantic rewriting pipeline with at most one text-only Groq request per dictation, used only when needed for non-Clean styles or Hinglish-to-English output. Clean/Raw English dictations stay local, and missing keys or request failures fall back to local processing with a visible note.
- Dictionary suggestions: at most five suggestions per dictation are shown for approval and are never added automatically.
- Target-safe pasting: the helper now issues target IDs and clipboard IDs so stale targets or clipboard results from an earlier capture can be rejected. Pasting verifies the foreground target first and suppresses Enter if the target changed. Clipboard snapshots preserve all formats and restore after paste/cancel/no-op only while the clipboard still holds Yapp's text and its Windows clipboard sequence number has not changed, so newer user clipboard contents are preserved even when they match the dictated text. Copy-only and paste-failure fallbacks intentionally retain the dictated text for recovery.
- `src/semantic.js` prompt handoff, suggestion parsing, and fallback planning, with tests for rewrite selection and dictionary suggestions.

### Changed

- `package.json` is now `0.7.0` with maximum compression, `en-US` as the only Electron locale, and a minimal `files`/`extraResources` set. Only the rebuilt native helper, renderer assets, notices, and license are shipped outside the app archive.
- Unsigned `0.7.0` artifacts measure 107.7 MB for `Yapp-Setup-0.7.0.exe` and 97.8 MB for the portable build; `win-unpacked` is 309.8 MB. The large legacy Whisper/model payload is no longer included.
- Updated README, roadmap, reference review, changelog, signing guide, and third-party notices for the Groq-first flow, optional offline downloads, new UI, default shortcuts, clipboard restoration, current packaging sizes, and before/after measurements.
- Documented measured 0.6.0→0.7.0 results: installer 954.2→107.7 MiB, installed footprint 1355.2→309.9 MiB, idle working set 1011.0→359.7–368.8 MiB, warm startup to helper ready median about 1101→948 ms, and warm local transcription 3034→3103 ms with byte-identical engine code. Manual real-app checks and the elevated-window UIPI limitation are called out explicitly.
- Test suite expanded to 205 tests (202 pass, 3 environment-gated integration tests skipped).

### Fixed

- Main process now imports `resolveStyle` from `src/apps.js`, fixing a `ReferenceError` that could break cleanup previews and capture cleanup.
- Dictionary `from` and snippet `trigger` inputs now allow up to 80 characters, matching the backend limit instead of truncating at 60 in the UI.
- Helper protocol carries IDs for target and clipboard operations so results cannot be confused across captures.
- `scripts/verify-signing.ps1` and `docs/SIGNING.md` no longer expect the removed bundled Whisper executables; signed builds now verify `Yapp.exe` and the native helper only.

## [0.6.0] - 2026-12-23

### Added

- Hinglish-to-English meaning conversion: with Hinglish selected and output set to `English` (default), the romanized transcript is now sent to Groq's `llama-3.3-70b-versatile` chat model before clean-up, styles and paste. The translation client uses a strict text-only prompt, a 12,000-character source cap, a 45-second timeout, fence stripping and dedicated HTTP/network/empty-response errors; it requires a saved Groq API key even when transcription runs locally.
- Graceful Hinglish fallbacks: with no saved key, Yapp keeps Roman Hinglish and warns in Settings and Studio before dictating. If a key exists but translation fails, times out, returns empty text or is unreadable, the dictation is still pasted as Roman Hinglish and Studio shows `Kept Roman Hinglish. ...` instead of losing the result. Command mode is unchanged.
- Central language registry in `src/language.js` with 34 languages: English, Hinglish, auto-detect, 11 common languages (Hindi, Spanish, French, German, Italian, Portuguese, Dutch, Russian, Japanese, Korean, Chinese), 9 more Indian languages (Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Urdu) and 11 more world languages (Arabic, Turkish, Vietnamese, Thai, Indonesian, Malay, Polish, Ukrainian, Persian, Hebrew, Swahili). Each profile carries labels, hints, groups and optional prompt; `getState` exposes prompt-free client metadata to the renderer.
- Grouped language selectors in Studio and Settings built from the main-process registry, `dir="auto"` for last dictation, history, and cleanup previews (RTL-friendly), and clearer engine hints about local multilingual models versus Groq cloud.
- Tests for the language registry, prompt assembly, Hinglish output planning and Groq translation client. Suite now has 155 tests (152 pass; 3 env-gated integration tests skipped by default).

### Changed

- `src/config.js` now derives valid language codes and `whisperLanguage` from `src/language.js`; `sanitizeSettings` accepts the expanded language list.
- `buildPrompt` moved to the registry-backed `buildTranscriptionPrompt`, preserving the exact Hinglish Roman-script prompt and 40-word dictionary hint cap; `cleanOptions` accepts the actual English-output state so fallback Roman Hinglish is not treated as English during cleanup.
- `README.md`, `docs/ROADMAP.md` and `docs/REFERENCE_REVIEW.md` document Hinglish meaning conversion, its Groq key/privacy/fallback behavior and the expanded language list.
- Version bumped to 0.6.0.

### Fixed

- Selecting Hinglish output `English meaning` previously only changed local capitalization handling; it now performs an actual semantic translation to English (or explicitly falls back to Roman Hinglish with a visible note).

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
