# Roadmap

## 0.1.0 - current

- Hold-to-talk and hands-free dictation with rebindable talk keys
- Local whisper.cpp transcription, multi-threaded, language selection
- Rule-based clean-up: fillers, stutters, backtracks, "scratch that", spoken punctuation, capitalization
- Dictionary (also used as whisper prompt) and snippets with live preview
- Searchable history with stats, copy and delete
- Settings, themes, tray icon, single instance, atomic data store
- Unit tests, smoke test, native helper build script

## Next

- **Packaging** - portable exe and NSIS installer via electron-builder; bundle `yapp-helper.exe`; evaluate code signing (helper and app are unsigned today, so SmartScreen will warn).
- **Persistent engine** - keep the model resident (whisper.cpp server mode or a long-lived process) to cut per-dictation latency from "model load + decode" to "decode".
- **Start with Windows** - optional tray setting.
- **Model manager** - show installed models and offer `base.en` / `small.en` / others from the Settings tab instead of `npm run setup`.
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
