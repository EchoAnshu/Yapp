# Yapp Independent Build Specification

## Purpose

This document defines an original, build-from-scratch specification for **Yapp**, a Windows voice-writing assistant inspired by the *product category* demonstrated by Voxa (fast global dictation into the active app). It is based only on permitted public product behavior (public README/feature descriptions) and independent design decisions. It does **not** copy Voxa source code, prompts, assets, copywriting, layout, or distinctive UI.

This spec is for a separate development agent implementing a new codebase.

## Product goals

- Fast voice-to-text that inserts cleaned text at the current cursor in any focused app.
- English-first; expandable to Hinglish/Hindi and other languages.
- Reliable global shortcut + floating overlay + background tray operation.
- Low-latency Groq-powered transcription/rewriting with BYOK (no Yapp subscription/backend).
- Simple, maintainable, testable architecture.

## Brand and UX constraints

- Brand: **Yapp**. Tagline direction: "Stop typing. Start yapping." (original).
- Colors: primary accent `#D9FA70` (lime), black/dark neutrals, white/soft gray surfaces. No pink/purple Voxa styling.
- Tone: minimal, clear, calm, technical-confidence.
- Original icon/wordmark/tray art; no reused assets.
- Visual states must be obvious: idle, listening, processing, pasted/copied, error.

## Functional requirements

### 1) Recording and insertion
- Global toggle key (default single key, user-configurable; supports chord as advanced option).
- Modes: push-to-hold (press/hold/release) and toggle/hands-free (tap to start, tap to stop).
- Cancel: `Esc` or overlay cancel.
- Auto-stop on silence after speech detected (configurable timeout) to avoid manual stop.
- Capture microphone audio (16 kHz mono WAV/PCM) with low startup latency.
- After stop: transcribe, clean/transform, insert into focused app.
- Insertion: copy text to clipboard, send paste keystroke to the previously focused target, restore clipboard optionally (configurable; default off for simplicity). Fallback: clipboard-only with clear status.
- Prevent empty/noise insertions (minimum duration/energy gate).

### 2) Groq integration (BYOK)
- User supplies Groq API key in Settings; stored encrypted with OS-backed secret storage (Windows DPAPI via Electron safeStorage). Never logged, never sent to renderer except masked status.
- Speech-to-text: Groq Whisper endpoint/model (default `whisper-large-v3-turbo` for speed, option `whisper-large-v3` for accuracy).
- Text intelligence: Groq LLM endpoint/model for optional semantic tasks (backtrack resolution, smart list structuring, Hinglish->English meaning conversion, command mode, style rewrites). Use one request per recording when possible.
- Handle 401/403/429/413/5xx/timeouts/network loss with actionable, non-secret messages.
- No account system, no Yapp server, no telemetry.

### 3) Language
- English-first: all features on.
- Hinglish: accurate mixed Hindi+English recognition; output preference: English meaning (default) or Roman Hinglish.
- Expandable languages: language selector + per-language prompt/profile; features degrade gracefully.

### 4) Intelligent backtracking
- Detect corrections: "actually", "no wait", "I mean", "scratch that", "change X to Y", Hinglish equivalents ("nahi", "mera matlab", "uski jagah", "rehne do").
- Replace the targeted phrase/sentence segment; remove correction instruction.
- Do not treat negation as correction ("I don't want coffee").
- Preserve code/URLs/names/numbers when uncertain; prefer no-op over wrong edit.

### 5) Smart listing
- Detect spoken sequences ("one/first/next/finally", "ek/do/teen", "pehla/dusra") and format numbered/bullet/checklist.
- Do not convert ordinary numbers (prices, dates, "2 eggs and 3 milk") into lists.

### 6) Voice commands (deterministic, local)
- new line/new paragraph/tab, punctuation commands, delete last word/sentence, undo last insertion/edit, stop/cancel.
- Execute only on unambiguous command tokens; otherwise treat as dictation.
- Distinguish "new line" from "press enter" (submit) by explicit command.

### 7) AI command mode
- Separate shortcut opens command capture for selected text or last transcript.
- Instruction examples: make formal/casual/shorter, fix grammar, summarize, to email/prompt.
- Never include instruction in output; never send unrelated clipboard/app data.

### 8) Context-aware writing styles
- Profiles: Default, Email, Chat, Notes, AI Prompt, Developer, Raw.
- Auto-detect active app (process name/window title) via local OS APIs; map to profile; user can override per-app.
- Style changes tone/format only; never invent facts.

### 9) Intelligent dictionary
- Layers: built-in pack (tech/product/Indian/slang/acronyms) as editable data file; user dictionary (from->to, aliases, case); adaptive suggestions from repeated manual corrections (user-approved).
- Apply deterministic replacements locally; use dictionary terms as STT prompt hints (bounded).
- Protect URLs/code/identifiers.

### 10) Voice-activated snippets
- Explicit trigger phrases expand to stored multiline text/markdown/templates.
- Local expansion, exact insertion, no AI rewrite.
- Manager: add/edit/delete/enable/search/import/export.

## Architecture (independent)

### Process/model (Electron, but modular)
- **Main process**: app lifecycle, single-instance lock, tray, global shortcuts, windows, settings/store, Groq calls, pipeline orchestration, text insertion.
- **Renderer (main window)**: settings/history/dictionary/snippets UI; no secrets.
- **Overlay renderer**: tiny always-on-top status bar; no secrets.
- **Preloads**: minimal contextBridge APIs; sender-validated IPC channels.
- **Native helper (Windows, small .NET/C# or C++)**: low-level global key hook, mic capture, paste keystroke, active-window process/title query. Communicates with main via stdin/stdout line protocol. (Isolates Win32 details; keeps Node main clean.)

Alternative acceptable: Node-only with a vetted keyhook/paste library, but helper is preferred for latency/control.

### Modules
- `main` (bootstrap/window/tray), `shortcuts` (hook state), `recording` (state machine), `audio` (wav/levels), `stt-groq` (transcription), `nlp` (local rules + optional Groq text), `dictionary`, `snippets`, `styles`, `insertion`, `store` (encrypted key + settings), `ipc`.
- All text transforms are pure functions with unit tests.

### Data
- JSON store in userData: settings, dictionary, snippets, history metadata. Audio temp files deleted after processing unless debug-keep enabled.
- API key stored separately/encrypted; never in JSON plaintext.

## Recording workflow (state machine)

States: `idle -> arming -> recording -> stopping -> processing -> idle` (+ `error/canceled`).

1. Shortcut down/tap detected by hook -> `arming` (create temp WAV, start capture).
2. Hook confirms capture started / first audio frame -> `recording` (overlay shows timer/level; main window hidden for quick mode).
3. Stop trigger: key release (hold mode), second tap (toggle), silence auto-stop, overlay Stop, or max duration.
4. `stopping`: finalize WAV; discard if too short/silent.
5. `processing`: STT -> local normalize (dictionary/snippets/commands/backtrack/list) -> optional single Groq text pass (semantic/style/translation) -> final text.
6. Insertion: hide overlay, restore focus to target app, paste/clipboard fallback, show result status, return to idle.
7. Any failure: show error overlay/message, preserve raw transcript when available, never crash loop.

## Global shortcuts

- Implement via native low-level keyboard hook for reliable global capture.
- Default: single toggle key (e.g. `F8` or user-chosen) to avoid chord friction; allow chord option.
- Debounce/double-tap window configurable (200-400ms default).
- Swallow key only when bound as talk key; never swallow unrelated keys.
- Handle hook loss/restart gracefully; show status if unavailable.
- "Press Enter" command is an output action, not a global hook.

## Background operation

- Single instance; second launch focuses existing window.
- Tray icon: Open, Start with Windows toggle, Quit.
- Close window hides to tray (unless quitting). Optional Start with Windows uses OS login-item.
- No always-visible main window during dictation; overlay is the live surface.

## Floating overlay

- Frameless, transparent, always-on-top, no taskbar entry, **non-focus-stealing** (`focusable: false` / non-activating window).
- Shows: state, mic level bars, timer, Stop/Cancel (mouse), result/error text.
- Positioned bottom-center of active display work area.
- Auto-hide after success/error; never blocks target app input.

## Application detection and focus management

- Capture target before recording starts: active window handle + process name + title (local only).
- Use process/title rules to choose writing profile (e.g. mail/chat/editor/browser). Browser URL is not required; use title/manual mapping.
- Before paste: ensure target has focus (activate saved handle); if Yapp gained focus, hide/minimize Yapp and wait briefly (150-300ms).
- If focus cannot be restored, fall back to clipboard and notify.
- Send paste via native input synthesis (`Ctrl+V` default; configurable per-app profile for terminals).

## Automatic text insertion

- Primary: write clipboard -> synthesize paste -> report success.
- Fallback: leave clipboard, report "Copied".
- Optional: restore previous clipboard after delay (off by default).
- Support "press enter" as separate synthesized key after paste when requested.
- Never type into secure/unknown contexts without explicit user action; respect auto-paste setting.

## Performance and reliability

- One STT call per recording; at most one LLM call per recording for semantic features; zero LLM calls for simple dictation.
- Bounded prompts; include only relevant dictionary terms.
- Audio gate + VAD/silence timer to reduce wasted calls.
- Timeouts, cancellation, retry only for safe idempotent STT (not duplicate insert).
- Metrics/logs locally (latency, errors) without audio/content secrets.

## Security/privacy

- Least-privilege IPC; validate sender URLs; CSP; contextIsolation/sandbox.
- No remote renderer assets.
- Encrypt API key at rest; redact in errors.
- Clear disclosure: audio/text sent to Groq when cloud features used.

## Testing plan

- Unit: state machine, cleanup/backtrack/list/commands, dictionary/snippets, key parsing, settings sanitization.
- Integration: mock Groq STT/LLM, mock helper protocol, paste decision logic.
- Manual/E2E: Notepad/WhatsApp/browser/editor paste, focus retention, overlay non-focus, silence auto-stop, cancel, no-mic, bad key, rate limit, offline.
- Regression: existing local flow, history, settings persistence.

## Phased delivery

1. Core: hook + recording + Groq STT + paste + overlay + tray.
2. English intelligence: cleanup, backtrack, lists, commands, dictionary, snippets.
3. Styles + command mode + app-aware profiles.
4. Hinglish/English conversion + multilingual expansion.
5. Hardening: perf, error handling, packaging/signing, docs.

## Non-goals / constraints

- No Voxa code/assets/prompts/UI reuse.
- No mandatory account/subscription/backend.
- No always-on cloud processing beyond configured Groq requests.
- No unreliable feature execution when confidence is low (preserve text).
## Permitted reference inspiration (Voxa public repo, abstracted)

Observed only as product/flow inspiration; no code, scripts, prompts, assets, or UI copied.

- **Small privileged shell**: Voxa keeps Electron main small (window/tray + narrow IPC bridge) and puts most logic in UI; a preload exposes limited desktop capabilities. Yapp should keep the same boundary discipline but split logic into testable modules and avoid generic exec/spawn from renderer.
- **End-to-end flow**: global talk key -> record audio -> stop/cancel -> transcribe -> clean/transform -> paste at cursor -> history/usage. Yapp keeps this flow but formalizes it as a state machine with explicit focus capture/restore and cancellation.
- **Windows integration pattern**: Voxa uses Windows-native helpers for global key capture, recording, overlay, and paste. Yapp may use a small native helper too, but with a clean line protocol, testable JS orchestration, and safer secret/config handling.
- **Feature surface**: hold/toggle dictation, cleanup/backtrack/lists/commands, command-mode rewrite, styles, dictionary, snippets, mic choice, usage indicator. Yapp adopts the useful subset, prioritizes English+Hinglish quality, and drops/defers anything that adds complexity without reliability.
- **What Yapp improves**: modular codebase, encrypted API key storage, deterministic local text pipeline first, optional single LLM pass, non-focus-stealing overlay, robust paste fallback, no embedded remote assets, original branding/UI.
