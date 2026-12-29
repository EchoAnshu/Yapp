'use strict';

const api = window.yapp;
const $ = (id) => document.getElementById(id);

const OUTPUT_LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'preserve', label: 'Preserve spoken' },
  { value: 'hinglish', label: 'Roman Hinglish' },
  { value: 'english', label: 'English' }
];

const WRITING_STYLE_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'natural', label: 'Natural' },
  { value: 'casual', label: 'Casual' },
  { value: 'professional', label: 'Professional' },
  { value: 'notes', label: 'Notes' },
  { value: 'prompt', label: 'AI Prompt' },
  { value: 'developer', label: 'Developer' },
  { value: 'raw', label: 'Raw' }
];

const WRITING_STYLE_ALIASES = { clean: 'natural', email: 'professional', chat: 'casual' };

const TAB_META = {
  general: ['General', 'Fast dictation that goes wherever you type.'],
  shortcuts: ['Shortcuts', 'Choose how Yapp starts and stops.'],
  transcription: ['Transcription', 'Speech-to-text engine, language, and microphone.'],
  styles: ['Writing Styles', 'Decide how your words are cleaned and shaped.'],
  dictionary: ['Dictionary', 'Spell names, brands, and jargon your way.'],
  snippets: ['Snippets', 'Short triggers that expand into exact text.'],
  history: ['History', 'Your recent dictations, private to this computer.'],
  about: ['About', 'Small dictation utility for Windows.']
};

const MODIFIER_ORDER = [
  'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight',
  'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'
];
const MODIFIER_SET = new Set(MODIFIER_ORDER);
const KEY_LABELS = {
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  MetaLeft: 'Left Win',
  MetaRight: 'Right Win',
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Num Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  CapsLock: 'Caps Lock',
  PrintScreen: 'Print Screen',
  ScrollLock: 'Scroll Lock',
  Pause: 'Pause',
  ContextMenu: 'Menu'
};
const CAPTURE_ACTIONS = new Set([
  'capture-hold', 'capture-command', 'cancel-capture', 'reset-hold', 'reset-command'
]);
const THEME_MEDIA = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

const app = {
  initialized: false,
  settings: null,
  dictionary: [],
  snippets: [],
  instructions: [],
  history: [],
  stats: {},
  chordNames: [],
  commandChordNames: [],
  languageOptions: [],
  mics: [],
  historyQuery: '',
  activeTab: 'general',
  status: null,
  offline: null,
  pendingSuggestions: null,
  commandPreview: null,
  previewBusy: false,
  undo: null,
  undoTimer: 0,
  version: '',
  captureTarget: '',
  captureHeld: new Set(),
  captureToken: 0,
  captureChecking: false,
  holdWarnings: [],
  noticeDismissed: '',
  dictSaves: 0,
  snippetSaves: 0,
  instructionSaves: 0,
  toastTimer: 0
};

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === '"') return '&quot;';
    return '&#39;';
  });
}

function errorMessage(err) {
  return err && err.message ? err.message : String(err || 'Something went wrong.');
}

function showToast(message, ms) {
  const text = String(message == null ? '' : message).trim();
  if (!text) return;
  const node = $('toast');
  node.textContent = text;
  node.hidden = false;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => { node.hidden = true; }, ms || 2800);
}

function normalizeOutputLanguage(value) {
  return OUTPUT_LANGUAGE_OPTIONS.some((item) => item.value === value) ? value : 'auto';
}

function normalizeWritingStyle(value) {
  if (WRITING_STYLE_OPTIONS.some((item) => item.value === value)) return value;
  return WRITING_STYLE_ALIASES[value] || 'auto';
}

function outputLanguageLabel(value) {
  const code = normalizeOutputLanguage(value);
  const found = OUTPUT_LANGUAGE_OPTIONS.find((item) => item.value === code);
  return found ? found.label : 'Auto';
}

function styleLabel(value) {
  const code = normalizeWritingStyle(value);
  const found = WRITING_STYLE_OPTIONS.find((item) => item.value === code);
  return found ? found.label : 'Auto';
}

function styleOptionsHtml(selected) {
  const value = normalizeWritingStyle(selected);
  return WRITING_STYLE_OPTIONS.map((item) => `<option value="${item.value}"${item.value === value ? ' selected' : ''}>${item.label}</option>`).join('');
}

function outputLanguageOptionsHtml(selected) {
  const value = normalizeOutputLanguage(selected);
  return OUTPUT_LANGUAGE_OPTIONS.map((item) => `<option value="${item.value}"${item.value === value ? ' selected' : ''}>${item.label}</option>`).join('');
}

function keyLabel(code) {
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return 'Num ' + code.slice(6);
  return code;
}

function friendlyKeys(codes) {
  if (!Array.isArray(codes) || !codes.length) return 'Not set';
  return codes.map(keyLabel).join(' + ');
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  if (n >= 1024 * 1024) return Math.round(n / (1024 * 1024)) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function formatHistoryDate(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return 'Today, ' + time;
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function editingWithin(selector) {
  const active = document.activeElement;
  return !!(active && active.closest && active.closest(selector));
}

function openTab(tab, options) {
  if (!TAB_META[tab]) tab = 'general';
  if (app.captureTarget) void cancelKeyCapture();
  app.activeTab = tab;
  const navButtons = Array.from(document.querySelectorAll('.nav-item'));
  for (const button of navButtons) {
    const selected = button.dataset.tab === tab;
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
    button.tabIndex = selected ? 0 : -1;
    if (selected && options && options.focus) button.focus();
  }
  for (const panel of document.querySelectorAll('.panel')) {
    panel.hidden = panel.dataset.panel !== tab;
  }
  $('tabTitle').textContent = TAB_META[tab][0];
  $('tabSubtitle').textContent = TAB_META[tab][1];
  $('content').scrollTop = 0;
}

function applyTheme() {
  const setting = app.settings && app.settings.theme ? app.settings.theme : 'dark';
  let resolved = setting;
  if (setting === 'system') resolved = THEME_MEDIA && !THEME_MEDIA.matches ? 'light' : 'dark';
  if (resolved !== 'light') resolved = 'dark';
  document.documentElement.dataset.theme = resolved;
}

function syncSettings() {
  if (!app.settings) return;
  for (const el of document.querySelectorAll('[data-setting]')) {
    const key = el.dataset.setting;
    const value = app.settings[key];
    if (el.type === 'checkbox') el.checked = !!value;
    else if (el.type === 'radio') el.checked = value === el.value;
    else el.value = value == null ? '' : String(value);
  }
}

function applySettingsLocally(next) {
  if (!next) return;
  app.settings = next;
  syncSettings();
  applyTheme();
  renderGeneral();
  renderShortcuts();
  renderLanguageHint();
  renderStyleMeta();
  renderOverrides();
  renderEngineStatus();
}

function renderGeneral() {
  if (!app.settings) return;
  const s = app.settings;
  const st = app.status || {};
  $('factKeys').textContent = friendlyKeys(s.holdKeys);
  $('factEngine').textContent = s.engine === 'groq' ? 'Groq cloud' : 'Offline whisper.cpp';
  const effectiveWriting = st.detectedWritingStyle || s.writingStyle;
  const effectiveLanguage = st.detectedLanguage || s.outputLanguage;
  $('factStyle').textContent = styleLabel(effectiveWriting);
  if ($('factLanguage')) $('factLanguage').textContent = outputLanguageLabel(effectiveLanguage);
  const target = st.detectedApp || 'Not detected yet';
  $('factTarget').textContent = target;
  $('factTarget').title = st.detectedApp || '';
  const usage = `${styleLabel(effectiveWriting)} in ${outputLanguageLabel(effectiveLanguage)}`;
  let note = 'The app in front is captured before listening starts so text goes back to the right place.';
  if (st.detectedApp) {
    if (st.detectedSource === 'override' && st.detectedLabel) {
      note = `Override “${st.detectedLabel}” matches — using ${usage}.`;
    } else if (st.detectedLabel) {
      note = `${st.detectedLabel} detected — using ${usage}.`;
    } else {
      note = `No app rule matched — using ${usage}.`;
    }
  }
  $('factTargetNote').textContent = note;
  $('sideVersion').textContent = app.version ? 'Yapp ' + app.version : 'Yapp';
  $('aboutVersion').textContent = app.version || '—';
}

function renderShortcuts() {
  if (!app.settings) return;
  const s = app.settings;
  const st = app.status || {};
  const capturingHold = app.captureTarget === 'hold';
  const capturingCommand = app.captureTarget === 'command';

  $('holdKeysDisplay').textContent = capturingHold ? 'Press a key…' : friendlyKeys(s.holdKeys);
  $('holdCaptureHint').textContent = capturingHold ? 'Press keys · Esc to cancel' : 'Click to change';
  $('holdCaptureButton').classList.toggle('capturing', capturingHold);
  $('commandKeysDisplay').textContent = capturingCommand ? 'Press a key…' : friendlyKeys(s.commandKeys);
  $('commandCaptureHint').textContent = capturingCommand ? 'Press keys · Esc to cancel' : 'Click to change';
  $('commandCaptureButton').classList.toggle('capturing', capturingCommand);
  $('cancelCaptureBtn').hidden = !capturingHold;
  $('cancelCaptureBtn2').hidden = !capturingCommand;

  const warnings = Array.isArray(app.holdWarnings) ? app.holdWarnings : [];
  $('holdWarnings').hidden = warnings.length === 0;
  $('holdWarnings').textContent = warnings.join(' ');

  let helperText = '';
  if (!st.helperReady) helperText = 'Voice helper is not running. Restart Yapp; if it persists, rebuild the helper.';
  else if (!st.hookOk) helperText = 'The keyboard hook is unavailable. Restart Yapp or check whether another app is blocking it.';
  else helperText = `${friendlyKeys(s.holdKeys)} is active while Yapp is running.`;
  $('helperHint').textContent = helperText;

  let commandText = '';
  if (capturingCommand) commandText = 'Press the keys for the command shortcut. Esc cancels.';
  else if (!Array.isArray(s.commandKeys) || !s.commandKeys.length) commandText = 'No command shortcut is set. Click the shortcut above to choose one.';
  else if (!st.helperReady) commandText = 'Waiting for the voice helper before this shortcut can be registered.';
  else if (st.commandShortcutOk === false) commandText = 'This shortcut could not be registered. Another app may already be using it.';
  else commandText = `${friendlyKeys(s.commandKeys)} is registered. Select text, or use your last dictation.`;
  $('commandStatus').textContent = commandText;
}

function renderLanguageHint() {
  const code = app.settings ? app.settings.language : '';
  const item = app.languageOptions.find((entry) => entry.code === code);
  const hint = $('languageHint');
  if (!item) {
    hint.textContent = '';
    return;
  }
  hint.textContent = item.hint || (code === 'en' ? 'English speech.' : `${item.label} speech.`);
}

function renderLanguageSelect() {
  const select = $('languageSelect');
  const list = Array.isArray(app.languageOptions) ? app.languageOptions : [];
  const plain = [];
  const groups = new Map();
  for (const item of list) {
    if (item.group) {
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    } else {
      plain.push(item);
    }
  }
  let html = plain.map((item) => `<option value="${esc(item.code)}">${esc(item.label)}</option>`).join('');
  for (const [group, items] of groups) {
    html += `<optgroup label="${esc(group)}">${items.map((item) => `<option value="${esc(item.code)}">${esc(item.label)}</option>`).join('')}</optgroup>`;
  }
  select.innerHTML = html;
  if (app.settings) select.value = app.settings.language;
  renderLanguageHint();
}

function renderMicOptions() {
  const select = $('micSelect');
  const current = app.settings ? app.settings.micName || '' : '';
  const seen = new Set();
  let html = '<option value="">System default</option>';
  for (const mic of Array.isArray(app.mics) ? app.mics : []) {
    const name = String(mic && mic.name ? mic.name : '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    html += `<option value="${esc(name)}">${esc(name)}</option>`;
  }
  if (current && !seen.has(current)) html += `<option value="${esc(current)}">${esc(current)} (not connected)</option>`;
  select.innerHTML = html;
  select.value = current;

  const hint = $('micHint');
  if (!Array.isArray(app.mics) || !app.mics.length) {
    hint.textContent = 'System default microphone. Click Refresh to list devices.';
  } else if (current && seen.has(current)) {
    hint.textContent = 'Using this microphone for listening.';
  } else if (current) {
    hint.textContent = 'The selected microphone is not connected; Yapp will use the system default.';
  } else {
    hint.textContent = 'Using the system default microphone.';
  }
}

function renderStyleMeta() {
  if (!app.settings) return;
  const s = app.settings;
  const st = app.status || {};
  const cloud = st.cloud || { hasKey: false };
  const writing = normalizeWritingStyle(st.detectedWritingStyle || (s.writingStyle === 'auto' ? 'natural' : s.writingStyle));
  const language = normalizeOutputLanguage(st.detectedLanguage || (s.outputLanguage === 'auto' ? 'preserve' : s.outputLanguage));
  const style = styleLabel(writing);
  const output = outputLanguageLabel(language);

  let note;
  if (writing === 'auto') {
    note = 'Auto picks a writing style from the app in front. Chats stay natural and local; richer styles use Groq when available.';
  } else if (writing === 'raw') {
    note = 'Raw skips cleanup and writing-style rewriting. Hinglish correction or translation still uses Groq when needed.';
  } else if (writing === 'natural') {
    note = 'Natural uses local cleanup and no writing-style request. Hinglish correction or translation still uses Groq when needed.';
  } else if (!s.cleanup) {
    note = `${style} needs Clean up dictation turned on for AI rewriting. Without it, Yapp uses local formatting.`;
  } else if (!s.semantic) {
    note = `AI rewriting is off. ${style} uses local formatting; turn on Use AI rewriting for one Groq request.`;
  } else if (!cloud.hasKey) {
    note = `Add a Groq API key in Transcription to enable AI rewriting for ${style}.`;
  } else {
    note = `${style} uses one Groq text request after transcription. If it fails, Yapp keeps a local fallback.`;
  }
  $('semanticNote').textContent = note;

  const hint = $('appContextHint');
  const detected = st.detectedApp || '';
  const label = st.detectedLabel || '';
  const source = st.detectedSource || 'manual';
  const usage = `${style} in ${output}`;
  const fromGlobal = st.detectedLanguageSource === 'global' || st.detectedWritingStyleSource === 'global';
  if (source === 'override' && label) {
    hint.textContent = `Override “${label}” matches${detected ? ' in ' + detected : ''}. Using ${usage}.`;
  } else if (source === 'auto' && label) {
    hint.textContent = `Detected ${label}${detected ? ' in ' + detected : ''}. Using ${usage}.`;
  } else if (label) {
    hint.textContent = `${label} detected${detected ? ' in ' + detected : ''}. Using ${usage}${fromGlobal ? ' from global preferences' : ''}.`;
  } else if (detected) {
    hint.textContent = `No built-in app rule matched ${detected}. Using ${usage}.`;
  } else {
    hint.textContent = `Use dictation in another app once to see what is detected. Until then, Yapp uses ${usage}.`;
  }
}

function renderOverrides() {
  if (!app.settings) return;
  const list = Array.isArray(app.settings.appOverrides) ? app.settings.appOverrides : [];
  $('overrideList').innerHTML = list.map((rule, index) => (
    `<div class="edit-row override-row">` +
      `<span class="edit-key" title="${esc(rule.app)}">${esc(rule.app)}</span>` +
      `<select data-override-index="${index}" data-override-field="language" aria-label="Language for ${esc(rule.app)}">${outputLanguageOptionsHtml(rule.language)}</select>` +
      `<select data-override-index="${index}" data-override-field="style" aria-label="Writing style for ${esc(rule.app)}">${styleOptionsHtml(rule.style)}</select>` +
      `<button class="btn ghost small" type="button" data-action="reset-override" data-index="${index}">Reset</button>` +
      `<button class="btn ghost small" type="button" data-action="remove-override" data-index="${index}">Remove</button>` +
    `</div>`
  )).join('');
  const resetAll = $('resetOverridesBtn');
  if (resetAll) resetAll.disabled = list.length === 0;
  $('overrideWarning').textContent = list.length
    ? 'Overrides win over global preferences. Auto follows app detection; Reset returns an app to Auto.'
    : 'Use a process name like notion.exe, or part of a window title.';
}

function renderEngineStatus() {
  if (!app.settings) return;
  const s = app.settings;
  const st = app.status || {};
  const cloud = st.cloud || { hasKey: false };
  const pill = $('enginePill');
  pill.classList.remove('good', 'warn', 'bad');
  if (s.engine === 'groq') {
    if (st.engineReady) {
      pill.textContent = 'Ready';
      pill.classList.add('good');
    } else if (cloud.hasKey) {
      pill.textContent = 'Key unreadable';
      pill.classList.add('bad');
    } else {
      pill.textContent = 'API key needed';
      pill.classList.add('warn');
    }
  } else if (st.engineReady) {
    pill.textContent = 'Ready';
    pill.classList.add('good');
  } else {
    pill.textContent = 'Not installed';
    pill.classList.add('warn');
  }

  const keyState = $('groqKeyState');
  keyState.textContent = cloud.hasKey ? 'Saved, encrypted' : 'Not saved';
  keyState.classList.toggle('good', !!cloud.hasKey);
  $('clearGroqBtn').disabled = !cloud.hasKey;
  $('groqKeyInput').placeholder = cloud.hasKey ? 'Paste a new key to replace…' : 'gsk_…';
}

function setGroqTestStatus(message, state) {
  const node = $('groqKeyTestStatus');
  if (!node) return;
  node.className = 'hint key-test-status' + (state ? ' ' + state : '');
  node.textContent = message || 'Test a pasted or saved key with one tiny Groq request before using it.';
}

function renderOffline() {
  const o = app.offline;
  const pill = $('offlinePill');
  const list = $('offlineList');
  const progress = $('offlineProgress');
  const errorBox = $('offlineError');
  const cancelBtn = $('offlineCancelBtn');
  const removeBtn = $('offlineRemoveBtn');
  pill.className = 'pill';

  if (!o) {
    pill.textContent = 'Optional';
    list.innerHTML = '<p class="hint">Offline storage is not available.</p>';
    errorBox.hidden = true;
    errorBox.textContent = '';
    progress.hidden = true;
    cancelBtn.hidden = true;
    cancelBtn.disabled = true;
    removeBtn.disabled = true;
    $('offlinePath').textContent = '';
    return;
  }

  const models = o.models || {};
  const en = models.en || {};
  const multi = models.multi || {};
  const anyInstalled = !!(o.engineInstalled || en.installed || multi.installed);
  if (o.busy) {
    pill.textContent = 'Downloading…';
    pill.classList.add('warn');
  } else if (o.error) {
    pill.textContent = 'Check download';
    pill.classList.add('bad');
  } else if (o.engineInstalled && en.installed && multi.installed) {
    pill.textContent = 'Ready';
    pill.classList.add('good');
  } else if (anyInstalled) {
    pill.textContent = 'Partial';
    pill.classList.add('warn');
  } else {
    pill.textContent = 'Optional';
  }

  const engineDesc = o.engineInstalled
    ? `whisper.cpp Windows x64 runtime · ${formatBytes(o.engineBytes)} on disk`
    : 'whisper.cpp Windows x64 runtime · downloads on demand';
  const engineMeta = o.engineInstalled
    ? '<span class="pill good">Installed</span>'
    : `<button class="btn small" type="button" data-action="offline-engine"${o.busy ? ' disabled' : ''}>Download</button>`;
  const rows = [
    `<div class="offline-row"><div><strong>Offline engine</strong><em>${esc(engineDesc)}</em></div><div class="offline-meta">${engineMeta}</div></div>`
  ];
  for (const key of ['en', 'multi']) {
    const model = models[key];
    if (!model) continue;
    const desc = `${model.hint || ''}${model.hint ? ' · ' : ''}${formatBytes(model.bytes)}`;
    const meta = model.installed
      ? '<span class="pill good">Installed</span>'
      : `<button class="btn small" type="button" data-action="offline-model" data-model="${esc(key)}"${o.busy ? ' disabled' : ''}>Download</button>`;
    rows.push(
      `<div class="offline-row"><div><strong>${esc(model.label || key)}</strong><em>${esc(desc)}</em></div><div class="offline-meta">${meta}</div></div>`
    );
  }
  list.innerHTML = rows.join('');

  if (o.busy && o.task) {
    const task = o.task;
    const received = Number(task.received) || 0;
    const total = Number(task.total) || 0;
    const label = task.label || 'Offline download';
    progress.hidden = false;
    if (total > 0) {
      const pct = Math.max(0, Math.min(100, Math.round(Number(task.pct) || (received / total) * 100)));
      $('offlineProgressLabel').textContent = `${label} · ${formatBytes(received)} of ${formatBytes(total)}`;
      $('offlineProgressPct').textContent = pct + '%';
      $('offlineProgressBar').style.width = pct + '%';
    } else {
      $('offlineProgressLabel').textContent = `${label} · ${formatBytes(received)} downloaded`;
      $('offlineProgressPct').textContent = '';
      $('offlineProgressBar').style.width = '0%';
    }
  } else {
    progress.hidden = true;
    $('offlineProgressBar').style.width = '0%';
  }

  const error = o.error || '';
  errorBox.hidden = !error;
  errorBox.textContent = error;

  cancelBtn.hidden = !o.busy;
  cancelBtn.disabled = !o.busy;
  removeBtn.disabled = !!o.busy || !anyInstalled;
  $('offlinePath').textContent = o.dir ? `Storage: ${o.dir}` : '';
}

function applyOffline(status) {
  if (!status || typeof status !== 'object') return;
  app.offline = status;
  renderOffline();
}

function renderDictionary() {
  const list = Array.isArray(app.dictionary) ? app.dictionary : [];
  $('dictEmpty').hidden = list.length > 0;
  $('dictList').innerHTML = list.map((item, index) => (
    `<div class="edit-row dict-row">` +
      `<input type="text" value="${esc(item.from)}" data-field="from" maxlength="80" aria-label="Heard as">` +
      `<input type="text" value="${esc(item.to)}" data-field="to" maxlength="400" aria-label="Write as">` +
      `<button class="btn ghost small" type="button" data-action="remove-dictionary" data-index="${index}" aria-label="Remove ${esc(item.from)}">Remove</button>` +
    `</div>`
  )).join('');
}

function renderSnippets() {
  const list = Array.isArray(app.snippets) ? app.snippets : [];
  $('snippetEmpty').hidden = list.length > 0;
  $('snippetList').innerHTML = list.map((item, index) => (
    `<div class="edit-row snippet-row">` +
      `<input type="text" value="${esc(item.trigger)}" data-field="trigger" maxlength="80" aria-label="Trigger">` +
      `<textarea rows="2" data-field="text" maxlength="2000" aria-label="Snippet text">${esc(item.text)}</textarea>` +
      `<button class="btn ghost small" type="button" data-action="remove-snippet" data-index="${index}" aria-label="Remove ${esc(item.trigger)}">Remove</button>` +
    `</div>`
  )).join('');
}

function renderInstructions() {
  const list = Array.isArray(app.instructions) ? app.instructions : [];
  $('instructionEmpty').hidden = list.length > 0;
  $('instructionList').innerHTML = list.map((item, index) => (
    `<div class="edit-row instruction-row">` +
      `<input type="text" value="${esc(item.label)}" data-field="label" maxlength="40" aria-label="Instruction label">` +
      `<textarea rows="2" data-field="text" maxlength="500" aria-label="Instruction text">${esc(item.text)}</textarea>` +
      `<button class="btn ghost small" type="button" data-action="remove-instruction" data-index="${index}" aria-label="Remove ${esc(item.label)}">Remove</button>` +
    `</div>`
  )).join('');
}

function renderStats() {
  const stats = app.stats || {};
  const number = (value) => (Number(value) || 0).toLocaleString();
  const saved = (minutes) => {
    const m = Math.max(0, Number(minutes) || 0);
    if (m >= 60) {
      const hours = Math.floor(m / 60);
      const rest = Math.round(m % 60);
      return rest ? `${hours}h ${rest}m` : `${hours}h`;
    }
    return `${Math.round(m)} min`;
  };
  const cells = [
    [number(stats.wordsToday), 'Words today'],
    [number(stats.dictationsToday), 'Dictations today'],
    [number(stats.wordsWeek), 'Words this week'],
    [saved(stats.savedMinutes), 'Time saved (est.)']
  ];
  $('statsRow').innerHTML = cells.map(([value, label]) => (
    `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`
  )).join('');
}

function renderHistory() {
  const all = Array.isArray(app.history) ? app.history : [];
  const query = app.historyQuery.trim().toLowerCase();
  const list = query
    ? all.filter((entry) => {
      const out = String(entry && entry.out ? entry.out : '').toLowerCase();
      const raw = String(entry && entry.raw ? entry.raw : '').toLowerCase();
      return out.includes(query) || raw.includes(query);
    })
    : all;
  const clearButton = document.querySelector('[data-action="clear-history"]');
  if (clearButton) clearButton.disabled = all.length === 0;
  const box = $('historyList');
  if (!list.length) {
    box.innerHTML = all.length
      ? `<p class="hint">No history matches “${esc(app.historyQuery.trim())}”.</p>`
      : '<p class="hint">No dictations yet. Your finished dictations will appear here.</p>';
    return;
  }
  box.innerHTML = list.map((entry) => {
    const mode = entry.mode === 'raw' ? 'Raw' : entry.mode === 'command' ? 'Command' : 'Clean';
    const out = String(entry.out || '');
    const raw = String(entry.raw || '');
    const words = Number(entry.words) || 0;
    const seconds = Number(entry.secs) > 0 ? `${Math.round(Number(entry.secs))}s` : '';
    const meta = [formatHistoryDate(entry.t), `${words} ${words === 1 ? 'word' : 'words'}`, seconds].filter(Boolean).join(' · ');
    const id = esc(entry.id);
    const details = raw && raw !== out
      ? `<details><summary>Original transcript</summary><div class="history-raw">${esc(raw)}</div></details>`
      : '';
    return (
      `<article class="history-item">` +
        `<div class="history-top">` +
          `<span class="pill">${esc(mode)}</span>` +
          `<span class="history-meta">${esc(meta)}</span>` +
          `<div class="history-actions">` +
            `<button class="btn ghost small" type="button" data-action="copy-history" data-id="${id}"${out ? '' : ' disabled'}>Copy</button>` +
            `<button class="btn ghost small" type="button" data-action="delete-history" data-id="${id}">Delete</button>` +
          `</div>` +
        `</div>` +
        `<p class="history-out">${esc(out)}</p>` +
        details +
      `</article>`
    );
  }).join('');
}

function renderSuggestions(payload) {
  const data = payload && typeof payload === 'object' && Array.isArray(payload.items) ? payload : null;
  app.pendingSuggestions = data;
  const bar = $('suggestionBar');
  if (!data || !data.items.length) {
    bar.hidden = true;
    $('suggestionList').innerHTML = '';
    return;
  }
  bar.hidden = false;
  $('suggestionList').innerHTML = data.items.map((item, index) => (
    `<label class="suggestion-option">` +
      `<input type="checkbox" data-suggestion-index="${index}" checked>` +
      `<span>${esc(item.from)} <em>→</em> ${esc(item.to)}</span>` +
    `</label>`
  )).join('');
}

function renderCommandPreview(payload, options) {
  const data = payload && typeof payload === 'object' && payload.id && typeof payload.text === 'string' ? payload : null;
  const bar = $('commandPreviewBar');
  const area = $('commandPreviewText');
  const previousId = app.commandPreview ? app.commandPreview.id : '';
  app.commandPreview = data;
  if (!data) {
    bar.hidden = true;
    area.value = '';
    $('commandPreviewTitle').textContent = 'Review rewrite';
    $('commandPreviewMeta').textContent = '';
    $('commandPreviewNote').textContent = '';
    $('commandPreviewDest').textContent = '';
    return;
  }
  const changed = previousId !== data.id;
  $('commandPreviewTitle').textContent = data.instruction || 'Review rewrite';
  $('commandPreviewMeta').textContent = data.label
    ? 'Saved · ' + data.label
    : (data.selected ? 'Selected text' : 'Last dictation');
  const sourceLabel = data.selected ? 'selected text' : 'your last dictation';
  const where = data.app ? ' in ' + data.app : '';
  $('commandPreviewNote').textContent =
    `From ${sourceLabel}${where} (${Number(data.sourceLength) || 0} characters). Edit it if needed, then insert.`;
  $('commandPreviewDest').textContent = data.app
    ? 'Inserts into ' + data.app
    : 'Inserts into the captured app if it is still in front.';
  if (changed || (options && options.force)) area.value = data.text;
  bar.hidden = false;
  if (changed) area.focus();
}

function setPreviewBusy(busy) {
  app.previewBusy = !!busy;
  const bar = $('commandPreviewBar');
  if (!bar) return;
  for (const button of bar.querySelectorAll('button[data-action]')) button.disabled = !!busy;
}

function renderUndo(payload) {
  clearTimeout(app.undoTimer);
  app.undoTimer = 0;
  const data = payload && typeof payload === 'object' && Number(payload.expiresAt) > Date.now() ? payload : null;
  app.undo = data;
  const bar = $('undoBar');
  if (!bar) return;
  if (!data) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  app.undoTimer = setTimeout(() => {
    app.undoTimer = 0;
    renderUndo(null);
  }, Math.max(0, Number(data.expiresAt) - Date.now()));
}

function renderNotice() {
  const bar = $('noticeBar');
  const message = app.status && app.status.lastError ? String(app.status.lastError) : '';
  if (!message || app.noticeDismissed === message) {
    bar.hidden = true;
    $('noticeText').textContent = '';
    return;
  }
  $('noticeText').textContent = message;
  bar.hidden = false;
}

function renderTalk() {
  const status = app.status || {};
  const phase = status.phase || 'idle';
  const active = phase === 'starting' || phase === 'recording' || phase === 'locked';
  const working = phase === 'stopping' || phase === 'processing';
  const button = $('talkButton');
  const label = $('talkLabel');

  if (phase === 'starting') label.textContent = 'Cancel';
  else if (phase === 'recording' || phase === 'locked') label.textContent = 'Stop listening';
  else if (working) label.textContent = 'Working…';
  else label.textContent = 'Start dictating';
  button.disabled = working;
  button.setAttribute('aria-pressed', active ? 'true' : 'false');
  button.setAttribute('aria-label', phase === 'starting' || phase === 'recording' || phase === 'locked' ? 'Stop dictation' : 'Start dictation');
  $('talkKbd').textContent = app.settings ? friendlyKeys(app.settings.holdKeys) : 'F8';

  const pill = $('dictationStatePill');
  pill.classList.remove('good', 'warn', 'bad');
  if (phase === 'starting') {
    pill.textContent = 'Starting';
    pill.classList.add('warn');
  } else if (phase === 'recording') {
    pill.textContent = 'Listening';
    pill.classList.add('good');
  } else if (phase === 'locked') {
    pill.textContent = 'Listening · hands-free';
    pill.classList.add('good');
  } else if (phase === 'stopping') {
    pill.textContent = 'Finishing';
    pill.classList.add('warn');
  } else if (phase === 'processing') {
    pill.textContent = 'Working';
    pill.classList.add('warn');
  } else if (status.engineReady && status.helperReady) {
    pill.textContent = 'Ready';
    pill.classList.add('good');
  } else {
    pill.textContent = 'Setup needed';
    pill.classList.add('warn');
  }
}

function renderSidebarStatus() {
  const status = app.status || {};
  const phase = status.phase || 'idle';
  const dot = $('statusDot');
  dot.className = 'status-dot';
  let text = 'Starting…';
  if (phase === 'starting') {
    text = 'Opening microphone…';
    dot.classList.add('busy');
  } else if (phase === 'recording' || phase === 'locked') {
    text = (status.locked || phase === 'locked') ? 'Listening (hands-free)…' : 'Listening…';
    dot.classList.add('busy');
  } else if (phase === 'stopping') {
    text = 'Finishing transcription…';
    dot.classList.add('busy');
  } else if (phase === 'processing') {
    text = 'Transcribing…';
    dot.classList.add('busy');
  } else if (!status.helperReady) {
    text = 'Voice helper not running';
    dot.classList.add('error');
  } else if (!status.hookOk) {
    text = 'Keyboard hook unavailable';
    dot.classList.add('error');
  } else if (!status.engineReady) {
    text = 'Setup needed in Transcription';
    dot.classList.add('error');
  } else {
    text = `Ready · ${app.settings ? friendlyKeys(app.settings.holdKeys) : 'F8'}`;
    dot.classList.add('ok');
  }
  $('statusText').textContent = text;
  $('statusText').title = text;
  const meter = $('levelMeter');
  if (phase !== 'recording' && phase !== 'locked') {
    meter.classList.remove('active');
    $('levelBar').style.width = '0%';
  }
}

function applyStatus(status) {
  if (!status || typeof status !== 'object') return;
  const previous = app.status;
  app.status = status;
  if (status.offline) {
    app.offline = status.offline;
    renderOffline();
  }
  if (previous && previous.phase === 'idle' && status.phase !== 'idle') app.noticeDismissed = '';
  renderNotice();
  renderTalk();
  renderSidebarStatus();
  renderEngineStatus();
  renderShortcuts();
  renderGeneral();
  renderStyleMeta();
}

function applyData(data) {
  if (!data || typeof data !== 'object') return;
  if (data.settings) app.settings = data.settings;
  app.chordNames = Array.isArray(data.chordNames) ? data.chordNames : [];
  app.commandChordNames = Array.isArray(data.commandChordNames) ? data.commandChordNames : [];
  if (!app.dictSaves && Array.isArray(data.dictionary)) app.dictionary = data.dictionary;
  if (!app.snippetSaves && Array.isArray(data.snippets)) app.snippets = data.snippets;
  if (!app.instructionSaves && Array.isArray(data.instructions)) app.instructions = data.instructions;
  app.history = Array.isArray(data.history) ? data.history : [];
  app.stats = data.stats || {};

  syncSettings();
  applyTheme();
  renderGeneral();
  renderShortcuts();
  renderLanguageHint();
  renderStyleMeta();
  renderOverrides();
  renderEngineStatus();
  renderOffline();
  if (!app.dictSaves && !editingWithin('#dictList')) renderDictionary();
  if (!app.snippetSaves && !editingWithin('#snippetList')) renderSnippets();
  if (!app.instructionSaves && !editingWithin('#instructionList')) renderInstructions();
  renderStats();
  renderHistory();
}

async function saveSettingsPatch(patch) {
  try {
    const next = await api.setSettings(patch);
    if (next) applySettingsLocally(next);
    return next;
  } catch (err) {
    showToast(errorMessage(err));
    syncSettings();
    return null;
  }
}

async function saveDictionaryList(list, options) {
  const force = !!(options && options.force);
  app.dictSaves += 1;
  try {
    const saved = await api.setDictionary(list);
    app.dictionary = Array.isArray(saved) ? saved : list;
    if (force || (!editingWithin('#dictList') && app.dictSaves === 1)) renderDictionary();
  } catch (err) {
    showToast(errorMessage(err));
    if (force || !editingWithin('#dictList')) renderDictionary();
  } finally {
    app.dictSaves = Math.max(0, app.dictSaves - 1);
  }
}

async function saveSnippetList(list, options) {
  const force = !!(options && options.force);
  app.snippetSaves += 1;
  try {
    const saved = await api.setSnippets(list);
    app.snippets = Array.isArray(saved) ? saved : list;
    if (force || (!editingWithin('#snippetList') && app.snippetSaves === 1)) renderSnippets();
  } catch (err) {
    showToast(errorMessage(err));
    if (force || !editingWithin('#snippetList')) renderSnippets();
  } finally {
    app.snippetSaves = Math.max(0, app.snippetSaves - 1);
  }
}

async function saveInstructionList(list, options) {
  const force = !!(options && options.force);
  app.instructionSaves += 1;
  try {
    const saved = await api.setInstructions(list);
    app.instructions = Array.isArray(saved) ? saved : list;
    if (force || (!editingWithin('#instructionList') && app.instructionSaves === 1)) renderInstructions();
  } catch (err) {
    showToast(errorMessage(err));
    if (force || !editingWithin('#instructionList')) renderInstructions();
  } finally {
    app.instructionSaves = Math.max(0, app.instructionSaves - 1);
  }
}

async function updateHoldWarnings() {
  if (!app.settings) return;
  try {
    const result = await api.checkKeys(app.settings.holdKeys);
    app.holdWarnings = result && Array.isArray(result.warnings) ? result.warnings : [];
  } catch {
    app.holdWarnings = [];
  }
  renderShortcuts();
}

async function startKeyCapture(target) {
  if (app.captureTarget === target) {
    await cancelKeyCapture();
    return;
  }
  const switching = !!app.captureTarget;
  app.captureToken += 1;
  app.captureChecking = false;
  app.captureTarget = target;
  app.captureHeld.clear();
  if (!switching) {
    try {
      await api.captureKeys(true);
    } catch (err) {
      app.captureTarget = '';
      app.captureHeld.clear();
      renderShortcuts();
      showToast(errorMessage(err));
      return;
    }
  }
  renderShortcuts();
}

async function cancelKeyCapture() {
  if (!app.captureTarget) return;
  app.captureToken += 1;
  app.captureChecking = false;
  app.captureTarget = '';
  app.captureHeld.clear();
  try {
    await api.captureKeys(false);
  } catch (err) {
    showToast(errorMessage(err));
  }
  renderShortcuts();
}

async function commitKeyCapture(chord) {
  if (!app.captureTarget || app.captureChecking) return;
  const target = app.captureTarget;
  if (chord.length > 3) {
    showToast('Use up to three keys, including modifiers.');
    return;
  }
  if (target === 'hold' && chord.every((code) => MODIFIER_SET.has(code))) {
    showToast('Include a letter, number, F-key, or other main key.');
    return;
  }
  const token = app.captureToken;
  app.captureChecking = true;
  try {
    if (target === 'hold') {
      const result = await api.checkKeys(chord);
      if (app.captureToken !== token || app.captureTarget !== target) return;
      if (!result || !result.valid) {
        showToast('That shortcut cannot be used. Try F8 or a letter with Ctrl, Alt, or Shift.');
        return;
      }
      const saved = await saveSettingsPatch({ holdKeys: result.codes });
      if (app.captureToken !== token || app.captureTarget !== target) return;
      app.holdWarnings = Array.isArray(result.warnings) ? result.warnings : [];
      if (saved) app.settings = saved;
      app.captureTarget = '';
      app.captureHeld.clear();
      await api.captureKeys(false);
      renderShortcuts();
      if (saved) showToast('Talk shortcut saved.');
    } else {
      const result = await api.checkCommandKeys(chord);
      if (app.captureToken !== token || app.captureTarget !== target) return;
      if (!result || !result.valid) {
        if (result && result.conflict) showToast('That shortcut conflicts with the talk shortcut. Pick another one.');
        else showToast('That shortcut cannot be used. Include a letter, number, F-key, or other main key.');
        return;
      }
      const saved = await saveSettingsPatch({ commandKeys: result.codes });
      if (app.captureToken !== token || app.captureTarget !== target) return;
      app.captureTarget = '';
      app.captureHeld.clear();
      await api.captureKeys(false);
      renderShortcuts();
      if (saved) showToast('Command shortcut saved.');
    }
  } catch (err) {
    showToast(errorMessage(err));
  } finally {
    if (app.captureToken === token) app.captureChecking = false;
  }
}

async function resetHoldShortcut() {
  await cancelKeyCapture();
  const saved = await saveSettingsPatch({ holdKeys: ['F8'] });
  if (!saved) return;
  await updateHoldWarnings();
  if (!Array.isArray(saved.commandKeys) || !saved.commandKeys.length) {
    showToast('Talk shortcut reset. The command shortcut was cleared because it conflicts.');
  } else {
    showToast('Talk shortcut reset to F8.');
  }
}

async function resetCommandShortcut() {
  await cancelKeyCapture();
  const saved = await saveSettingsPatch({ commandKeys: ['ControlLeft', 'ShiftLeft', 'KeyM'] });
  if (!saved) return;
  if (!Array.isArray(saved.commandKeys) || !saved.commandKeys.length) {
    showToast('The default command shortcut conflicts with the talk shortcut.');
  } else {
    showToast('Command shortcut reset.');
  }
}

function onCaptureKeyDown(event) {
  if (!app.captureTarget) return;
  if (event.code === 'Escape' || event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    void cancelKeyCapture();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (event.repeat) return;
  if (MODIFIER_SET.has(event.code)) {
    app.captureHeld.add(event.code);
    return;
  }
  const chord = MODIFIER_ORDER.filter((code) => app.captureHeld.has(code));
  chord.push(event.code);
  void commitKeyCapture(chord);
}

function onCaptureKeyUp(event) {
  if (!app.captureTarget) return;
  event.preventDefault();
  event.stopPropagation();
  if (MODIFIER_SET.has(event.code)) app.captureHeld.delete(event.code);
}

function onCaptureBlur() {
  if (app.captureTarget) void cancelKeyCapture();
}

function onLevel(value) {
  if (!app.status) return;
  if (app.status.phase !== 'recording' && app.status.phase !== 'locked') return;
  const level = Math.max(0, Math.min(1, Number(value) || 0));
  $('levelMeter').classList.add('active');
  $('levelBar').style.width = Math.round(level * 100) + '%';
}

async function onSettingChange(event) {
  const el = event.target.closest ? event.target.closest('[data-setting]') : null;
  if (!el) return;
  const key = el.dataset.setting;
  let value;
  if (el.type === 'checkbox') value = el.checked;
  else if (el.type === 'radio') {
    if (!el.checked) return;
    value = el.value;
  } else value = el.value;
  await saveSettingsPatch({ [key]: value });
}

async function onListEditChange(event) {
  const target = event.target;
  if (!target || !target.dataset || !target.dataset.field) return;
  if (target.closest('#dictList')) {
    const rows = Array.from(document.querySelectorAll('#dictList .dict-row'));
    const list = rows.map((row) => ({
      from: String(row.querySelector('[data-field="from"]').value || '').trim(),
      to: String(row.querySelector('[data-field="to"]').value || '').trim()
    })).filter((item) => item.from && item.to);
    await saveDictionaryList(list, { force: false });
  } else if (target.closest('#snippetList')) {
    const rows = Array.from(document.querySelectorAll('#snippetList .snippet-row'));
    const list = rows.map((row) => ({
      trigger: String(row.querySelector('[data-field="trigger"]').value || '').trim(),
      text: String(row.querySelector('[data-field="text"]').value || '')
    })).filter((item) => item.trigger && item.text.trim());
    await saveSnippetList(list, { force: false });
  } else if (target.closest('#instructionList')) {
    const rows = Array.from(document.querySelectorAll('#instructionList .instruction-row'));
    const list = rows.map((row) => ({
      label: String(row.querySelector('[data-field="label"]').value || '').trim(),
      text: String(row.querySelector('[data-field="text"]').value || '').trim()
    })).filter((item) => item.label && item.text);
    await saveInstructionList(list, { force: false });
  }
}

async function onOverrideSelectChange(event) {
  const target = event.target;
  if (!target.matches || !target.matches('select[data-override-index]')) return;
  const field = target.dataset.overrideField;
  if (field !== 'language' && field !== 'style') return;
  const index = Number(target.dataset.overrideIndex);
  const list = Array.isArray(app.settings && app.settings.appOverrides) ? app.settings.appOverrides.slice() : [];
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
  const current = list[index] || {};
  list[index] = {
    app: current.app,
    language: field === 'language' ? normalizeOutputLanguage(target.value) : normalizeOutputLanguage(current.language),
    style: field === 'style' ? normalizeWritingStyle(target.value) : normalizeWritingStyle(current.style)
  };
  await saveSettingsPatch({ appOverrides: list });
}

async function onMicChange() {
  const select = $('micSelect');
  const value = select.value || '';
  const saved = await saveSettingsPatch({ micName: value });
  renderMicOptions();
  if (saved) showToast(value ? 'Microphone saved.' : 'Using the system default microphone.');
}

async function resolvePreview(action) {
  const preview = app.commandPreview;
  if (!preview || app.previewBusy) return;
  const text = String($('commandPreviewText').value || '');
  if (action !== 'discard' && !text.trim()) {
    showToast('The rewrite is empty.');
    $('commandPreviewText').focus();
    return;
  }
  setPreviewBusy(true);
  try {
    const result = await api.resolveCommandPreview({ id: preview.id, action, text });
    if (!result || !result.ok) {
      if (result && /no longer available/i.test(result.error || '')) renderCommandPreview(null);
      showToast(result && result.error ? result.error : 'Could not use this rewrite.', 4800);
      return;
    }
    if (action === 'discard') {
      renderCommandPreview(null);
      showToast('Rewrite discarded.');
      return;
    }
    if (action === 'copy') {
      renderCommandPreview(null);
      showToast(result.notice || 'Copied to clipboard.');
      return;
    }
    renderCommandPreview(null);
    if (result.notice) showToast(result.notice, 4800);
  } finally {
    setPreviewBusy(false);
  }
}

const ACTIONS = {
  'toggle-dictation': async () => { await api.toggleDictation(); },
  'preview-insert': () => resolvePreview('insert'),
  'preview-copy': () => resolvePreview('copy'),
  'preview-discard': () => resolvePreview('discard'),
  'undo-rewrite': async (button) => {
    button.disabled = true;
    try {
      const result = await api.undoLastRewrite({ source: 'main' });
      if (result && result.ok) {
        renderUndo(null);
        showToast('Undid the last rewrite.');
      } else {
        showToast(result && result.error ? result.error : 'Could not undo the last rewrite.', 4800);
      }
    } finally {
      button.disabled = false;
    }
  },
  'dismiss-undo': async () => {
    await api.dismissUndo();
    renderUndo(null);
  },
  'dismiss-notice': () => {
    if (app.status && app.status.lastError) app.noticeDismissed = app.status.lastError;
    renderNotice();
  },
  'apply-suggestions': async () => {
    const pending = app.pendingSuggestions;
    if (!pending || !pending.items.length) return;
    const chosen = [];
    for (const box of document.querySelectorAll('#suggestionList input[data-suggestion-index]')) {
      if (!box.checked) continue;
      const item = pending.items[Number(box.dataset.suggestionIndex)];
      if (item) chosen.push({ from: item.from, to: item.to });
    }
    if (!chosen.length) {
      showToast('Select at least one suggestion, or dismiss them.');
      return;
    }
    const result = await api.applySuggestions(chosen);
    if (result && result.ok) {
      renderSuggestions(null);
      showToast(result.added ? `${result.added} added to the dictionary.` : 'Those entries are already in the dictionary.');
    } else {
      showToast('Could not add those suggestions.');
    }
  },
  'dismiss-suggestions': async () => {
    await api.dismissSuggestions();
    renderSuggestions(null);
  },
  'capture-hold': () => startKeyCapture('hold'),
  'capture-command': () => startKeyCapture('command'),
  'cancel-capture': () => cancelKeyCapture(),
  'reset-hold': () => resetHoldShortcut(),
  'reset-command': () => resetCommandShortcut(),
  'save-groq': async (button) => {
    const input = $('groqKeyInput');
    const value = String(input.value || '').trim();
    if (!value) {
      showToast('Paste your Groq API key first.');
      input.focus();
      return;
    }
    button.disabled = true;
    try {
      const result = await api.setGroqKey(value);
      if (result && result.ok) {
        input.value = '';
        setGroqTestStatus('Key saved. Click Test key to check it.');
        showToast('Groq key saved securely.');
      } else {
        showToast(result && result.error ? result.error : 'Could not save the Groq key.', 4800);
      }
    } finally {
      button.disabled = false;
    }
  },
  'test-groq': async (button) => {
    const input = $('groqKeyInput');
    const value = String(input.value || '').trim();
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Testing…';
    setGroqTestStatus(value ? 'Testing the pasted key…' : 'Testing the saved key…');
    try {
      const result = await api.testGroqKey({ key: value });
      if (result && result.ok) {
        setGroqTestStatus('Groq accepted the key. Command mode is ready.', 'ok');
        showToast('Groq key works.');
      } else {
        setGroqTestStatus(result && result.error ? result.error : 'The Groq key test failed.', 'bad');
      }
    } catch (err) {
      setGroqTestStatus(errorMessage(err), 'bad');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  },
  'clear-groq': async () => {
    if (!window.confirm('Remove the saved Groq API key from this computer?')) return;
    const result = await api.clearGroqKey();
    if (result && result.ok) {
      $('groqKeyInput').value = '';
      setGroqTestStatus('');
      showToast('Groq key removed.');
    }
  },
  'open-groq': () => api.openGroqConsole(),
  'open-data': () => api.openDataFolder(),
  'open-repo': () => api.openRepo(),
  'open-coffee': () => api.openCoffee(),
  'offline-open': () => api.offlineOpenFolder(),
  'offline-engine': async () => {
    const result = await api.offlineInstallEngine();
    if (result && result.status) applyOffline(result.status);
    if (result && result.ok) showToast('Offline engine installed.');
    else showToast(result && result.error ? result.error : 'Could not install the offline engine.', 4800);
  },
  'offline-model': async (button) => {
    const key = button.dataset.model;
    if (!key) return;
    const result = await api.offlineInstallModel(key);
    if (result && result.status) applyOffline(result.status);
    if (result && result.ok) showToast('Offline model downloaded.');
    else showToast(result && result.error ? result.error : 'Could not download the offline model.', 4800);
  },
  'offline-cancel': async () => {
    const status = await api.offlineCancel();
    if (status) applyOffline(status);
  },
  'offline-remove': async () => {
    if (!window.confirm('Remove the optional offline engine and models? Groq transcription is not affected.')) return;
    const result = await api.offlineRemove();
    if (result && result.status) applyOffline(result.status);
    if (result && result.ok) showToast('Offline files removed.');
    else showToast(result && result.error ? result.error : 'Could not remove the offline files.', 4800);
  },
  'add-override': async () => {
    const nameInput = $('appNameInput');
    const languageSelect = $('appLanguageSelect');
    const styleSelect = $('appStyleSelect');
    const name = String(nameInput.value || '').trim();
    if (!name) {
      showToast('Enter an app name first.');
      nameInput.focus();
      return;
    }
    const list = Array.isArray(app.settings && app.settings.appOverrides) ? app.settings.appOverrides.slice() : [];
    const existing = list.findIndex((rule) => String(rule.app || '').toLowerCase() === name.toLowerCase());
    if (existing < 0 && list.length >= 50) {
      showToast('You can keep up to 50 app overrides.');
      return;
    }
    const rule = {
      app: name.slice(0, 80),
      language: normalizeOutputLanguage(languageSelect ? languageSelect.value : 'auto'),
      style: normalizeWritingStyle(styleSelect ? styleSelect.value : 'auto')
    };
    if (existing >= 0) list[existing] = rule;
    else list.push(rule);
    const saved = await saveSettingsPatch({ appOverrides: list });
    if (saved) {
      nameInput.value = '';
      if (languageSelect) languageSelect.value = 'auto';
      if (styleSelect) styleSelect.value = 'auto';
      showToast(existing >= 0 ? 'Override updated.' : 'Override added.');
    }
  },
  'reset-override': async (button) => {
    const index = Number(button.dataset.index);
    const list = Array.isArray(app.settings && app.settings.appOverrides) ? app.settings.appOverrides.slice() : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
    list[index] = { app: list[index].app, language: 'auto', style: 'auto' };
    const saved = await saveSettingsPatch({ appOverrides: list });
    if (saved) showToast('Override reset to Auto.');
  },
  'remove-override': async (button) => {
    const index = Number(button.dataset.index);
    const list = Array.isArray(app.settings && app.settings.appOverrides) ? app.settings.appOverrides.slice() : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
    list.splice(index, 1);
    const saved = await saveSettingsPatch({ appOverrides: list });
    if (saved) showToast('Override removed.');
  },
  'reset-overrides': async () => {
    const list = Array.isArray(app.settings && app.settings.appOverrides) ? app.settings.appOverrides : [];
    if (!list.length) return;
    if (!window.confirm('Reset all app preferences? Every app will follow global preferences and automatic detection again.')) return;
    const saved = await saveSettingsPatch({ appOverrides: [] });
    if (saved) showToast('App preferences reset.');
  },
  'add-dictionary': async () => {
    const fromInput = $('dictFrom');
    const toInput = $('dictTo');
    const from = String(fromInput.value || '').trim();
    const to = String(toInput.value || '').trim();
    if (!from || !to) {
      showToast('Fill in both “Heard as” and “Write as”.');
      (from ? toInput : fromInput).focus();
      return;
    }
    const list = Array.isArray(app.dictionary) ? app.dictionary.slice() : [];
    if (list.some((item) => String(item.from || '').toLowerCase() === from.toLowerCase())) {
      showToast('That phrase is already in the dictionary.');
      return;
    }
    if (list.length >= 200) {
      showToast('The dictionary can hold up to 200 entries.');
      return;
    }
    list.push({ from, to });
    fromInput.value = '';
    toInput.value = '';
    await saveDictionaryList(list, { force: true });
    fromInput.focus();
  },
  'remove-dictionary': async (button) => {
    const index = Number(button.dataset.index);
    const list = Array.isArray(app.dictionary) ? app.dictionary.slice() : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
    list.splice(index, 1);
    await saveDictionaryList(list, { force: true });
  },
  'add-snippet': async () => {
    const triggerInput = $('snippetTrigger');
    const textInput = $('snippetText');
    const trigger = String(triggerInput.value || '').trim();
    const text = String(textInput.value || '');
    if (!trigger || !text.trim()) {
      showToast('Fill in both the trigger and the exact text.');
      (trigger ? textInput : triggerInput).focus();
      return;
    }
    const list = Array.isArray(app.snippets) ? app.snippets.slice() : [];
    if (list.some((item) => String(item.trigger || '').toLowerCase() === trigger.toLowerCase())) {
      showToast('That trigger is already in your snippets.');
      return;
    }
    if (list.length >= 200) {
      showToast('You can keep up to 200 snippets.');
      return;
    }
    list.push({ trigger, text });
    triggerInput.value = '';
    textInput.value = '';
    await saveSnippetList(list, { force: true });
    triggerInput.focus();
  },
  'remove-snippet': async (button) => {
    const index = Number(button.dataset.index);
    const list = Array.isArray(app.snippets) ? app.snippets.slice() : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
    list.splice(index, 1);
    await saveSnippetList(list, { force: true });
  },
  'add-instruction': async () => {
    const labelInput = $('instructionLabel');
    const textInput = $('instructionText');
    const label = String(labelInput.value || '').trim();
    const text = String(textInput.value || '').trim();
    if (!label || !text) {
      showToast('Fill in both the label and the full instruction.');
      (label ? textInput : labelInput).focus();
      return;
    }
    const list = Array.isArray(app.instructions) ? app.instructions.slice() : [];
    if (list.some((item) => String(item.label || '').toLowerCase() === label.toLowerCase())) {
      showToast('That label is already saved. Edit it in the list instead.');
      return;
    }
    if (list.length >= 20) {
      showToast('You can keep up to 20 saved instructions.');
      return;
    }
    list.push({ label, text });
    labelInput.value = '';
    textInput.value = '';
    await saveInstructionList(list, { force: true });
    labelInput.focus();
  },
  'remove-instruction': async (button) => {
    const index = Number(button.dataset.index);
    const list = Array.isArray(app.instructions) ? app.instructions.slice() : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return;
    list.splice(index, 1);
    await saveInstructionList(list, { force: true });
  },
  'copy-history': async (button) => {
    const ok = await api.copyHistory(button.dataset.id || '');
    showToast(ok ? 'Copied to clipboard.' : 'Could not copy. Is the voice helper running?');
  },
  'delete-history': async (button) => {
    const id = button.dataset.id || '';
    await api.deleteHistory(id);
    app.history = app.history.filter((entry) => entry.id !== id);
    renderHistory();
  },
  'clear-history': async () => {
    if (!app.history.length) return;
    if (!window.confirm('Clear all dictation history? This cannot be undone.')) return;
    await api.clearHistory();
    app.history = [];
    app.stats = { wordsToday: 0, dictationsToday: 0, wordsWeek: 0, totalWords: 0, totalDictations: 0, avgWpm: 0, savedMinutes: 0 };
    renderStats();
    renderHistory();
    showToast('History cleared.');
  },
  'refresh-mics': async (button) => {
    button.disabled = true;
    try {
      const list = await api.listMics();
      app.mics = Array.isArray(list) ? list : [];
      renderMicOptions();
      showToast(app.mics.length ? 'Microphone list refreshed.' : 'No microphones reported yet.');
    } finally {
      button.disabled = false;
    }
  },
  'preview-cleanup': async () => {
    const input = $('previewInput').value || '';
    const output = $('previewOutput');
    if (!input.trim()) {
      output.textContent = '';
      showToast('Type a sample dictation first.');
      $('previewInput').focus();
      return;
    }
    const result = await api.previewCleanup(input);
    const text = result && typeof result.text === 'string' ? result.text : '';
    output.textContent = text ? text + (result.enter ? '\n↵ Press Enter' : '') : 'No text left after cleanup.';
  }
};

document.addEventListener('click', (event) => {
  const tabButton = event.target.closest ? event.target.closest('[data-tab]') : null;
  if (tabButton) {
    openTab(tabButton.dataset.tab);
    return;
  }
  const button = event.target.closest ? event.target.closest('[data-action]') : null;
  if (!button) return;
  const action = button.dataset.action;
  const handler = ACTIONS[action];
  if (!handler) return;
  if (app.captureTarget && !CAPTURE_ACTIONS.has(action)) void cancelKeyCapture();
  Promise.resolve(handler(button, event)).catch((err) => showToast(errorMessage(err), 4800));
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (!target) return;
  if (target.closest && target.closest('[data-setting]')) void onSettingChange(event);
  else if (target.matches && target.matches('select[data-override-index]')) void onOverrideSelectChange(event);
  else if (target === $('micSelect')) void onMicChange();
  else void onListEditChange(event);
});

document.addEventListener('pointerdown', (event) => {
  if (!app.captureTarget) return;
  const control = event.target.closest
    ? event.target.closest('[data-action="capture-hold"], [data-action="capture-command"], [data-action="cancel-capture"], [data-action="reset-hold"], [data-action="reset-command"]')
    : null;
  if (!control) void cancelKeyCapture();
}, true);

document.addEventListener('focusout', (event) => {
  const target = event.target;
  if (target && target.closest && target.closest('#dictList')) {
    setTimeout(() => {
      if (!app.dictSaves && !editingWithin('#dictList')) renderDictionary();
    }, 0);
  } else if (target && target.closest && target.closest('#snippetList')) {
    setTimeout(() => {
      if (!app.snippetSaves && !editingWithin('#snippetList')) renderSnippets();
    }, 0);
  } else if (target && target.closest && target.closest('#instructionList')) {
    setTimeout(() => {
      if (!app.instructionSaves && !editingWithin('#instructionList')) renderInstructions();
    }, 0);
  }
});

const nav = document.querySelector('.nav');
if (nav) {
  nav.addEventListener('keydown', (event) => {
    const buttons = Array.from(nav.querySelectorAll('[data-tab]'));
    const current = buttons.indexOf(document.activeElement);
    let next = -1;
    if (event.key === 'ArrowDown') next = (current + 1) % buttons.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + buttons.length) % buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    if (next < 0) return;
    event.preventDefault();
    openTab(buttons[next].dataset.tab, { focus: true });
  });
}

const historySearch = $('historySearch');
if (historySearch) {
  historySearch.addEventListener('input', () => {
    app.historyQuery = historySearch.value || '';
    renderHistory();
  });
}

const groqKeyInput = $('groqKeyInput');
if (groqKeyInput) {
  groqKeyInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const saveButton = document.querySelector('[data-action="save-groq"]');
      if (saveButton) saveButton.click();
    }
  });
  groqKeyInput.addEventListener('input', () => {
    const node = $('groqKeyTestStatus');
    if (node && (node.classList.contains('ok') || node.classList.contains('bad'))) setGroqTestStatus('');
  });
}

const commandPreviewText = $('commandPreviewText');
if (commandPreviewText) {
  commandPreviewText.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const button = document.querySelector('[data-action="preview-insert"]');
      if (button && !button.disabled) button.click();
    }
  });
}

const previewInput = $('previewInput');
if (previewInput) {
  previewInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const button = document.querySelector('[data-action="preview-cleanup"]');
      if (button) button.click();
    }
  });
}

window.addEventListener('keydown', onCaptureKeyDown, true);
window.addEventListener('keyup', onCaptureKeyUp, true);
window.addEventListener('blur', onCaptureBlur);
if (THEME_MEDIA && THEME_MEDIA.addEventListener) THEME_MEDIA.addEventListener('change', applyTheme);

async function init() {
  let statusFromEvent = null;
  api.onStatus((status) => {
    if (!app.initialized) {
      statusFromEvent = status;
      return;
    }
    applyStatus(status);
  });

  let initial;
  try {
    initial = await api.getState();
  } catch (err) {
    $('statusText').textContent = 'Could not load Yapp settings';
    $('statusDot').className = 'status-dot error';
    showToast('Could not load settings: ' + errorMessage(err), 6000);
    return;
  }

  app.version = initial.version || '';
  app.languageOptions = Array.isArray(initial.languageOptions) ? initial.languageOptions : [];
  app.pendingSuggestions = initial.pendingSuggestions || null;
  renderLanguageSelect();
  applyData(initial.data || {});
  if (initial.offline) app.offline = initial.offline;
  renderOffline();
  renderDictionary();
  renderSnippets();
  renderInstructions();
  renderStats();
  renderHistory();
  renderSuggestions(app.pendingSuggestions);
  renderCommandPreview(initial.commandPreview || null, { force: true });
  renderUndo(initial.undo || null);
  updateHoldWarnings();

  api.onLevel(onLevel);
  api.onResult(() => {
    app.noticeDismissed = '';
    renderNotice();
  });
  api.onData((data) => applyData(data));
  api.onMics((list) => {
    app.mics = Array.isArray(list) ? list : [];
    renderMicOptions();
  });
  api.onOffline((status) => applyOffline(status));
  api.onSuggestions((payload) => renderSuggestions(payload));
  api.onCommandPreview((payload) => renderCommandPreview(payload));
  api.onUndo((payload) => renderUndo(payload));

  app.initialized = true;
  if (statusFromEvent) applyStatus(statusFromEvent);
  else if (initial.status) applyStatus(initial.status);
  else applyStatus({});

  renderMicOptions();
  openTab('general');
  api.ready();

  try {
    const mics = await api.listMics();
    app.mics = Array.isArray(mics) ? mics : [];
  } catch {
    app.mics = [];
  }
  renderMicOptions();
}

void init();
