# Reference review: Voxa

Before building Yapp we read the public [Voxa](https://github.com/bennettc1213/voxa) repository to understand its feature set and architecture, and to decide what to keep and what to do differently. This document records what we found.

Voxa ships **no license file**. Without a license, the code is all-rights-reserved by default, so Yapp was written as a clean-room implementation: none of Voxa's source, prompts, or assets were copied. Only ideas and observable behavior (hold a key, speak, get text) were used, and every module here was written from scratch.

## What Voxa gets right

- The core interaction is excellent: hold a key chord, talk, release, text appears.
- A single window covering dictation, history, and word lists is easy to understand.
- Doing clean-up and word replacement locally, on top of the speech-to-text step, is the right shape for the product.

## Issues found, and how Yapp addresses them

| # | Area | Issue in Voxa | Risk | In Yapp |
| --- | --- | --- | --- | --- |
| 1 | Licensing | No `LICENSE` file | Anyone reusing the code inherits an unclear legal status | Yapp is MIT and written from scratch |
| 2 | Electron security | `contextIsolation: false`, and the preload exposes Node's `fs`, `exec`, and `spawn` to the renderer | Critical: any injected script in the page is remote code execution with full user rights | `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; a narrow `contextBridge` API; CSP `default-src 'none'`; every IPC call checks the sender URL; navigation and new windows are denied |
| 3 | API keys | Transcribes in the cloud via Groq, passing the API key inside a `curl` command line | The key is visible in process listings and may leak into logs; every dictation also leaves the machine | Local by default: whisper.cpp runs as a child process on WAV files, with no cloud calls and no keys. Groq cloud is an explicit opt-in (v0.3.0): the key is encrypted at rest with Electron `safeStorage` (Windows DPAPI), never put on a command line, never sent to the renderer and never logged; only selected recordings are uploaded. AI command mode (v0.5.0) uses the same saved key and sends only the source text and spoken instruction to Groq's chat model when invoked |
| 4 | Native helper startup | Compiles C# through PowerShell `Add-Type` on each launch | Slow start, fragile when security software blocks in-memory compilation | Helper is compiled once (`npm run build:helper`) into `bin\yapp-helper.exe`; at startup the mic is opened and warmed in the background so the first recording is instant |
| 5 | CPU usage | Polls in a busy loop for key and audio state | Constant CPU drain while idle | Event-driven: WinMM callbacks and a `WH_KEYBOARD_LL` hook wake the helper; meter levels are coalesced to one event every 45 ms |
| 6 | Microphone selection | MCI device numbering does not match WinMM device indices | The wrong mic is opened, or selection silently fails | Devices are enumerated with `waveInGetDevCaps` and opened with `waveInOpen` using the same index; the chosen device is matched by name and kept open between recordings |
| 7 | Clipboard | Sets the clipboard once, without retry, and overwrites whatever was there without handling clipboard contention | Paste fails or the clipboard ends up in an inconsistent state when another app holds it | `Clipboard.SetText` runs on a dedicated STA thread with retries and timeouts before `Ctrl+V`; a failure is reported instead of silently ignored. The clipboard still holds the dictated text afterwards, which is documented |
| 8 | State races | Start/stop/cancel events can interleave with UI actions, producing overlapping or stuck recordings | Lost or duplicated dictations, recording that never stops | One `Dictation` state machine owns every transition (`idle`, `starting`, `recording`, `locked`, `stopping`), with start/stop timeouts, cancel-arming in the helper, a pipeline counter in main, and the UI talking to the same machine |
| 9 | Persistence | Settings and history written without a graceful flush; corrupt data is trusted | Lost data on exit, crashes on malformed files | Atomic write (temp file + rename), 200 ms debounce, forced flush on `will-quit`, and full sanitisation of every loaded field |
| 10 | Privacy in the UI | Loads Google Fonts from the network | Page load leaks to a third party for no functional reason | System font stacks only; CSP blocks all remote resources |
| 11 | Structure and tests | Most of the interface is inline in one HTML file; no automated tests | Hard to change safely | Split into pure modules (`cleanup`, `history`, `config`, `keys`, `audio`, `hinglish`, `cloud`, `apps`, ...) with 146 Node tests (3 env-gated integration tests skipped by default), plus an Electron smoke test and end-to-end checks used during development |

## Behaviour we added or improved

- **Hallucination guard** - whisper tends to invent words ("Okay.", "you") on silence. Yapp measures the recording's loudness (`src/audio.js`) and skips transcription when there is no speech energy, in addition to dropping clips under 0.3 seconds.
- **Warm engine** - a persistent whisper-server process keeps the model loaded, so dictation pays only for decoding; a Roman-script prompt also avoids whisper's temperature-fallback loop on short Hinglish clips. The CLI remains as a fallback.
- **Hinglish** - Hindi + English speech in Roman letters. The multilingual model transcribes with `language=hi`, an explicit Roman-script prompt keeps the output in Latin letters, and a dependency-free transliterator (`src/hinglish.js`) converts any Devanagari that slips through. Tested with Windows Hindi TTS (Hemant, Kalpana, Heera): the local `small` model is usable but mishears words, so v0.3.0 adds an opt-in Groq `whisper-large-v3` engine for accurate Hinglish.
- **Optional cloud engine** - Settings -> Transcription engine can route dictation to Groq (`whisper-large-v3` or `-turbo`) with an encrypted, removable API key (`src/cloud.js`); the UI switches its privacy wording and frees the local model while cloud mode is on.
- **AI command mode** - a separate shortcut rewrites selected text (or the last transcript) by voice through Groq's `llama-3.3-70b-versatile` chat model; only the source text and spoken instruction leave the machine, and the instruction is never included in the output.
- **Writing styles and app-aware profiles** - deterministic local post-processing for Email, Chat, Notes, AI prompt, Developer and Raw, plus optional foreground process/title detection mapping AI chats, editors/terminals, mail, chat and notes to presets, with user-defined per-app rules (`src/apps.js`, `src/cleanup.js`).
- **Dictionary as prompt** - dictionary targets are passed to whisper as an initial prompt, so names are spelled correctly before clean-up even runs.
- **Self-corrections** - "actually ...", "no wait ...", "I mean ..." and "scratch that" / "delete that" edit the sentence in place instead of being transcribed literally.
- **Hands-free tap** - a short tap locks recording on; the next tap of the talk keys finishes. No separate key needed.
- **Spoken "press enter"** - a trailing "press enter" sends Enter after the paste, for chat apps.
- **Rebindable shortcut capture** - the chord can be recorded directly in the UI, and the helper's hotkey hook is suspended while capturing so it never fires on itself.
- **Try-it preview** - the Words tab runs the real clean-up pipeline on sample text with your dictionary and snippets before you save.
- **Themes and stats** - light/dark/system themes; history shows words today, dictations today, average words per minute and estimated typing time saved from stored durations.

## Point in time

This review reflects the public Voxa repository as we saw it while planning Yapp. Some items may have been fixed upstream since; check the current repository before relying on any specific finding. Nothing here is a security assessment of Voxa's authors, only of the code as published.
