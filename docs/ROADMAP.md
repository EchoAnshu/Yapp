# Roadmap

## 0.2.0 - current

- Hold-to-talk and hands-free dictation with rebindable talk keys
- Local whisper.cpp transcription, multi-threaded, language selection
- Hinglish (Hindi + English in Roman letters) with multilingual model, Roman-script prompt and Devanagari-to-Latin fallback
- Persistent warm whisper-server for fast per-dictation decoding, with CLI fallback
- Rule-based clean-up: fillers, stutters, backtracks, "scratch that", spoken punctuation, capitalization
- Dictionary (also used as whisper prompt) and snippets with live preview
- Searchable history with stats, copy and delete
- Settings, themes, tray icon, single instance, atomic data store
- Unit tests, smoke test, native helper build script

## Next

- **Packaging** - portable exe and NSIS installer via electron-builder; bundle `yapp-helper.exe` and both models; evaluate code signing (helper and app are unsigned today, so SmartScreen will warn).
- **Start with Windows** - optional tray setting.
- **Model manager** - show installed models and offer `base.en` / `small.en` / multilingual `small` / others from the Settings tab instead of `npm run setup`.
- **Hinglish polish** - improve schwa handling and add common loanword spellings to the transliterator; optionally learn corrections from the dictionary.
- **Sound cues** - short start/stop ticks, with a mute setting.
- **Streaming preview** - show partial text while the keys are held, then finalize on release.
- **App-aware paste** - send `Ctrl+Shift+V` in terminals and other apps that do not accept `Ctrl+V`.
- **Data export / import** - move dictionary, snippets and settings as JSON.
- **Language-aware commands** - spoken punctuation words beyond English.

## Later

- Voice activity detection (VAD) so long hands-free sessions cut cleanly at pauses
- Per-app profiles (different dictionaries or post-processing)
- Linux and macOS helpers (ways of switching input devices and pasting)
- Accessibility pass: live-region announcements for dictation state and results, reduced-motion support for the pad animation, and a focus-order audit of the Words and Settings tables
- Optional line-level history editing and re-cleaning with the current settings

## Non-goals

- Cloud transcription, accounts, or sync
- Telemetry or analytics
- Mobile apps
- Copying Voxa's code or visual design
