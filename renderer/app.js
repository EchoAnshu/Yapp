(function () {
  'use strict';

  const api = window.yapp;
  const $ = (id) => document.getElementById(id);

  const LANG_LABELS = [
    ['en', 'English'],
    ['hinglish', 'Hinglish (Hindi + English)'],
    ['auto', 'Auto-detect'],
    ['es', 'Spanish'],
    ['fr', 'French'],
    ['de', 'German'],
    ['it', 'Italian'],
    ['pt', 'Portuguese'],
    ['nl', 'Dutch'],
    ['ru', 'Russian'],
    ['hi', 'Hindi'],
    ['ja', 'Japanese'],
    ['ko', 'Korean'],
    ['zh', 'Chinese']
  ];

  const PAIR_DEFS = {
    dictionary: {
      keys: ['from', 'to'],
      labels: ['Heard as', 'Write as'],
      placeholders: ['Heard as… e.g. “yap”', 'Write as… e.g. “Yapp”'],
      max: [80, 400]
    },
    snippets: {
      keys: ['trigger', 'text'],
      labels: ['Trigger', 'Text'],
      placeholders: ['Trigger… e.g. “my email”', 'Text to insert…'],
      max: [80, 2000]
    }
  };

  const STYLE_OPTIONS = [
    ['clean', 'Clean'],
    ['email', 'Email'],
    ['chat', 'Chat'],
    ['notes', 'Notes'],
    ['prompt', 'AI prompt'],
    ['developer', 'Developer'],
    ['raw', 'Raw']
  ];

  const KEY_TARGETS = {
    talk: {
      capture: 'keys-capture',
      chord: 'keys-chord',
      change: 'keys-change',
      hint: 'keys-hint',
      setting: 'holdKeys',
      defaultHint: 'Click Change, hold the keys you want, then let go. Esc cancels.',
      captureHint: 'Hold the keys you want, then let go. Esc cancels.'
    },
    command: {
      capture: 'cmd-keys-capture',
      chord: 'cmd-keys-chord',
      change: 'cmd-keys-change',
      hint: 'cmd-keys-hint',
      setting: 'commandKeys',
      defaultHint: 'Select text in any app, press this shortcut, then say what to do with it. Falls back to your last dictation.',
      captureHint: 'Hold a modifier plus one key (for example Ctrl + Shift + M), then let go. Esc cancels.'
    }
  };

  const LIVE_PHASES = ['starting', 'recording', 'locked', 'stopping'];
  const BARS = 36;

  const app = {
    status: null,
    data: null,
    last: null,
    version: '',
    dataFile: '',
    mics: [],
    tab: 'studio',
    wordsDirty: false,
    drafts: { dictionary: [], snippets: [] },
    appRules: [],
    appRulesDirty: false,
    historyQuery: '',
    clearArmed: false,
    clearTimer: 0,
    capturing: false,
    capturingTarget: '',
    captureCodes: [],
    pressed: new Set(),
    phaseSince: 0,
    ticker: 0,
    levels: new Float32Array(BARS),
    meterRaf: 0
  };

  /* ---------- small helpers ---------- */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function isLivePhase(phase) {
    return LIVE_PHASES.includes(phase);
  }

  function basename(file) {
    return String(file || '').split(/[\\/]/).pop();
  }

  function formatTime(t) {
    const d = new Date(t);
    const now = new Date();
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return time;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + time;
  }

  function formatMinutes(min) {
    if (min >= 60) {
      const h = Math.floor(min / 60);
      const m = Math.round(min % 60);
      return h + 'h ' + String(m).padStart(2, '0') + 'm';
    }
    if (min >= 1) return Math.round(min) + 'm';
    if (min > 0.05) return '<1m';
    return '0m';
  }

  function flash(button, label) {
    if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
    button.textContent = label;
    window.clearTimeout(Number(button.dataset.flashTimer || 0));
    button.dataset.flashTimer = String(window.setTimeout(() => {
      button.textContent = button.dataset.originalLabel;
    }, 1300));
  }

  function setChord(container, names) {
    container.textContent = '';
    if (!names || !names.length) {
      container.textContent = '—';
      return;
    }
    names.forEach((name, index) => {
      if (index > 0) container.append(el('span', 'chip-plus', '+'));
      container.append(el('span', 'chip', name));
    });
  }

  /* ---------- theme ---------- */

  function effectiveTheme() {
    const theme = app.data ? app.data.settings.theme : 'light';
    if (theme === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return theme;
  }

  function applyTheme() {
    const theme = app.data ? app.data.settings.theme : 'light';
    document.documentElement.dataset.theme = effectiveTheme();
    document.querySelectorAll('#theme-seg button').forEach((btn) => {
      const on = btn.dataset.theme === theme;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    startMeter();
  }

  /* ---------- tabs ---------- */

  function setTab(tab) {
    app.tab = tab;
    document.querySelectorAll('.tab').forEach((btn) => {
      const on = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.view').forEach((view) => {
      const on = view.id === 'view-' + tab;
      view.classList.toggle('is-active', on);
      view.hidden = !on;
    });
    startMeter();
  }

  function bindTabs() {
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.tab));
    });
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.goto));
    });
  }

  /* ---------- status, pad, chord ---------- */

  function styleLabel(style) {
    const found = STYLE_OPTIONS.find((item) => item[0] === style);
    return found ? found[1] : 'Clean';
  }

  function renderCommandHint() {
    const def = KEY_TARGETS.command;
    const hint = $(def.hint);
    if (!hint || !app.data) return;
    if (app.capturing && app.capturingTarget === 'command') return;
    if (!app.data.commandChordNames || !app.data.commandChordNames.length) {
      hint.textContent = 'No command shortcut set — choose a modifier plus one key that does not contain your talk keys.';
      hint.classList.add('is-bad');
      return;
    }
    if (app.status && app.status.commandShortcutOk === false) {
      hint.textContent = 'This shortcut could not be registered — choose another combination. ' + def.defaultHint;
      hint.classList.add('is-bad');
      return;
    }
    hint.textContent = def.defaultHint;
    hint.classList.remove('is-bad');
  }

  function renderChord() {
    if (!app.data) return;
    const names = app.data.chordNames || [];
    setChord($('studio-chord'), names);
    $('status-key').textContent = names.join(' + ');
    for (const target of Object.keys(KEY_TARGETS)) {
      const def = KEY_TARGETS[target];
      if (app.capturing && app.capturingTarget === target) continue;
      setChord($(def.chord), target === 'command' ? app.data.commandChordNames || [] : names);
    }
    renderCommandHint();
  }

  function renderDetectedApp() {
    const hint = $('detected-app-hint');
    if (!hint || !app.data) return;
    const s = app.status;
    if (!s || !s.detectedApp) {
      hint.textContent = 'Detected app: none yet — use another app once; the last app outside Yapp is remembered.';
      return;
    }
    if (app.data.settings.appStyles) {
      hint.textContent = 'Detected app: ' + s.detectedApp + ' → ' + styleLabel(s.detectedStyle);
    } else {
      hint.textContent = 'Detected app: ' + s.detectedApp + ' (automatic matching is off; manual style: ' + styleLabel(app.data.settings.style) + ')';
    }
  }

  function isCloud(s) {
    return !!(s && s.cloud && s.cloud.mode === 'groq');
  }

  function languageHint(lang) {
    if (lang === 'hinglish') return 'Hindi and English, written in Roman letters.';
    if (lang === 'auto') return 'Auto-detect can return Hindi in Devanagari. Choose Hinglish to always get Roman letters.';
    if (lang === 'hi') return 'Hindi, written in Devanagari. Choose Hinglish for Roman letters.';
    return '';
  }

  function renderStatus() {
    const s = app.status;
    if (!s || !app.data) return;
    const chord = app.data.chordNames.join(' + ');
    let text = 'Ready — hold ' + chord;
    let tone = 'is-ok';

    if (!s.helperReady) {
      text = s.micError || 'Voice helper is not running';
      tone = 'is-warn';
    } else if (!s.hookOk) {
      text = 'Global talk keys unavailable — use the talk pad';
      tone = 'is-warn';
    } else if (!s.engineReady) {
      if (isCloud(s)) {
        text = s.cloud.hasKey
          ? 'Groq key could not be read — re-enter it in Settings'
          : 'Add your Groq API key in Settings to start dictating';
      } else {
        const lang = app.data.settings.language;
        text =
          lang === 'en' || lang === 'auto'
            ? 'Speech engine not found — run "npm run setup"'
            : 'Model for this language is missing — run "npm run setup -- -Model small"';
      }
      tone = 'is-warn';
    } else if (s.phase === 'starting') {
      text = 'Opening microphone…';
      tone = 'is-live';
    } else if (s.phase === 'recording') {
      text = 'Listening — release to finish';
      tone = 'is-live';
    } else if (s.phase === 'locked') {
      text = 'Listening hands-free — tap the keys or the pad to finish';
      tone = 'is-live';
    } else if (s.phase === 'stopping') {
      text = 'Finishing…';
      tone = 'is-live';
    } else if (s.phase === 'processing') {
      text = s.queued > 1 ? 'Transcribing — ' + s.queued + ' in queue…' : 'Transcribing…';
      tone = 'is-live';
    } else if (s.lastError) {
      text = 'Ready — ' + s.lastError;
      tone = 'is-warn';
    }

    $('status-dot').className = 'dot ' + tone;
    $('status-text').textContent = text;
    if (s.phase === 'recording' || s.phase === 'locked') resetMeter();
    renderStudio(s);
    renderDetectedApp();
    renderCommandHint();
  }

  function renderStudio(s) {
    const pad = $('talk-pad');
    const phase = s.phase;
    pad.classList.toggle('is-recording', phase === 'recording');
    pad.classList.toggle('is-locked', phase === 'locked');
    pad.classList.toggle('is-busy', phase === 'starting' || phase === 'stopping' || phase === 'processing');
    pad.disabled = !s.helperReady || !s.engineReady;
    const cloud = isCloud(s);

    let label = 'Tap to talk';
    let note = cloud
      ? 'Hold your talk keys anywhere, or click the pad for a floating quick dictation. Recordings are sent to Groq for transcription.'
      : 'Hold your talk keys anywhere, or click the pad for a floating quick dictation. Everything stays on this computer.';
    if (!s.helperReady) {
      label = 'Offline';
      note = 'The voice helper is not running. Restart Yapp, or run "npm run build:helper" if this is a fresh checkout.';
    } else if (!s.engineReady && cloud) {
      label = 'Add key';
      note = s.cloud.hasKey
        ? 'Groq cloud is selected, but the saved key cannot be read. Re-enter it under Settings → Transcription engine.'
        : 'Groq cloud is selected. Add your Groq API key under Settings → Transcription engine to start dictating.';
    } else if (!s.engineReady) {
      label = 'Setup needed';
      note = 'No speech engine was found. Run "npm run setup" once to download the local whisper engine and model.';
    } else if (phase === 'starting') {
      label = 'Opening…';
      note = 'Getting the microphone ready.';
    } else if (phase === 'recording') {
      label = 'Listening';
      note = 'Let go of the keys to finish. Press Esc to throw this one away.';
    } else if (phase === 'locked') {
      label = 'Hands-free';
      note = 'Keep talking. Tap the talk keys or the pad to finish; Esc throws it away.';
    } else if (phase === 'stopping') {
      label = 'Finishing…';
      note = 'Saving the last words of the recording.';
    } else if (phase === 'processing') {
      label = 'Writing…';
      note = cloud
        ? (s.queued > 1 ? s.queued + ' recordings in the queue, sent to Groq for transcription.' : 'Transcribing with Groq. Almost there.')
        : (s.queued > 1 ? s.queued + ' recordings in the queue, transcribed on this computer.' : 'Transcribing on this computer. Almost there.');
    }

    $('pad-label').textContent = label;
    $('pad-note').textContent = note;
    $('studio-eyebrow').textContent = cloud ? 'Groq cloud voice typing' : 'Local voice typing';
    const hint = $('studio-hint');
    if (!s.helperReady || !s.engineReady) {
      hint.textContent = note;
    } else if (!s.hookOk) {
      hint.textContent = cloud
        ? 'Global talk keys are unavailable on this system, so use the talk pad instead. Recordings are still sent to Groq for transcription.'
        : 'Global talk keys are unavailable on this system, so use the talk pad instead. Everything still runs on this computer.';
    } else {
      hint.textContent = cloud
        ? 'Hold your talk keys, speak normally, then let go. Or click the pad for a floating popup that steps aside and pastes into your active app. Voice is transcribed by Groq.'
        : 'Hold your talk keys, speak normally, then let go. Or click the pad for a floating popup that steps aside and pastes into your active app. Everything runs on this computer.';
    }
    renderChord();
    $('studio-lang-hint').textContent = languageHint(app.data ? app.data.settings.language : '');
  }

  function renderPadTime() {
    const phase = app.status ? app.status.phase : 'idle';
    const active = phase === 'recording' || phase === 'locked' || phase === 'stopping';
    const node = $('pad-time');
    if (!active || !app.phaseSince) {
      node.textContent = '';
      return;
    }
    const secs = Math.max(0, Math.floor((Date.now() - app.phaseSince) / 1000));
    node.textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
  }

  function resetMeter() {
    app.levels.fill(0);
    startMeter();
  }

  function ensureTicker() {
    const phase = app.status ? app.status.phase : 'idle';
    const active = phase === 'recording' || phase === 'locked' || phase === 'stopping';
    if (active && !app.ticker) app.ticker = window.setInterval(renderPadTime, 200);
    if (!active && app.ticker) {
      window.clearInterval(app.ticker);
      app.ticker = 0;
    }
  }

  function onStatus(status) {
    const prev = app.status ? app.status.phase : 'idle';
    app.status = status;
    if ((status.phase === 'recording' || status.phase === 'locked') && prev !== 'recording' && prev !== 'locked') {
      app.phaseSince = Date.now();
    }
    renderStatus();
    renderSettingsSystem();
    renderPadTime();
    ensureTicker();
    if (isLivePhase(status.phase) || status.phase === 'processing') startMeter();
  }

  /* ---------- level meter ---------- */

  function onLevel(value) {
    app.levels.copyWithin(0, 1);
    app.levels[BARS - 1] = Math.max(0, Math.min(1, Number(value) || 0));
    startMeter();
  }

  function startMeter() {
    if (!app.meterRaf) app.meterRaf = window.requestAnimationFrame(drawMeter);
  }

  function drawMeter() {
    app.meterRaf = 0;
    const canvas = $('meter');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const styles = getComputedStyle(document.documentElement);
    const accent = (styles.getPropertyValue('--accent') || '#c9431a').trim();
    const line = (styles.getPropertyValue('--line-strong') || '#cfc0a6').trim();

    const barW = 10;
    const gap = 10;
    let alive = false;
    for (let i = 0; i < BARS; i++) {
      const level = app.levels[i];
      const h = Math.max(6, 6 + Math.pow(level, 0.65) * (H - 16));
      ctx.globalAlpha = level > 0.02 ? 0.95 : 0.6;
      ctx.fillStyle = level > 0.02 ? accent : line;
      ctx.beginPath();
      ctx.roundRect(5 + i * (barW + gap), (H - h) / 2, barW, h, 5);
      ctx.fill();
      app.levels[i] = level * 0.9;
      if (app.levels[i] > 0.004) alive = true;
    }
    ctx.globalAlpha = 1;

    const phase = app.status ? app.status.phase : 'idle';
    if (alive || isLivePhase(phase)) app.meterRaf = window.requestAnimationFrame(drawMeter);
  }

  /* ---------- last dictation ---------- */

  function renderLast() {
    const text = $('last-text');
    const badge = $('last-badge');
    const meta = $('last-meta');
    const copy = $('last-copy');
    const last = app.last;
    if (!last || !last.entry) {
      text.textContent = 'Nothing yet. Your next dictation will show up here.';
      text.classList.add('is-empty');
      badge.textContent = '';
      meta.textContent = '';
      copy.disabled = true;
      return;
    }
    const entry = last.entry;
    const shown = entry.out || entry.raw;
    text.textContent = shown || '(no text)';
    text.classList.remove('is-empty');
    badge.textContent = (entry.mode === 'raw' ? 'Raw' : entry.mode === 'command' ? 'Command' : 'Clean') + ' · ' + (last.autoPasted ? 'pasted' : 'copied');
    meta.textContent = [formatTime(entry.t), entry.words + ' words', entry.secs + 's'].join(' · ');
    copy.disabled = !shown;
  }

  function onResult(payload) {
    app.last = payload;
    renderLast();
  }

  /* ---------- history ---------- */

  function renderHistory() {
    const stats = app.data.stats;
    $('stat-words').textContent = String(stats.wordsToday);
    $('stat-dictations').textContent = String(stats.dictationsToday);
    $('stat-wpm').textContent = String(stats.avgWpm);
    $('stat-saved').textContent = formatMinutes(stats.savedMinutes);
    const clearBtn = $('history-clear');
    if (!app.data.history.length) {
      disarmClear();
      clearBtn.disabled = true;
    } else {
      clearBtn.disabled = false;
    }
    renderHistoryList();
  }

  function renderHistoryList() {
    const list = $('history-list');
    const empty = $('history-empty');
    const query = app.historyQuery.trim().toLowerCase();
    const all = app.data.history;
    const entries = all.filter((entry) => !query || entry.out.toLowerCase().includes(query) || entry.raw.toLowerCase().includes(query));
    list.textContent = '';
    for (const entry of entries) list.append(historyRow(entry));
    empty.hidden = entries.length > 0;
    empty.textContent = all.length === 0
      ? 'No dictations yet. They will land here and never leave this computer.'
      : 'Nothing matches “' + app.historyQuery.trim() + '”.';
  }

  function historyRow(entry) {
    const item = el('li', 'history-item');
    const main = el('div', 'history-main');
    const text = el('p', 'history-text', entry.out || entry.raw);
    const modeLabel = entry.mode === 'raw' ? 'raw' : entry.mode === 'command' ? 'command' : 'cleaned';
    const meta = el('span', 'history-meta muted small',
      [formatTime(entry.t), entry.words + ' words', entry.secs + 's', modeLabel].join(' · '));
    main.append(text, meta);

    const actions = el('div', 'history-actions');
    const copy = el('button', 'btn btn-ghost small-btn', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      const ok = await api.copyHistory(entry.id);
      if (ok) flash(copy, 'Copied');
    });
    const remove = el('button', 'btn btn-ghost small-btn', 'Delete');
    remove.type = 'button';
    remove.addEventListener('click', () => { void api.deleteHistory(entry.id); });
    actions.append(copy, remove);

    item.append(main, actions);
    return item;
  }

  function disarmClear() {
    app.clearArmed = false;
    window.clearTimeout(app.clearTimer);
    $('history-clear').textContent = 'Clear all';
  }

  function bindHistory() {
    $('history-search').addEventListener('input', (event) => {
      app.historyQuery = event.target.value;
      if (app.data) renderHistoryList();
    });
    $('history-clear').addEventListener('click', () => {
      if (!app.data || !app.data.history.length) return;
      const btn = $('history-clear');
      if (!app.clearArmed) {
        app.clearArmed = true;
        btn.textContent = 'Click again to clear';
        app.clearTimer = window.setTimeout(disarmClear, 3000);
        return;
      }
      disarmClear();
      void api.clearHistory();
    });
  }

  /* ---------- words: dictionary, snippets, preview ---------- */

  function updateWordsNote() {
    $('words-note').textContent = app.wordsDirty ? 'Unsaved changes' : '';
  }

  function markWordsDirty() {
    app.wordsDirty = true;
    updateWordsNote();
  }

  function resetDrafts() {
    app.drafts.dictionary = app.data.dictionary.map((item) => ({ from: item.from, to: item.to }));
    app.drafts.snippets = app.data.snippets.map((item) => ({ trigger: item.trigger, text: item.text }));
    app.wordsDirty = false;
    updateWordsNote();
    renderPairRows('dictionary');
    renderPairRows('snippets');
  }

  function renderPairRows(kind) {
    const def = PAIR_DEFS[kind];
    const container = $(kind + '-rows');
    container.textContent = '';
    app.drafts[kind].forEach((item, index) => {
      const row = el('div', 'pair-row');
      def.keys.forEach((key, col) => {
        if (col === 1) row.append(el('span', 'pair-arrow', '→'));
        const area = kind === 'snippets' && key === 'text';
        const field = el(area ? 'textarea' : 'input', 'input' + (area ? ' pair-area' : ''));
        if (area) field.rows = 1;
        else field.type = 'text';
        field.placeholder = def.placeholders[col];
        field.maxLength = def.max[col];
        field.value = item[key] || '';
        field.setAttribute('aria-label', kind + ' ' + def.labels[col]);
        field.addEventListener('input', () => {
          app.drafts[kind][index][key] = field.value;
          markWordsDirty();
        });
        row.append(field);
      });
      const remove = el('button', 'row-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + kind + ' row');
      remove.addEventListener('click', () => {
        app.drafts[kind].splice(index, 1);
        markWordsDirty();
        renderPairRows(kind);
      });
      row.append(remove);
      container.append(row);
    });
  }

  function addRow(kind) {
    app.drafts[kind].push(kind === 'dictionary' ? { from: '', to: '' } : { trigger: '', text: '' });
    markWordsDirty();
    renderPairRows(kind);
    const lastRow = $(kind + '-rows').lastElementChild;
    if (lastRow) {
      const first = lastRow.querySelector('input, textarea');
      if (first) first.focus();
    }
  }

  async function saveWords() {
    const dictionary = app.drafts.dictionary
      .filter((item) => item.from.trim() && item.to.trim())
      .map((item) => ({ from: item.from, to: item.to }));
    const snippets = app.drafts.snippets
      .filter((item) => item.trigger.trim() && item.text.trim())
      .map((item) => ({ trigger: item.trigger, text: item.text }));
    await api.setDictionary(dictionary);
    await api.setSnippets(snippets);
    app.wordsDirty = false;
    if (app.data) resetDrafts();
    flash($('words-save'), 'Saved');
  }

  async function runPreview() {
    const text = $('preview-in').value;
    const out = $('preview-out');
    const enterHint = $('preview-enter');
    if (!text.trim()) {
      out.textContent = 'Type something first.';
      out.classList.add('is-empty');
      enterHint.hidden = true;
      return;
    }
    const res = await api.previewCleanup(text);
    out.textContent = res.text || '(nothing left after clean-up)';
    out.classList.toggle('is-empty', !res.text);
    enterHint.hidden = !res.enter;
  }

  function bindWords() {
    $('dictionary-add').addEventListener('click', () => addRow('dictionary'));
    $('snippets-add').addEventListener('click', () => addRow('snippets'));
    $('words-save').addEventListener('click', () => { void saveWords(); });
    $('preview-run').addEventListener('click', () => { void runPreview(); });
    $('preview-in').addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void runPreview();
      }
    });
  }

  /* ---------- settings ---------- */

  function renderMicOptions() {
    const sel = $('mic-select');
    const current = app.data ? app.data.settings.micName || '' : '';
    sel.textContent = '';
    const def = el('option', null, 'System default microphone');
    def.value = '';
    sel.append(def);
    for (const mic of app.mics) {
      const opt = el('option', null, mic.name || 'Microphone ' + mic.index);
      opt.value = mic.name;
      sel.append(opt);
    }
    if (current && !app.mics.some((mic) => mic.name === current)) {
      const missing = el('option', null, current + ' (not connected)');
      missing.value = current;
      sel.append(missing);
    }
    sel.value = current;
  }

  function populateLanguages() {
    for (const id of ['lang-select', 'studio-lang']) {
      const sel = $(id);
      sel.textContent = '';
      for (const [value, label] of LANG_LABELS) {
        const opt = el('option', null, label);
        opt.value = value;
        sel.append(opt);
      }
    }
  }

  function updateAppRulesNote() {
    const note = $('app-rules-note');
    if (note) note.textContent = app.appRulesDirty ? 'Unsaved rules' : '';
  }

  function markAppRulesDirty() {
    app.appRulesDirty = true;
    updateAppRulesNote();
  }

  function resetAppRules() {
    const list = app.data && Array.isArray(app.data.settings.appOverrides) ? app.data.settings.appOverrides : [];
    app.appRules = list.map((rule) => ({ app: rule.app || '', style: rule.style || 'clean' }));
    app.appRulesDirty = false;
    updateAppRulesNote();
  }

  function renderAppRules() {
    const container = $('app-style-rows');
    if (!container) return;
    container.textContent = '';
    app.appRules.forEach((rule, index) => {
      const row = el('div', 'app-rule-row');
      const field = el('input', 'input');
      field.type = 'text';
      field.maxLength = 80;
      field.placeholder = 'whatsapp.exe or ChatGPT';
      field.value = rule.app || '';
      field.setAttribute('aria-label', 'App name or window title');
      field.addEventListener('input', () => {
        app.appRules[index].app = field.value;
        markAppRulesDirty();
      });
      const select = el('select', 'input select');
      select.setAttribute('aria-label', 'Style for this app');
      for (const [value, label] of STYLE_OPTIONS) {
        const opt = el('option', null, label);
        opt.value = value;
        select.append(opt);
      }
      select.value = STYLE_OPTIONS.some((item) => item[0] === rule.style) ? rule.style : 'clean';
      select.addEventListener('change', () => {
        app.appRules[index].style = select.value;
        markAppRulesDirty();
      });
      const remove = el('button', 'row-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove app rule');
      remove.addEventListener('click', () => {
        app.appRules.splice(index, 1);
        markAppRulesDirty();
        renderAppRules();
      });
      row.append(field, select, remove);
      container.append(row);
    });
    updateAppRulesNote();
  }

  function addAppRule() {
    const manual = app.data ? app.data.settings.style : 'clean';
    app.appRules.push({ app: '', style: manual === 'raw' ? 'clean' : manual || 'clean' });
    markAppRulesDirty();
    renderAppRules();
    const row = $('app-style-rows').lastElementChild;
    if (row) {
      const first = row.querySelector('input');
      if (first) first.focus();
    }
  }

  async function saveAppRules() {
    const rules = app.appRules
      .filter((rule) => rule.app.trim() && rule.style)
      .map((rule) => ({ app: rule.app.trim(), style: rule.style }));
    app.appRulesDirty = false;
    updateAppRulesNote();
    const saved = await api.setSettings({ appOverrides: rules });
    if (app.data) {
      const list = saved && Array.isArray(saved.appOverrides) ? saved.appOverrides : rules;
      app.appRules = list.map((rule) => ({ app: rule.app || '', style: rule.style || 'clean' }));
      app.appRulesDirty = false;
      updateAppRulesNote();
      renderAppRules();
    }
    flash($('app-style-save'), 'Saved');
  }

  function renderSettings() {
    const s = app.data.settings;
    $('set-handsfree').checked = s.handsFree;
    $('set-autopaste').checked = s.autoPaste;
    $('set-startup').checked = s.startWithWindows;
    $('set-cleanup').checked = s.cleanup;
    $('set-fillers').checked = s.fillers;
    $('set-commands').checked = s.commands;
    $('set-capitalize').checked = s.capitalize;
    $('set-smartlist').checked = s.smartList !== false;
    $('set-appstyles').checked = !!s.appStyles;
    for (const id of ['toggle-fillers', 'toggle-commands', 'toggle-capitalize', 'toggle-smartlist', 'toggle-appstyles']) {
      $(id).classList.toggle('is-disabled', !s.cleanup);
    }
    for (const id of ['set-fillers', 'set-commands', 'set-capitalize', 'set-smartlist', 'set-appstyles']) {
      $(id).disabled = !s.cleanup;
    }
    $('style').value = STYLE_OPTIONS.some((item) => item[0] === s.style) ? s.style : 'clean';
    $('style').disabled = !s.cleanup;
    renderAppRules();
    renderMicOptions();
    $('lang-select').value = s.language;
    $('studio-lang').value = s.language;
    $('hinglish-output').value = s.hinglishOutput || 'english';
    $('hinglish-output-field').hidden = s.language !== 'hinglish';
    $('lang-hint').textContent = languageHint(s.language);
    renderChord();
    renderDetectedApp();
  }

  function renderEngineCard() {
    if (!app.data || !app.status) return;
    const settings = app.data.settings;
    const cloud = settings.engine === 'groq';
    document.querySelectorAll('#engine-seg button').forEach((btn) => {
      const on = btn.dataset.engine === settings.engine;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('engine-hint').textContent = cloud
      ? 'Groq cloud transcribes with ' + settings.groqModel + ', which handles Hindi, English and Hinglish far better than the small local model. Needs an internet connection and an API key; every language works.'
      : 'Local transcription runs whisper.cpp on this computer and nothing is uploaded. Hinglish on the local engine works best with the multilingual model (npm run setup -- -Model small).';
    $('groq-box').hidden = !cloud;
    $('groq-model').value = settings.groqModel;
    const hasKey = !!(app.status.cloud && app.status.cloud.hasKey);
    $('groq-clear').disabled = !hasKey;
    $('groq-key').placeholder = hasKey ? 'Key saved (hidden) — paste a new key to replace' : 'gsk_…';
    if (hasKey) {
      $('groq-key-hint').textContent = 'A Groq API key is saved, encrypted on this computer. Paste a new key to replace it.';
    } else {
      $('groq-key-hint').textContent = 'No key saved yet. Create one at console.groq.com/keys and paste it here.';
    }
    $('groq-key-hint').classList.toggle('is-bad', cloud && !hasKey);
  }

  function renderSettingsSystem() {
    const s = app.status;
    if (!s) return;
    const engine = $('sys-engine');
    if (isCloud(s)) {
      if (s.engineReady) {
        engine.textContent = 'Ready · Groq cloud · ' + (s.cloud.model || 'whisper-large-v3') + ' · key saved';
      } else {
        engine.textContent = s.cloud.hasKey
          ? 'Groq cloud · saved key could not be read. Re-enter it under Transcription engine.'
          : 'Groq cloud · API key needed. Add it under Transcription engine.';
      }
    } else if (s.engineReady) {
      const warm = s.engine.server && s.engine.server.ready ? ' · warm' : '';
      engine.textContent = 'Ready · ' + basename(s.engine.modelPath) + warm;
    } else if (!s.engine.cliPath) {
      engine.textContent = 'Engine not found. Run "npm run setup" in the project folder.';
    } else {
      const lang = app.data ? app.data.settings.language : 'en';
      engine.textContent =
        lang === 'en' || lang === 'auto'
          ? 'Model not found. Run "npm run setup" in the project folder.'
          : 'Model for ' + lang + ' not installed. Run "npm run setup -- -Model small".';
    }
    renderEngineCard();
    const helper = $('sys-helper');
    if (!s.helperReady) helper.textContent = s.micError || 'Not running';
    else helper.textContent = s.hookOk ? 'Running · global talk keys active' : 'Running · global talk keys unavailable';
    $('sys-data').textContent = app.dataFile || '';
    $('about-line').textContent = 'Yapp v' + app.version + ' · MIT License';
  }

  async function refreshMics() {
    try {
      const list = await api.listMics();
      app.mics = Array.isArray(list) ? list : [];
      if (app.data) renderMicOptions();
    } catch {
      // helper offline; options stay as they are
    }
  }

  function onMics(list) {
    app.mics = Array.isArray(list) ? list : [];
    if (app.data) renderMicOptions();
  }

  async function startKeyCapture(target) {
    if (app.capturing || !KEY_TARGETS[target]) return;
    const def = KEY_TARGETS[target];
    app.capturing = true;
    app.capturingTarget = target;
    app.captureCodes = [];
    app.pressed = new Set();
    await api.captureKeys(true);
    if (!app.capturing || app.capturingTarget !== target) return;
    $(def.capture).classList.add('is-capturing');
    $(def.change).textContent = 'Cancel';
    $(def.hint).classList.remove('is-bad');
    $(def.hint).textContent = def.captureHint;
    $(def.chord).textContent = 'Press your keys…';
  }

  async function checkCapturedKeys(target, codes) {
    return target === 'command' ? api.checkCommandKeys(codes) : api.checkKeys(codes);
  }

  async function showCapturePreview() {
    const target = app.capturingTarget;
    if (!app.capturing || !KEY_TARGETS[target]) return;
    const def = KEY_TARGETS[target];
    const res = await checkCapturedKeys(target, app.captureCodes);
    if (!app.capturing || app.capturingTarget !== target) return;
    if (res.valid) setChord($(def.chord), res.names);
    else $(def.chord).textContent = 'Those keys cannot be used';
  }

  async function finishKeyCapture() {
    const target = app.capturingTarget;
    if (!app.capturing || !KEY_TARGETS[target]) return;
    const def = KEY_TARGETS[target];
    const res = await checkCapturedKeys(target, app.captureCodes);
    if (!app.capturing || app.capturingTarget !== target) return;
    if (!res.valid) {
      app.captureCodes = [];
      app.pressed = new Set();
      $(def.chord).textContent = 'Try other keys…';
      $(def.hint).textContent =
        target === 'command'
          ? res.conflict
            ? 'That combination contains your talk keys. Pick a modifier plus one other key.'
            : 'Use a modifier plus one letter, number, F-key or navigation key.'
          : 'That key cannot be used. Try Ctrl, Alt, Shift, Win, a letter, a number or an F-key.';
      $(def.hint).classList.add('is-bad');
      return;
    }
    app.captureCodes = res.codes;
    await endKeyCapture(true);
  }

  async function endKeyCapture(save) {
    if (!app.capturing) return;
    const target = app.capturingTarget;
    const def = KEY_TARGETS[target];
    const codes = app.captureCodes.slice();
    app.capturing = false;
    app.capturingTarget = '';
    app.captureCodes = [];
    app.pressed = new Set();
    await api.captureKeys(false);
    if (!def) return;
    $(def.capture).classList.remove('is-capturing');
    $(def.change).textContent = 'Change shortcut';
    $(def.hint).classList.remove('is-bad');
    $(def.hint).textContent = def.defaultHint;
    if (save && codes.length) await api.setSettings({ [def.setting]: codes });
    if (app.data) renderChord();
    renderCommandHint();
  }

  function onCaptureKeyDown(event) {
    if (!app.capturing) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code === 'Escape') {
      void endKeyCapture(false);
      return;
    }
    if (event.repeat) return;
    app.pressed.add(event.code);
    if (!app.captureCodes.includes(event.code) && app.captureCodes.length < 4) {
      app.captureCodes.push(event.code);
      void showCapturePreview();
    }
  }

  function onCaptureKeyUp(event) {
    if (!app.capturing) return;
    event.preventDefault();
    event.stopPropagation();
    app.pressed.delete(event.code);
    if (app.pressed.size === 0 && app.captureCodes.length > 0) void finishKeyCapture();
  }

  async function saveGroqKey() {
    const input = $('groq-key');
    const res = await api.setGroqKey(input.value);
    if (res && res.ok) {
      input.value = '';
      $('groq-key-hint').classList.remove('is-bad');
      flash($('groq-save'), 'Saved');
    } else {
      $('groq-key-hint').textContent = (res && res.error) || 'Could not save the key.';
      $('groq-key-hint').classList.add('is-bad');
    }
  }

  function bindSettings() {
    $('theme-toggle').addEventListener('click', () => {
      void api.setSettings({ theme: effectiveTheme() === 'dark' ? 'light' : 'dark' });
    });
    for (const target of Object.keys(KEY_TARGETS)) {
      $(KEY_TARGETS[target].change).addEventListener('click', () => {
        if (app.capturing) {
          if (app.capturingTarget === target) void endKeyCapture(false);
        } else {
          void startKeyCapture(target);
        }
      });
    }
    $('style').addEventListener('change', (event) => {
      void api.setSettings({ style: event.target.value });
    });
    $('app-style-add').addEventListener('click', addAppRule);
    $('app-style-save').addEventListener('click', () => { void saveAppRules(); });
    $('mic-select').addEventListener('change', (event) => {
      void api.setSettings({ micName: event.target.value });
    });
    $('mic-refresh').addEventListener('click', () => { void refreshMics(); });
    $('lang-select').addEventListener('change', (event) => {
      void api.setSettings({ language: event.target.value });
    });
    $('studio-lang').addEventListener('change', (event) => {
      void api.setSettings({ language: event.target.value });
    });
    $('hinglish-output').addEventListener('change', (event) => {
      void api.setSettings({ hinglishOutput: event.target.value });
    });

    document.querySelectorAll('#engine-seg button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!app.data || app.data.settings.engine === btn.dataset.engine) return;
        void api.setSettings({ engine: btn.dataset.engine });
      });
    });
    $('groq-model').addEventListener('change', (event) => {
      void api.setSettings({ groqModel: event.target.value });
    });
    $('groq-save').addEventListener('click', () => { void saveGroqKey(); });
    $('groq-key').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void saveGroqKey();
      }
    });
    $('groq-clear').addEventListener('click', async () => {
      const res = await api.clearGroqKey();
      if (res && res.ok) {
        $('groq-key').value = '';
        flash($('groq-clear'), 'Removed');
      }
    });
    $('open-groq').addEventListener('click', () => { void api.openGroqConsole(); });

    const toggles = [
      ['set-handsfree', 'handsFree'],
      ['set-autopaste', 'autoPaste'],
      ['set-startup', 'startWithWindows'],
      ['set-cleanup', 'cleanup'],
      ['set-fillers', 'fillers'],
      ['set-commands', 'commands'],
      ['set-capitalize', 'capitalize'],
      ['set-smartlist', 'smartList'],
      ['set-appstyles', 'appStyles']
    ];
    for (const [id, key] of toggles) {
      $(id).addEventListener('change', (event) => {
        void api.setSettings({ [key]: event.target.checked });
      });
    }

    document.querySelectorAll('#theme-seg button').forEach((btn) => {
      btn.addEventListener('click', () => { void api.setSettings({ theme: btn.dataset.theme }); });
    });

    $('engine-recheck').addEventListener('click', async () => {
      const status = await api.recheckEngine();
      app.status = status;
      renderStatus();
      renderSettingsSystem();
      flash($('engine-recheck'), 'Checked');
    });
    $('open-data').addEventListener('click', () => { void api.openDataFolder(); });
    $('open-repo').addEventListener('click', () => { void api.openRepo(); });
  }

  /* ---------- studio & global wiring ---------- */

  function bindStudio() {
    $('talk-pad').addEventListener('click', () => { void api.toggleDictation(); });
    $('last-copy').addEventListener('click', async () => {
      if (!app.last || !app.last.entry) return;
      const text = app.last.entry.out || app.last.entry.raw;
      if (!text) return;
      const ok = await api.copyText(text);
      if (ok) flash($('last-copy'), 'Copied');
    });
  }

  function renderAll() {
    if (!app.data) return;
    applyTheme();
    renderStatus();
    renderHistory();
    renderSettings();
    renderSettingsSystem();
    renderLast();
  }

  function onData(data) {
    app.data = data;
    if (!app.wordsDirty) resetDrafts();
    if (!app.appRulesDirty) resetAppRules();
    renderAll();
  }

  async function init() {
    bindTabs();
    bindStudio();
    bindHistory();
    bindWords();
    bindSettings();
    populateLanguages();

    const initial = await api.getState();
    app.status = initial.status;
    app.last = initial.last;
    app.version = initial.version;
    app.dataFile = initial.dataFile;
    app.data = initial.data;
    resetDrafts();
    resetAppRules();
    renderAll();

    api.onStatus(onStatus);
    api.onLevel(onLevel);
    api.onResult(onResult);
    api.onData(onData);
    api.onMics(onMics);

    document.addEventListener('keydown', onCaptureKeyDown, true);
    document.addEventListener('keyup', onCaptureKeyUp, true);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    if (media.addEventListener) {
      media.addEventListener('change', () => {
        if (app.data && app.data.settings.theme === 'system') applyTheme();
      });
    }

    void refreshMics();
    api.ready();
  }

  init().catch((err) => {
    const dot = $('status-dot');
    const text = $('status-text');
    if (dot) dot.className = 'dot is-warn';
    if (text) text.textContent = 'Startup error: ' + (err && err.message ? err.message : String(err));
  });
})();
