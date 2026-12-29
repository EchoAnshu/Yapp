![Yapp](./banner.png)

# Yapp

**Stop typing. Start yapping.**

Yapp is a Groq-first voice typing app for Windows. Tap a key, speak, and Yapp turns your words into clean text in the app you were already using. It is private by design: no accounts, no telemetry, no automatic downloads, and no audio or text leaves your computer until you dictate with a cloud engine, test your Groq key, or use text rewriting.

## What it does

- **Groq cloud transcription by default** - uses `whisper-large-v3` (or the faster `whisper-large-v3-turbo`) with your own Groq API key. No speech model needs to be downloaded.
- **Optional on-device transcription** - install the whisper.cpp runtime and an English or multilingual model from **Transcription** when you want offline dictation. Yapp shows the size, storage path, and removal controls. It never downloads an engine or model by itself.
- **Toggle or hold to talk** - default shortcut is `F8`; tap once to start and tap again to stop, or switch to hold-to-talk. `Esc` cancels. The large **Start dictating** control also starts dictation without the shortcut.
- **Quick overlay** - a compact, non-activating pill shows the live waveform, timer, state, and Stop/Cancel controls without taking focus from your target app. After a command rewrite is pasted, it also offers a brief **Undo** button.
- **Accurate Hinglish and multilingual input** - 34 languages are grouped in the selector. Hinglish output can stay as Roman Hinglish or be converted to clear English meaning. With Auto, general text, notes, and chat keep the spoken language, while email and AI prompts use English.
- **Local-first cleanup with optional AI rewriting** - filler removal, stutters, self-corrections, spoken punctuation, voice edits, smart lists, and writing styles run locally. With **Use AI rewriting** on, Yapp makes at most one text-only Groq request for styled writing or Hinglish correction/conversion. Plain natural English dictation and Raw mode stay local.
- **Writing styles** - Natural, Casual, Professional, Notes, AI Prompt, Developer, and Raw, plus Auto. Auto maps Notepad and WordPad to Natural/Clean (plain text that keeps your language), conversations to Casual, mail to Professional, and AI chats to a clear prompt. Turn on app-aware styles to infer a style from the foreground app, with up to 50 process/title rules that take precedence.
- **Dictionary, snippets, and suggestions** - up to 200 dictionary pairs and 200 snippets. Dictionary terms double as transcription hints; snippets expand spoken triggers into longer text. Up to five dictionary suggestions from a dictation are shown for approval and are never applied automatically.
- **AI command mode with preview, saved instructions, and undo** - select text (or use your last dictation), press `Ctrl+Shift+M`, and say what to do with it: "make it formal", "fix grammar", "summarize this", or "turn it into an email". With **Preview rewrites first** on (default), the rewrite opens in an editable card with **Insert**, **Copy**, and **Discard**; `Ctrl+Enter` inserts. Save up to 20 reusable instructions with short labels and invoke one by saying its label. After an inserted rewrite, **Undo** reverses it in the same target within 20 seconds (the overlay shows Undo for 5 seconds); when the rewrite replaced your latest dictation, the original dictation is pasted back as well. Requires a Groq key; only source text and the resolved instruction are sent, never a recording.
- **Wake-word voice commands** - while dictating normally, start with "Yapp" and a clear edit such as "Yapp, make this formal" or "Yapp, isko chhota kar do". Leading fillers and polite wording work, saved instruction labels still win, and ordinary sentences that begin with "Yapp" remain dictation. Yapp rewrites selected text or your latest pasted dictation at the same target and guards against changed selections or newer dictations. Requests to send, schedule, call, open, search, or pay are refused locally without pasting, clipboard changes, or history entries.
- **Groq key test** - the Transcription tab has a **Test key** button that checks a pasted or saved key with one minimal text-only chat request (`max_tokens: 1`) and reports the result inline. The key is validated locally first and is never echoed in status or error messages.
- **Sound cues** - short non-blocking start and stop tones confirm when Yapp is listening. Cues are on by default and can be muted in General.
- **History and statistics** - the last 300 dictations with raw/cleaned/command modes, search, copy, today's word count, and estimated typing time saved.
- **Target-aware pasting and safe clipboard restore** - Yapp records the foreground app when dictation starts and checks it again before sending text. Terminals and shells receive `Ctrl+Shift+V`; other apps receive `Ctrl+V`. If the target changed, Yapp copies instead of pasting and shows a notice. Before a paste or selection capture, Yapp snapshots all clipboard formats and restores them afterwards only while the clipboard still matches what Yapp wrote and its Windows sequence number has not changed. A newer copy made by you is preserved even if it has the same text. When paste is disabled or fails, the result is intentionally left on the clipboard as a recoverable fallback.
- **Dark, light, and system themes** - dark is the default. Settings are organised into General, Shortcuts, Transcription, Writing Styles, Dictionary, Snippets, History, and About.

## Privacy and data

- Yapp has no accounts, ads, analytics, or telemetry.
- **Groq cloud transcription** uploads the recording only while you dictate with the Groq engine selected.
- **AI rewriting and Hinglish-to-English** send only transcript text. **AI command mode** and **wake-word rewrites** send only the selected source text (or last dictation) and the resolved instruction. **Test key** sends one minimal `"Reply with OK."` chat request and nothing from your history or documents. None of these send audio.
- Recognized external actions such as send, schedule, call, open, search, or pay are refused locally before any cloud request; they never paste, copy, or add history.
- **Command preview** stays on this computer until you choose **Insert** or **Copy**; only then is the final text saved to history. **Discard** saves nothing. **Saved instructions**, dictionary, snippets, history, and settings are stored locally and are not uploaded on their own.
- If AI rewriting is unavailable (no key, network failure, timeout, or invalid response), Yapp falls back to its local cleanup/formatting and reports the fallback instead of dropping your dictation.
- The Groq API key is encrypted with Windows secure storage (Electron `safeStorage` / DPAPI) and is never shown again in the interface, logged, placed on a command line, or echoed by the key test. You can remove it at any time.
- Groq use is subject to Groq's rate limits and terms; paid usage or provider charges may apply depending on your Groq account and model. Yapp has no mandatory subscription.
- Microphone, foreground-process, and window-title handling stays local in `yapp-helper.exe`.
- The renderer is sandboxed with context isolation, a strict Content Security Policy, sender-validated IPC, and no remote assets.

### Where files live

- Settings, dictionary, snippets, saved instructions (up to 20), history (up to 300 entries), and the encrypted key live in `%APPDATA%\Yapp\yapp.json`.
- Optional offline files live under `%APPDATA%\Yapp\offline` (`whisper` for the runtime and `models` for weights). Remove them from the Transcription tab or delete that folder.
- Temporary recordings live in `%TEMP%\yapp` and are deleted after transcription; stale files older than a day are swept at startup.

## Requirements

- Windows 10 or 11, x64.
- A free [Groq API key](https://console.groq.com/keys) for default cloud transcription, AI rewriting, AI command mode, Hinglish-to-English conversion, and key tests.
- No runtime, model, or admin download is needed for Groq use. Optional on-device dictation adds the whisper.cpp runtime plus approximately 488 MB per model.

## Install and run

Use `dist\Yapp-Setup-0.8.0.exe` to install per user, or run `dist\Yapp-0.8.0-portable.exe` without installing. Both builds are currently unsigned, so Windows SmartScreen may ask you to confirm before running (`More info` -> `Run anyway`). Verify downloaded binaries with `npm run verify:sign`; see `docs/SIGNING.md` for the signing pipeline.

On first launch, open **Transcription**, paste a Groq API key, press **Save key**, and optionally press **Test key** to confirm it works. If you prefer offline dictation, scroll to **Offline transcription** and download the engine and a model explicitly, then choose **Offline whisper.cpp** as the engine.

## Using Yapp

| Action | How |
| --- | --- |
| Start or finish dictation | Tap the talk shortcut (`F8` by default) in Toggle mode, or hold it in Hold mode |
| Start without the shortcut | Press **Start dictating** in Yapp, then click into the app you want to type in before dictation finishes |
| Switch the talk shortcut | Shortcuts -> Talk shortcut -> Change, then press the keys you want (1-3 keys); `Esc` cancels |
| Cancel | `Esc` while recording, or Cancel in the overlay |
| Command mode | Select text, press `Ctrl+Shift+M`, say an instruction or saved label, then review the preview (or get the result directly if preview is off) |
| Wake-word command | During ordinary dictation say "Yapp, make this formal" or "Yapp, isko chhota kar do"; it rewrites selected text or your latest dictation at the same target |
| Use a saved instruction | Shortcuts -> Saved instructions; add a label and full instruction, then say the label in command mode or after "Yapp" |
| Use or edit a preview | In the Command preview card choose **Insert** (`Ctrl+Enter`), **Copy**, or **Discard** |
| Undo a pasted rewrite | Click **Undo** in the overlay (shown for 5 seconds) or in Yapp's Undo bar (within 20 seconds); a replaced dictation is restored automatically when possible |
| Change command shortcut | Shortcuts -> Command shortcut -> Change; it needs a modifier plus one key and cannot be the same as the whole talk shortcut |
| Mute sound cues | General -> Sound cues (on by default) |
| Finish with Enter | End your dictation with "press enter" |
| Correct yourself | Say "actually ...", "no wait ...", "I mean ...", or "scratch that"; or say "delete last word", "delete last sentence", "undo that" |

### Shortcuts and timing

- Default talk shortcut: `F8` (Toggle mode). Hold mode is available in Shortcuts and General.
- Default command shortcut: `Left Ctrl + Left Shift + M`.
- `Esc` cancels the current recording.
- Clips shorter than 0.3 seconds or without detectable speech energy are discarded so accidental taps do not produce hallucinated text.
- The voice activity detector can auto-finish quick/hands-free recordings after a pause once speech was detected.
- Yapp pastes only into a target window it can positively identify. If the capture started while Yapp itself was in front, it uses the fresh foreground app after stepping aside. If the capture started with a known target window and Yapp still holds focus after hiding (for example after clicking Insert in the preview), the helper briefly restores that exact window, but only when no other external app is in front. If no external app is in front, or the original target changed, Yapp copies the text and says so instead of pasting blindly.

### Transcription

**Groq cloud (default):** select `whisper-large-v3` for best accuracy or `whisper-large-v3-turbo` for speed. The Groq key is required. Audio is uploaded only for the active request.

**Offline whisper.cpp (optional):** download the runtime and at least one model from the Transcription tab. `small.en` is for English; the multilingual `small` model is needed for Hinglish, Hindi, and other languages. The app shows download progress, disk location, installed state, and a remove control. Nothing is downloaded until you press Download and confirm.

**Languages:** English, Hinglish, auto-detect, Hindi, Spanish, French, German, Italian, Portuguese, Dutch, Russian, Japanese, Korean, Chinese, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Arabic, Turkish, Vietnamese, Thai, Indonesian, Malay, Polish, Ukrainian, Persian, Hebrew, and Swahili.

**Hinglish:** choose Hinglish as the language and either **English meaning** (default) or **Roman Hinglish**. English conversion needs a Groq key; without one, or if the request fails, Yapp keeps Roman Hinglish and shows a fallback notice. Review model-generated translations before sending.

### Cleanup and writing styles

Local cleanup fixes sentence capitals, removes fillers and stutters, resolves self-corrections, applies spoken punctuation and voice edits, formats spoken numbered lists, expands dictionary entries and snippets, then applies the selected style. Snippets are protected from later cleanup and applied in one pass. Settings let you disable cleanup, individual cleanup features, or AI rewriting.

The writing styles are **Natural**, **Casual**, **Professional**, **Notes**, **AI Prompt**, **Developer**, and **Raw** (plus **Auto**). Raw skips cleanup. With **Use AI rewriting** enabled, styled output uses one text-only Groq request; turning it off keeps formatting deterministic and local. **Match style to the active app** and custom app rules use only the foreground process name and window title. With Auto language, Notepad and WordPad use Natural/Clean and keep the spoken language, notes preserve the spoken language (including Notion), and email and AI prompts produce English.

### AI command mode

1. Select text in another app, or rely on your last dictation.
2. Press the command shortcut (default `Ctrl+Shift+M`).
3. Say an instruction, for example "make it formal" or "turn this into an email" — or say the label of a saved instruction.
4. With **Preview rewrites first** on (default), Yapp opens a **Command preview** with the rewrite. Edit it if needed, then choose **Insert** (`Ctrl+Enter`), **Copy**, or **Discard**. With preview off, the result is pasted or copied immediately.
5. After a rewrite is inserted, choose **Undo** to send `Ctrl+Z` to that same app. The overlay offers Undo for 5 seconds; Yapp's Undo bar remains within the 20-second undo window.

Command mode requires a Groq key and internet access even when transcription is set to the offline engine. Source text is capped at 12,000 characters, the spoken instruction at 1,000 characters, and the edited preview at 50,000 characters. If selection capture fails because an app blocks copying, Yapp falls back to the last dictation. Missing keys, network errors, rate limits, and empty responses show an error and do not overwrite your source. The instruction is not included in the output.

**Saved instructions:** save up to 20 commands with a label (up to 40 characters) and full instruction (up to 500 characters) in Shortcuts. Saying the label (ignoring case and punctuation) applies the full instruction; partial or unmatched speech is sent as the instruction you actually said. Labels must be unique. Instructions are stored locally in `yapp.json`.

**Preview and undo details:** history records a command only when you choose Insert or Copy, not when you discard it. Insert restores the original target window when Yapp was holding focus, revalidates it, and pastes; if the target changed, Yapp copies instead of pasting and shows a notice. For a selected-text or recent-dictation rewrite, Insert re-reads the selection or confirms the dictation is still the latest and refuses to overwrite a changed source. Undo is available only for an inserted rewrite, restores and revalidates the target first, waits for the helper to confirm `Ctrl+Z` was sent, and relies on the app's native undo. When the rewrite replaced your latest dictation, Undo also pastes the original dictation back, copies it to the clipboard if that fails, and updates Yapp's recent-dictation memory. A new capture, Copy, or Discard clears the undo state. Copy and Discard cannot be undone.

**Wake-word commands:** during ordinary dictation, start with "Yapp" followed by a clear edit instruction, for example "Yapp, make this formal", "Yapp, shorten this", or "Yapp, isko chhota kar do". Leading fillers ("Hey Yapp", "Okay Yapp") and polite wrappers ("can you...", "could you please...") work, and saved instruction labels still take precedence. Yapp rewrites selected text first; otherwise it replaces your most recent pasted dictation at the same target within 15 minutes. Before replacing, it re-reads the selection or confirms the recent dictation is still the latest; if not, it refuses without overwriting (preview insertion leaves the clipboard unchanged). Statements like "Yapp, this app is useful", "Yapp, yeh message short hai", and questions without a clear edit stay ordinary dictation. Commands to send, schedule, call, open, search, or pay are refused locally with a notice; scheduling reports any heard title, date, or time and what is missing. They never paste, copy, or add history.

**Sound cues:** short tones play when listening starts and stops. The start cue plays once per capture; the stop cue is skipped when you cancel. Turn **Sound cues** off in General to mute them.

**Test key:** **Test key** in Transcription validates a pasted (unsaved) key or the saved encrypted key locally, then sends one minimal chat request (`"Reply with OK."`, `temperature: 0`, `max_tokens: 1`) to Groq. A success message confirms the key was accepted; failures are mapped to clear messages with a 15-second timeout, and the key is never echoed or saved by the test.

## Settings reference

| Setting | Default | Notes |
| --- | --- | --- |
| Talk shortcut | `F8` | 1-3 keys, rebindable; cannot be `Esc` |
| Talk mode | Toggle | Toggle or Hold |
| Command shortcut | `Left Ctrl + Left Shift + M` | Modifier plus one key; must not contain the whole talk shortcut |
| Microphone | System default | Up to 31 characters as reported by WinMM |
| Language | English | 34 choices; Hinglish and non-English need Groq or the multilingual model offline |
| Hinglish output | English meaning | English meaning or Roman Hinglish |
| Engine | Groq cloud | Groq cloud or Offline whisper.cpp |
| Groq model | `whisper-large-v3` | `whisper-large-v3` or `whisper-large-v3-turbo` |
| Writing style | Auto | Auto, Natural, Casual, Professional, Notes, AI Prompt, Developer, Raw |
| Use AI rewriting | On | One text-only Groq request for styled output or Hinglish correction/conversion; off uses local formatting |
| Match style to active app | Off | Infers a style from the foreground app; manual style is the fallback |
| App rules | None | Up to 50 process/title rules; rules win over inference |
| Clean up dictation | On | Master local cleanup switch |
| Remove fillers / Spoken punctuation / Fix capitals / Smart lists | On | Individual cleanup controls |
| Paste automatically | On | Off copies the result instead; detected terminals receive `Ctrl+Shift+V` |
| Sound cues | On | Short start/stop tones; turn off in General to mute |
| Preview rewrites first | On | Command mode opens an editable preview before Insert/Copy/Discard |
| Saved instructions | None | Up to 20 commands; label up to 40 characters, instruction up to 500 |
| Start with Windows | Off | Opt-in tray launch at sign-in |
| Theme | Dark | Dark, Light, or System |
| Dictionary | None | Up to 200 pairs; key up to 80 characters, replacement up to 400 |
| Snippets | None | Up to 200 pairs; trigger up to 80 characters, text up to 2,000 |
| History | Last 300 | Searchable; raw, cleaned, and command entries; command previews are recorded only on Insert/Copy |

## 0.8.0 packaging check

Unsigned 0.8.0 builds measured on the same Windows 11 x64 environment, without an API key:

| Artifact | 0.7.0 | 0.8.0 | Notes |
| --- | --- | --- | --- |
| Installer | 107.7 MiB | 107.7 MiB | `Yapp-Setup-0.8.0.exe`; 112,945,531 bytes. Target ≤150 MB met. |
| Portable executable | 97.8 MiB | 97.8 MiB | `Yapp-0.8.0-portable.exe`; 102,595,297 bytes. |
| `win-unpacked` | 309.8 MiB | 309.9 MiB | 25 files, 309.88 MiB; helper is 31,232 bytes. |
| Clean per-user install | 309.9 MiB (26 files) | 310.05 MiB (26 files) | Includes the uninstaller; target ≤350 MB met, excluding user data and optional models. |

The packaged `win-unpacked` build, a clean silent install (310.05 MiB, 26 files), and the portable executable each launched in an isolated profile with version `0.8.0`, helper/hook ready, the new settings defaults, saved-instruction persistence, key-test guidance, the preview bar, the missing-key error path, and the overlay error state. The dev UI probe also passed (`UI_080_OK`). No renderer console errors were recorded. The packaged helper matches `bin\yapp-helper.exe` by SHA-256 (`3B9C34187EE230DD882B50376976E9E1980EC2C7F23D41EF2CB6203E4E877CDC`). The 0.7.0 performance measurements below were not re-run for 0.8.0 because the runtime and transcription engine versions are unchanged; packaging size grew only by the small app and helper additions.

## Measured 0.7.0 results versus 0.6.0

Measured on Windows 11 x64 (12 logical CPUs, 15.6 GiB RAM) in December 2026, unsigned builds, isolated profiles, and no API key. These are point measurements, not guarantees; disk cache, antivirus scanning, CPU, and optional offline models change the numbers. Process totals are sums from process listings; working set can double-count shared Electron pages.

| Metric | 0.6.0 baseline | 0.7.0 | Notes |
| --- | --- | --- | --- |
| Installer | 954.2 MiB | 107.7 MiB | `Yapp-Setup-*.exe`; target ≤150 MB met. |
| Portable executable | 1355.3 MiB | 97.8 MiB | Single-file build. |
| Installed footprint | 1355.2 MiB (101 files) | 309.9 MiB (26 files) | Clean per-user install; target ≤350 MB met, excluding user data and optional models. |
| Idle RAM, working set | 1011.0 MiB | 359.7–368.8 MiB | About 11 seconds after launch, app + helper, no user models. |
| Idle RAM, private bytes | 2785.2 MiB | 183.3–190.9 MiB | 0.6.0 had started its bundled `whisper-server.exe` at idle; 0.7.0 Groq mode does not start a local model. |
| Startup to renderer page, first run after install | 858 ms | 1004 ms | One sample; page visible after spawn. |
| Startup to helper ready, first run after install | 2946 ms | 5796 ms | One sample; the 0.7.0 first run included cold helper/antivirus overhead. A repeated fresh-profile run took 1612 ms. |
| Startup, warm runs | page 358–408 ms; helper 1075–1126 ms | page 356–416 ms; helper 656–1039 ms | Two warm launches per version; 0.7.0 warm helper median 948 ms versus 1101 ms for 0.6.0. |
| Local transcription, cold server + first request | 4631 ms | 4678 ms | 7.95 s 16 kHz mono English TTS clip, `small.en`, 8 threads. |
| Local transcription, warm server median | 3034 ms | 3103 ms | Three warm requests (runs: 2994–3296 ms vs 2982–3127 ms). Engine modules are byte-identical; transcription speed is effectively unchanged. |

File-level breakdown:

- **0.6.0 largest installed files:** `ggml-small.en.bin` 465.0 MiB, `ggml-small.bin` 465.0 MiB, `Yapp.exe` 239.3 MiB, `libopenblas.dll` 48.8 MiB, `dxcompiler.dll` 24.6 MiB. The two models plus the bundled whisper runtime account for roughly 1 GiB of the footprint.
- **0.7.0 largest installed files:** `Yapp.exe` 239.3 MiB, `dxcompiler.dll` 24.6 MiB, `resources.pak` 12.6 MiB, `icudtl.dat` 10.3 MiB, `vk_swiftshader.dll` 5.2 MiB. Only the 26,112-byte helper sits in `resources\bin`; no Whisper binaries or models are present, and `en-US` is the only locale.
- The remaining 0.7.0 footprint is predominantly the Electron/Chromium runtime. Electron was retained intentionally: a runtime migration would require a separate architecture and Windows-integration project.

The transcription measurement uses only the optional local engine (headless `whisper-server.exe` with the existing `ggml-small.en.bin`) so it is a like-for-like engine comparison. Live Groq latency was not measured because no API key was available. The cold local number includes server startup; the warm number is the per-dictation cost once loaded. Groq mode avoids that idle model footprint until you explicitly enable an offline engine.

## Manual real-app checks

Automated tests and packaged probes cover startup, UI state, helper IPC, target/clipboard IDs, clean install/uninstall, and the default error path. They cannot prove every third-party app's focus and insertion behavior. Before a public release, manually verify on Windows:

1. Dictate into Gmail and Outlook: expect formal email wording; press `Esc` while recording and confirm nothing is pasted.
2. Dictate into WhatsApp Desktop and WhatsApp Web (browser title detection): expect casual wording, preserved newlines, and no automatic send.
3. Dictate into Notion and Obsidian with Hinglish selected: expect structured notes that keep the spoken Roman Hinglish; with English selected, expect English notes. Try a spoken checklist and verify line breaks remain real newlines.
4. Dictate into ChatGPT, Claude, and Gemini: expect an actionable prompt, not an answer; test a manual style override and Raw mode.
5. Dictate into VS Code, Windows Terminal, PowerShell, and Notepad: in Notepad and WordPad expect plain natural text with your spoken language preserved; in code tools preserve identifiers, braces, URLs, and casing; confirm `Ctrl+Shift+V` inserts in terminals and `Ctrl+V` in browsers; test target changes mid-dictation and confirm Yapp copies with a notice instead of pasting into the new window.
6. With an older clipboard item (text plus an image or file if available), dictate once with paste enabled. Confirm the clipboard is restored. Then copy a new item during a long dictation and confirm it is not overwritten.
7. Command mode: rewrite selected text and last dictation; edit the preview, then test Insert (`Ctrl+Enter`), Copy, and Discard. Switch targets before Insert and confirm the copy fallback notice. Confirm history records only Insert/Copy.
8. Save several instructions, restart Yapp, and invoke labels with different case/punctuation. Confirm partial and unmatched speech is sent as spoken, duplicate labels are refused, and removing an instruction works.
9. After a command rewrite pastes, click Undo in the overlay within 5 seconds and confirm the target reverts. Repeat from Yapp's Undo bar within 20 seconds, then switch targets before Undo and confirm nothing is undone and a notice appears.
10. Listen to start/stop cues in Toggle, Hold, and Command modes; cancel a recording and confirm no stop cue; mute Sound cues in General and confirm silence.
11. Enter a real Groq key, save it, and use Test key; then test a pasted unsaved key, an invalid key, a revoked key, an offline network, and a rate-limited response. Confirm the key is never echoed. With the offline engine installed, remove it and confirm local paths are cleared.
12. Test install, launch, and uninstall as a normal standard user and confirm shortcuts and uninstall registry entries are removed.
13. Wake-word commands: dictate a sentence into Notepad then say "Yapp, make this shorter" or "Yapp, isko chhota kar do"; confirm the last dictation is replaced, Undo restores the original, and a newer dictation or changed selection is not overwritten by a pending preview. Confirm "Yapp, yeh message short hai" stays ordinary dictation, and "Yapp, schedule a meeting tomorrow at 9" is refused with heard/missing details and no paste, clipboard, or history change.

**Elevated windows:** Yapp runs at normal user integrity, while Windows UIPI blocks synthetic input from a medium-integrity process into elevated (administrator) windows. Pasting into an elevated terminal or editor may therefore fail or require a manual `Ctrl+V` from the clipboard fallback. This environment had no automated way to approve a UAC prompt, so elevated-window behavior was not verified; run Yapp at the same elevation as the target if that workflow is required. Do not run Yapp elevated for ordinary apps.

## Development

```powershell
npm install
npm run build:helper   # compile helpers\YappHelper.cs into bin\yapp-helper.exe
npm test               # Node unit tests
npm run smoke          # boot Electron and verify the renderer with SMOKE_OK
npm start              # run the development app
npm run dist           # unsigned NSIS installer and portable build into dist\
```

`npm.cmd` is recommended in PowerShell if script execution policy blocks `npm.ps1`. The helper is built once and warmed at startup so recording starts without a cold microphone or hook. The packaging configuration includes only the helper, the renderer, Electron, notices, and license; it does not bundle whisper.cpp, models, Python, or development dependencies.

The real whisper and Groq integration tests are skipped unless you provide real files/keys:

```powershell
$env:YAPP_WHISPER_CLI = "$HOME\whisper\bin\whisper-cli.exe"
$env:YAPP_WHISPER_SERVER = "$HOME\whisper\bin\whisper-server.exe"
$env:YAPP_WHISPER_MODEL = "$HOME\whisper\ggml-small.en.bin"
$env:YAPP_TEST_WAV = "C:\path\to\16k-mono.wav"
$env:YAPP_TEST_GROQ_KEY = "gsk_..."   # optional live Groq test
node --test
```

### Architecture

```
helpers/YappHelper.cs   C# 5 helper: global hook, WinMM recording, SendInput paste/enter/tab/undo,
                        Ctrl+Shift+V terminal paste, acknowledged undo, exact-target focus restore,
                        queued sound cues, target and clipboard handling, selection capture,
                        local foreground tracking
src/main.js             Electron main: window, tray, store, shortcuts, capture pipeline, command
                        preview, last-rewrite undo, instructions, downloads
src/config.js           Settings schema, defaults, sanitization, limits
src/command.js          Saved-instruction label matching and instruction resolution
src/keys.js             Key-code and accelerator mapping/validation
src/dictation.js        Talk-key state machine (idle -> starting -> recording/locked -> stopping)
src/helper.js           Helper line-protocol client with target/clipboard IDs, focus, acknowledged undo, cues, and restart backoff
src/cloud.js            Groq transcription, chat rewrite, key test, and Hinglish translation clients
src/semantic.js         Prompt assembly, at-most-one semantic request planning, suggestions
src/language.js         Language registry, hints, prompt profiles, Hinglish output planning
src/offline.js          Explicit whisper.cpp/model download, progress, install, and removal
src/apps.js             Built-in app style profiles and per-app override matching
src/target.js           Paste-target identity checks, exact-target refocus, and fresh-foreground fallback
src/cleanup.js          Rule-based cleanup, backtracking, voice edits, smart lists, styles
src/audio.js            WAV loudness statistics
src/history.js          History entries, search, and statistics
src/store.js            Atomic JSON store with debounced saves and flush
src/ipc.js              Validated IPC surface and trusted sender checks
src/preload.js          Narrow contextBridge API
renderer/               index.html, styles.css, app.js, overlay files
```

## Limitations

- Current installers are unsigned, so SmartScreen warns on first run. Signed builds need your own certificate or Azure Trusted Signing credentials (`docs/SIGNING.md`).
- Groq cloud, AI rewriting, Hinglish-to-English, command mode, and key tests need a key and internet access, and are subject to Groq rate limits and terms. AI rewrites and translations can be imperfect; review them before sending.
- Optional offline transcription needs explicit downloads and works best with more CPU/RAM. The multilingual `small` model is noticeably less accurate for Hindi/Hinglish than Groq's large model.
- App style detection uses only the process name and window title and can be ambiguous for generic titles; use app rules to override it.
- Pasting uses `Ctrl+V`, switching to `Ctrl+Shift+V` for recognized terminals and shells. Terminal detection relies on the foreground process and window title, so unusual terminal hosts may still need a manual paste. Target changes are detected before paste, and Enter is suppressed if the target changed. If Yapp is started from its own window without selecting a destination first, dictation falls back to copy until you bring a destination app to the front before stopping.
- Command undo relies on the target app's native `Ctrl+Z` and only works while the rewrite is still that app's last undoable edit; some editors group edits or clear undo history. Copy and Discard cannot be undone. Command preview edits are capped at 50,000 characters.
- Sound cues use Windows console tones from the helper; tone availability follows the Windows sound configuration.
- Microphone names are truncated at 31 characters by WinMM.
- Windows only. The helper relies on WinMM and Win32 hooks.
- **Start with Windows** is opt-in and adds a per-user startup entry that launches Yapp hidden in the tray.

## License

MIT - see `LICENSE`. Third-party components and services are described in `THIRD_PARTY_NOTICES.md`; the clean-room review is in `docs/REFERENCE_REVIEW.md`.
