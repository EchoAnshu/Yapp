# Roadmap

## 0.5.0 - current

- Writing styles: Clean, Email, Chat, Notes, AI prompt, Developer and Raw, applied locally after clean-up, dictionary and snippets; style controls are disabled when clean-up is off
- App-aware styles: local foreground process/title detection in the helper, built-in profiles for AI chats, editors/terminals, mail, chat and notes, a Settings toggle, detected-app hint and per-app override rules (up to 50); rules win over automatic matching, manual style is the fallback
- AI command mode: separate global shortcut (`Left Ctrl + Left Shift + M` by default), selection capture with last-dictation fallback, Groq `llama-3.3-70b-versatile` rewrite, Command/Rewriting overlay wording and a command-mode history badge
- Command shortcut capture and validation: modifier plus one supported key, refusal of chords containing the whole talk chord, registration failure warning, and suspension while shortcut capture is active
- Phase 2 voice intelligence: smart numbered lists from English and Hinglish spoken sequences (with Settings toggle), extended local backtracking (Hinglish cues, "change X to Y", more scratch phrases) and deterministic edits (delete last word/sentence, undo that, start bullet list)
- Hinglish output choice: English meaning (default) or Roman Hinglish
- Quick and hands-free auto-stop after 1.8 s of silence following speech, plus paste focus, overlay step-aside and copied-fallback improvements
- Existing 0.4.x baseline: quick dictation popup, Start with Windows, bring-your-own-certificate signing pipeline and Windows packaging, hold-to-talk/hands-free, local whisper.cpp with warm server, optional Groq transcription with encrypted key storage, dictionary and snippets, searchable history, settings/themes/tray, tests and smoke test

## Next

- **Sign and publish releases with a real certificate** - the pipeline is ready (`npm run dist:signed` with a PFX or certificate-store EV/HSM cert, or `npm run dist:azure` for Azure Trusted Signing; see `docs/SIGNING.md`), but no certificate or Azure Trusted Signing account is configured yet, so current installers are unsigned and SmartScreen warns.
- **Model manager** - show installed models and offer `base.en` / `small.en` / multilingual `small` / others from the Settings tab instead of `npm run setup`.
- **Hinglish polish (local)** - improve schwa handling and add common loanword spellings to the transliterator; optionally learn corrections from the dictionary. Groq covers accuracy until a bigger local model is practical on CPU.
- **Groq key check** - a "Test key" button that sends a tiny built-in clip or text rewrite so people know the key works before dictating.
- **Command-mode polish** - preview before pasting, saved custom instructions, and a one-step undo for the last rewrite.
- **Sound cues** - short start/stop ticks, with a mute setting.
- **Streaming preview** - show partial text while the keys are held, then finalize on release.
- **App-aware paste** - send `Ctrl+Shift+V` in terminals and other apps that do not accept `Ctrl+V`.
- **Data export / import** - move dictionary, snippets and settings as JSON.
- **Language-aware commands** - spoken punctuation words beyond English.

## Later

- Voice activity detection (VAD) so long hands-free sessions cut cleanly at pauses
- Deeper per-app profiles (per-app dictionaries or formatting beyond style mapping)
- Linux and macOS helpers (ways of switching input devices and pasting)
- Accessibility pass: live-region announcements for dictation state and results, reduced-motion support for the pad animation, and a focus-order audit of the Words and Settings tables
- Optional line-level history editing and re-cleaning with the current settings

## Non-goals

- Cloud transcription by default, or any upload without an explicit opt-in
- Accounts, sync, or telemetry/analytics
- Mobile apps
- Copying Voxa's code or visual design
