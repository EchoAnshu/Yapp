# Roadmap

## 0.8.0 - current

- Command-mode polish: editable **Command preview** before insertion (on by default; Insert/`Ctrl+Enter`, Copy, Discard), up to 20 **Saved instructions** invoked by label (case- and punctuation-insensitive exact matching), and one-step **Undo** for the last inserted rewrite (overlay button for 5 seconds, Yapp Undo bar within a 20-second window; target restored, revalidated, and acknowledged before native `Ctrl+Z`, with Yapp reclaiming focus only after the helper confirms). History records commands only on Insert/Copy.
- Groq **Test key** in Transcription: local key validation plus one minimal text-only chat request with a 15-second timeout and no key echo in errors.
- **Sound cues**: non-blocking queued start/stop tones with a **Sound cues** mute setting on by default; stop cue suppressed on cancel.
- **Terminal-aware paste**: recognized terminals and shells receive `Ctrl+Shift+V` through the backward-compatible helper `PASTE -s` protocol; other apps keep `Ctrl+V`. Terminal detection lives in `src/apps.js`.
- **Reliable paste-target resolution**: `src/target.js` requires a real `hwnd`/`pid` identity, rejects legacy foreground records as paste destinations, and resolves the fresh foreground app after Yapp steps aside when capture began in Yapp's own window. Cached strong foreground records left from an earlier hotkey are rejected too, so starting from inside Yapp cannot reuse an old target; only weak legacy hints are kept for re-resolution. For a strong target whose window is still behind Yapp after hiding, the helper restores that exact captured window (`FOCUS`) only when no other external app is in front; a deliberate app switch still copies. The resolved target drives dictation paste, Enter, terminal shortcut choice, command preview insertion, and undo state; no target falls back to copy with explicit wording.
- Packaging essentially unchanged from 0.7.0: unsigned `Yapp-Setup-0.8.0.exe` 107.7 MiB, `Yapp-0.8.0-portable.exe` 97.8 MiB, `win-unpacked` 309.8 MiB (25 files), clean per-user install 310.0 MiB (26 files), `en-US` locale only, no bundled Whisper runtimes or models.
- Existing 0.7.0 baseline retained: compact 760×520 eight-tab window, Groq-first transcription, optional explicit offline whisper.cpp downloads, one-request semantic pipeline with local fallback, target/clipboard IDs and safe clipboard restore, app styles and rules, 34 languages, Hinglish output planning, dictionary/snippets/suggestions, history/statistics, atomic storage, IPC validation, and Node tests (225 total; 222 pass, 3 env-gated skips). Packaged, clean-installed, and portable builds verified in isolated profiles; native helper verified for exact-target focus restore, `Ctrl+Shift+V`, acknowledged and legacy `Ctrl+Z`, and cues against a real target app; Electron/Edge flow probes verified key- and UI-started dictation paste, strong-target command-preview Insert and Undo, legacy/null and no-target copy fallbacks, and clipboard restoration.

## Next

- **Sign and publish releases with a real certificate** - the pipeline is ready (`npm run dist:signed` with a PFX or certificate-store EV/HSM cert, or `npm run dist:azure` for Azure Trusted Signing; see `docs/SIGNING.md`), but no certificate or Azure Trusted Signing account is configured yet, so current installers are unsigned and SmartScreen warns.
- **Live verification on a clean machine** - test real Groq transcription/rewrite with a key, actual microphone input, and optional offline downloads from GitHub/Hugging Face end to end.
- **Hinglish polish (local)** - improve schwa handling and common loanword spellings in the transliterator; optionally learn corrections from the dictionary.
- **Streaming preview** - show partial text while recording, then finalize on stop.
- **Undo reliability per app** - cover apps whose native `Ctrl+Z` groups or clears edits, or add an optional configurable undo window.
- **Data export / import** - move dictionary, snippets, saved instructions, and settings as JSON.
- **Language-aware commands** - spoken punctuation words beyond English.

## Later

- Voice activity detection tuning so long hands-free sessions cut cleanly at pauses
- Deeper per-app profiles (per-app dictionaries or formatting beyond style mapping)
- Linux and macOS helpers (ways of switching input devices and pasting)
- Accessibility pass: live-region announcements for dictation state and results, reduced-motion support for overlay animation, and a focus-order audit
- Optional line-level history editing and re-cleaning with current settings

## Non-goals

- Accounts, sync, or telemetry/analytics
- Automatic transfers of audio or text without an explicit engine/action
- Automatic background downloads of engines or models
- Mobile apps
- Copying Voxa's code or visual design
