# Roadmap

## 0.4.3 - current

- Quick dictation popup: click the talk pad to start hands-free listening with an always-on-top, non-activating floating bar (live levels, timer, Stop/Cancel); Yapp steps aside, then pastes the cleaned text into the app that has focus
- Start with Windows: opt-in Settings -> System toggle and tray checkbox; signs in quietly to the tray (`--autostart`)
- Code-signing pipeline: `dist:signed` (PFX or installed EV/HSM certificate) and `dist:azure` (Azure Trusted Signing), both with forced signing, plus `verify:sign` and `docs/SIGNING.md`; default `dist` stays unsigned
- Windows packaging via electron-builder: per-user NSIS installer and portable exe, bundling `yapp-helper.exe`, whisper-cli/whisper-server and both models; unsigned for now (SmartScreen warns)
- Hold-to-talk and hands-free dictation with rebindable talk keys
- Local whisper.cpp transcription, multi-threaded, language selection
- Persistent warm whisper-server for fast per-dictation decoding, with CLI fallback
- Optional Groq cloud engine (`whisper-large-v3` / `whisper-large-v3-turbo`) with encrypted API key storage for accurate Hindi/Hinglish
- Hinglish (Hindi + English in Roman letters): explicit Roman-script prompt and Devanagari-to-Latin fallback; Groq recommended, multilingual local model supported
- Spoken-language quick selector on Studio
- Rule-based clean-up: fillers, stutters, backtracks, "scratch that", spoken punctuation, capitalization
- Dictionary (also used as whisper prompt) and snippets with live preview
- Searchable history with stats, copy and delete
- Settings, themes, tray icon, single instance, atomic data store
- Unit tests, smoke test, native helper build script

## Next

- **Sign and publish releases with a real certificate** - the pipeline is ready (`npm run dist:signed` with a PFX or certificate-store EV/HSM cert, or `npm run dist:azure` for Azure Trusted Signing; see `docs/SIGNING.md`), but no certificate or Azure Trusted Signing account is configured yet, so current installers are unsigned and SmartScreen warns.
- **Model manager** - show installed models and offer `base.en` / `small.en` / multilingual `small` / others from the Settings tab instead of `npm run setup`.
- **Hinglish polish (local)** - improve schwa handling and add common loanword spellings to the transliterator; optionally learn corrections from the dictionary. Groq covers accuracy until a bigger local model is practical on CPU.
- **Groq key check** - a "Test key" button that sends a tiny built-in clip so people know the key works before dictating.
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

- Cloud transcription by default, or any upload without an explicit opt-in
- Accounts, sync, or telemetry/analytics
- Mobile apps
- Copying Voxa's code or visual design
