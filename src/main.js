'use strict';

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, safeStorage, screen, globalShortcut } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Store } = require('./store');
const { sanitizeSettings, sanitizeDictionary, sanitizeSnippets, sanitizeInstructions } = require('./config');
const { languageClientOptions, buildTranscriptionPrompt, hinglishOutputPlan } = require('./language');
const { addEntry, removeEntry, searchHistory, computeStats, countWords } = require('./history');
const { cleanText, protectSnippets, restoreSnippets, extractTrailingEnter } = require('./cleanup');
const { analyzeWav, isSilent } = require('./audio');
const { transcribe } = require('./whisper');
const { EngineServer } = require('./engine');
const { transcribeGroq, rewriteGroq, writeGroq, testGroqKey: testGroqKeyRequest, cleanKey, GROQ_CONSOLE_URL } = require('./cloud');
const { resolveAppPolicy, describeApp, pasteShortcutFor } = require('./apps');
const { resolveCommandInstruction, parseVoiceCommand } = require('./command');
const { sameTarget, hasWindowIdentity, legacyForegroundTarget, resolvePasteTarget } = require('./target');
const { planSemantic, buildSemanticPrompt, parseSemanticResponse } = require('./semantic');
const { OfflineManager } = require('./offline');
const { toLatin, shouldRomanize } = require('./hinglish');
const { HelperClient } = require('./helper');
const { Dictation } = require('./dictation');
const { resolveEngine, resolveHelper, pickModel } = require('./paths');
const { codesToVks, codesToAccelerator, keyName, validateHoldKeys, validateCommandKeys, holdKeyWarnings } = require('./keys');
const { registerIpc } = require('./ipc');
const { phaseOverlay, processingOverlay, canceledOverlay, errorOverlay, doneOverlay } = require('./quick');

const APP_ROOT = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');
const RENDERER_FILE = path.join(__dirname, '..', 'renderer', 'index.html');
const OVERLAY_FILE = path.join(__dirname, '..', 'renderer', 'overlay.html');
const OVERLAY_PRELOAD = path.join(__dirname, 'overlay-preload.js');
const OVERLAY_WIDTH = 372;
const OVERLAY_HEIGHT = 82;
const OVERLAY_EDGE = 24;
const OVERLAY_DONE_MS = 1700;
const OVERLAY_UNDO_MS = 5000;
const OVERLAY_ERROR_MS = 3400;
const UNDO_WINDOW_MS = 20000;
const MAX_PREVIEW_CHARS = 50000;
const MAX_VOICE_SOURCE = 12000;
const RECENT_DICTATION_LIMIT = 12;
const RECENT_DICTATION_MS = 15 * 60 * 1000;
const OVERLAY_CANCELED_MS = 700;
const PASTE_FOCUS_MS = 260;
const AUTO_STOP_SILENCE_MS = 1800;
const AUTO_STOP_MIN_SPEECH_MS = 500;
const AUTO_STOP_VOICE_LEVEL = 0.018;
const REPO_URL = 'https://github.com/EchoAnshu/Yapp';
const COFFEE_URL = 'https://buymeacoffee.com/semicolonerror';
const SMOKE = process.argv.includes('--smoke');
const AUTO_START_ARG = '--autostart';
const START_HIDDEN = process.argv.includes(AUTO_START_ARG);
const MIN_SECONDS = 0.3;
const TMP_DIR = path.join(os.tmpdir(), 'yapp');
const THREADS = Math.max(2, Math.min(8, (os.cpus() || []).length - 1 || 4));

if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  run();
}

function removeFile(file) {
  const attempt = (left) => {
    try {
      fs.unlinkSync(file);
    } catch {
      if (left > 0) {
        const timer = setTimeout(() => attempt(left - 1), 200);
        if (timer.unref) timer.unref();
      }
    }
  };
  attempt(5);
}

function cleanOldRecordings(maxAgeMs) {
  const age = maxAgeMs == null ? 24 * 60 * 60 * 1000 : maxAgeMs;
  try {
    const cutoff = Date.now() - age;
    for (const name of fs.readdirSync(TMP_DIR)) {
      if (!/^rec-.*\.wav$/.test(name)) continue;
      const file = path.join(TMP_DIR, name);
      if (fs.statSync(file).mtimeMs < cutoff) removeFile(file);
    }
  } catch {
    // nothing to clean
  }
}

function run() {
  if (process.platform === 'win32') app.setAppUserModelId('com.yapp.dictation');

  const store = new Store(path.join(app.getPath('userData'), 'yapp.json'));
  store.load();

  let engine = { cliPath: '', serverPath: '', models: { en: '', multi: '' } };
  let offline = null;
  let server = null;
  let helper = null;
  let dictation = null;
  let win = null;
  let tray = null;
  let overlayWin = null;
  let overlayLoaded = false;
  let overlayState = null;
  let overlayHideTimer = null;
  let quick = null;
  let commandShortcutAccel = '';
  let commandShortcutOk = false;
  let undoTimer = null;
  let quitting = false;

  const state = {
    helperReady: false,
    hookOk: false,
    mics: [],
    micsWaiting: null,
    micError: '',
    lastError: '',
    pipeline: 0,
    phase: 'idle',
    locked: false,
    last: null,
    recentDictations: [],
    capturingKeys: false,
    speechHeardAt: 0,
    silenceSince: 0,
    togglePending: false,
    pendingSuggestions: null,
    commandPreview: null,
    lastRewrite: null
  };

  function resolveEngineNow() {
    return resolveEngine({
      appRoot: APP_ROOT,
      offlineDir: offline ? offline.dir : undefined
    });
  }

  function ensureOffline() {
    if (offline) return offline;
    offline = new OfflineManager({ dir: path.join(app.getPath('userData'), 'offline') });
    offline.on('change', (status) => {
      broadcast('offline:changed', status);
      const next = resolveEngineNow();
      const changed = next.cliPath !== engine.cliPath
        || next.serverPath !== engine.serverPath
        || next.models.en !== engine.models.en
        || next.models.multi !== engine.models.multi;
      if (changed) {
        engine = next;
        if (server) server.setBinPath(engine.serverPath);
        warmServer();
        syncStatus();
      }
    });
    return offline;
  }
  ensureOffline();

  function iconPath(name) {
    const file = path.join(APP_ROOT, 'assets', name);
    return fs.existsSync(file) ? file : null;
  }

  function broadcast(channel, payload) {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  }

  function sendOverlay(channel, payload) {
    if (!overlayWin || overlayWin.isDestroyed() || !overlayLoaded) return;
    overlayWin.webContents.send(channel, payload);
  }

  function overlayDisplay() {
    if (win && !win.isDestroyed()) {
      const bounds = win.getBounds();
      if (bounds.width > 0 && bounds.height > 0) return screen.getDisplayMatching(bounds);
    }
    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  }

  function positionOverlay() {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    const area = overlayDisplay().workArea;
    overlayWin.setBounds({
      x: Math.round(area.x + (area.width - OVERLAY_WIDTH) / 2),
      y: Math.round(area.y + area.height - OVERLAY_HEIGHT - OVERLAY_EDGE),
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT
    });
  }

  function createOverlay() {
    const w = new BrowserWindow({
      width: OVERLAY_WIDTH,
      height: OVERLAY_HEIGHT,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: true,
      hasShadow: false,
      roundedCorners: false,
      title: 'Yapp',
      webPreferences: {
        preload: OVERLAY_PRELOAD,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false,
        backgroundThrottling: false
      }
    });
    overlayWin = w;
    overlayLoaded = false;
    w.setMenu(null);
    w.setAlwaysOnTop(true);
    w.webContents.on('did-finish-load', () => {
      if (overlayWin !== w) return;
      overlayLoaded = true;
      if (!overlayState) return;
      w.webContents.send('overlay:state', overlayState);
      if (!w.isVisible()) w.showInactive();
    });
    w.webContents.on('will-navigate', (event) => event.preventDefault());
    w.webContents.on('will-attach-webview', (event) => event.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.on('closed', () => {
      if (overlayWin !== w) return;
      overlayWin = null;
      overlayLoaded = false;
      overlayState = null;
    });
    w.loadFile(OVERLAY_FILE).catch((err) => {
      console.warn('Yapp: overlay:', err.message);
    });
  }

  function paintOverlay(info) {
    overlayState = info;
    if (!overlayWin || overlayWin.isDestroyed()) createOverlay();
    positionOverlay();
    if (!overlayLoaded) return;
    overlayWin.webContents.send('overlay:state', info);
    if (!overlayWin.isVisible()) overlayWin.showInactive();
  }

  function hideOverlayWindow() {
    overlayState = null;
    if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) overlayWin.hide();
  }

  function paintQuick(q, info) {
    if (!q || quick !== q || !q.active || !info) return;
    paintOverlay(info);
  }

  function startQuick(autoStop, extra) {
    if (overlayHideTimer) {
      clearTimeout(overlayHideTimer);
      overlayHideTimer = null;
    }
    if (quick) quick.active = false;
    quick = Object.assign(
      {
        active: true,
        autoStop: autoStop !== false,
        canceling: false,
        hiddenMain: false,
        steppedAside: false,
        listeningAt: 0,
        heardAt: 0,
        silenceSince: 0,
        mode: 'dictate',
        source: 'key',
        target: null
      },
      extra || {}
    );
    return quick;
  }

  function talkKeyLabel() {
    const names = validateHoldKeys(store.data.settings.holdKeys).map(keyName);
    return names.join(' + ') || 'the key';
  }

  function overlayPhaseOptions(q, extra) {
    const settings = store.data.settings;
    const command = !!(q && q.mode === 'command');
    const autoStopNow = command ? true : !!(q && q.autoStop && state.locked && dictation && dictation.isLocked());
    return Object.assign(
      {
        command,
        autoStop: autoStopNow,
        hold: settings.talkMode === 'hold',
        stopHint: talkKeyLabel() + ' again or Stop',
        elapsedMs: q && q.listeningAt ? Date.now() - q.listeningAt : 0
      },
      extra || {}
    );
  }

  // Every capture gets the same compact overlay, whether it started from the
  // talk key, command shortcut, or the Start button.
  function prepareCaptureOverlay(source, target, autoStop, extra) {
    if (quick && quick.active && dictation && dictation.phase !== 'idle') return quick;
    clearCommandPreview();
    clearUndo();
    const q = startQuick(autoStop !== false, Object.assign({
      mode: 'dictate',
      source: source || 'key',
      target: target || null
    }, extra || {}));
    paintQuick(q, phaseOverlay('starting', overlayPhaseOptions(q, { command: q.mode === 'command' })));
    return q;
  }

  function flashErrorOverlay(message) {
    if (overlayHideTimer) {
      clearTimeout(overlayHideTimer);
      overlayHideTimer = null;
    }
    paintOverlay(errorOverlay(message));
    overlayHideTimer = setTimeout(() => {
      overlayHideTimer = null;
      hideOverlayWindow();
    }, OVERLAY_ERROR_MS);
  }

  function finishQuick(q, info, hideAfterMs) {
    if (!q || quick !== q || !q.active) return;
    q.active = false;
    quick = null;
    paintOverlay(info);
    if (overlayHideTimer) clearTimeout(overlayHideTimer);
    overlayHideTimer = setTimeout(() => {
      overlayHideTimer = null;
      hideOverlayWindow();
    }, hideAfterMs);
  }

  function failQuick(q, message) {
    if (!q || quick !== q || !q.active) return;
    finishQuick(q, errorOverlay(message), OVERLAY_ERROR_MS);
  }

  function flashDoneOverlay(info, hideAfterMs) {
    if (overlayHideTimer) {
      clearTimeout(overlayHideTimer);
      overlayHideTimer = null;
    }
    paintOverlay(info);
    overlayHideTimer = setTimeout(() => {
      overlayHideTimer = null;
      hideOverlayWindow();
    }, hideAfterMs);
  }

  function hideMainForQuick(q) {
    if (q.hiddenMain) return;
    q.hiddenMain = true;
    if (SMOKE || !win || win.isDestroyed()) return;
    if (win.isVisible() && win.isFocused()) {
      if (tray) win.hide();
      else win.minimize();
    }
  }

  async function stepAsideForAction() {
    const overlayVisible = !!(overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible());
    if (overlayVisible) overlayWin.hide();
    if (win && !win.isDestroyed() && win.isVisible() && win.isFocused()) {
      if (tray) win.hide();
      else win.minimize();
    }
    if (!SMOKE) await new Promise((resolve) => setTimeout(resolve, PASTE_FOCUS_MS));
  }

  async function stepAsideForPaste(q) {
    if (q) q.steppedAside = true;
    await stepAsideForAction();
  }

  function playCue(kind) {
    if (!store.data.settings.soundCues) return;
    if (helper && helper.alive) helper.cue(kind);
  }

  function updateQuickPhase(phase) {
    const q = quick;
    if (!q || !q.active) return;
    if (phase === 'recording' || phase === 'locked') {
      if (!q.cueStarted && dictation && dictation.session && !dictation.session.canceled) {
        q.cueStarted = true;
        playCue('start');
      }
      if (!q.listeningAt) q.listeningAt = Date.now();
      hideMainForQuick(q);
    }
    if (phase === 'starting') {
      q.heardAt = 0;
      q.silenceSince = 0;
      state.speechHeardAt = 0;
      state.silenceSince = 0;
    }
    const info = phaseOverlay(phase, overlayPhaseOptions(q, { canceling: q.canceling }));
    if (info) paintQuick(q, info);
  }

  function quickTalkStop() {
    if (!dictation || !quick || !quick.active) return;
    if (dictation.phase === 'starting' || dictation.phase === 'recording' || dictation.phase === 'locked') {
      dictation.requestStop();
    }
  }

  function autoStopEligible() {
    return !!(quick && quick.active && quick.autoStop && state.locked && dictation && dictation.isLocked());
  }

  function noteSpeechLevel(level) {
    if (!dictation) return;
    if (dictation.phase !== 'recording' && dictation.phase !== 'locked') return;
    const autoStop = autoStopEligible();
    if (!autoStop) return;
    const now = Date.now();
    const heard = level >= AUTO_STOP_VOICE_LEVEL;
    if (heard) {
      if (!state.speechHeardAt) state.speechHeardAt = now;
      if (quick && quick.active) quick.heardAt = state.speechHeardAt;
      state.silenceSince = 0;
      if (quick && quick.active) quick.silenceSince = 0;
      return;
    }
    if (!state.speechHeardAt || state.silenceSince) return;
    state.silenceSince = now;
    if (quick && quick.active) quick.silenceSince = now;
  }

  function maybeAutoStop() {
    if (!dictation) return;
    if (dictation.phase !== 'recording' && dictation.phase !== 'locked') return;
    const autoStop = autoStopEligible();
    if (!autoStop || !state.speechHeardAt || !state.silenceSince) return;
    const now = Date.now();
    if (now - state.speechHeardAt < AUTO_STOP_MIN_SPEECH_MS) return;
    if (now - state.silenceSince < AUTO_STOP_SILENCE_MS) return;
    dictation.requestStop();
  }

  function quickTalkCancel() {
    if (!dictation || !quick || !quick.active) return;
    if (dictation.phase === 'idle') {
      finishQuick(quick, canceledOverlay(), OVERLAY_CANCELED_MS);
      return;
    }
    if (dictation.phase === 'stopping') return;
    quick.canceling = true;
    paintQuick(quick, phaseOverlay('stopping', { canceling: true, command: quick.mode === 'command' }));
    dictation.onCancelKey();
  }

  function modelForLanguage() {
    return pickModel(engine, store.data.settings.language);
  }

  function cloudMode() {
    return store.data.settings.engine === 'groq';
  }

  function engineReady() {
    if (cloudMode()) return !!store.data.cloudKey;
    return !!(engine.cliPath && modelForLanguage());
  }

  function commandNotReadyMessage() {
    if (!engineReady()) return engineNotReadyMessage();
    if (!store.data.cloudKey) return 'Add your Groq API key in Settings to use command mode.';
    return '';
  }

  function engineNotReadyMessage() {
    const settings = store.data.settings;
    if (settings.engine === 'groq') {
      return store.data.cloudKey
        ? 'Saved Groq key could not be read. Re-enter it in Settings.'
        : 'Add your Groq API key in Settings.';
    }
    return 'Offline transcription is not installed. Open Settings → Transcription to download it, or switch to Groq.';
  }

  async function cloudKey() {
    const saved = store.data.cloudKey;
    if (!saved) throw new Error('Add your Groq API key in Settings.');
    try {
      const res = await safeStorage.decryptStringAsync(Buffer.from(saved, 'base64'));
      return res.result;
    } catch {
      throw new Error('Saved Groq key could not be read. Re-enter it in Settings.');
    }
  }

  function getStatus() {
    const busy = state.pipeline > 0;
    const settings = store.data.settings;
    const modelPath = modelForLanguage();
    const cloud = { mode: settings.engine, model: settings.groqModel, hasKey: !!store.data.cloudKey };
    const appInfo = legacyForegroundTarget(helper);
    const context = resolveAppPolicy(settings, appInfo);
    return {
      phase: state.phase === 'idle' && busy ? 'processing' : state.phase,
      locked: state.locked,
      queued: state.pipeline,
      helperReady: state.helperReady,
      hookOk: state.hookOk,
      engineReady: engineReady(),
      cloud,
      offline: offline ? offline.status() : null,
      detectedApp: describeApp(appInfo),
      detectedStyle: context.style,
      detectedProfile: context.profile,
      detectedLabel: context.label || '',
      detectedSource: context.source,
      detectedWritingStyle: context.writingStyle,
      detectedLanguage: context.outputLanguage,
      detectedLanguageSource: context.languageSource,
      detectedWritingStyleSource: context.writingStyleSource,
      commandShortcutOk: SMOKE ? true : commandShortcutOk,
      engine: {
        cliPath: engine.cliPath,
        modelPath,
        offlineDir: offline ? offline.dir : '',
        server: server ? server.status() : { ready: false }
      },
      micError: state.micError,
      lastError: state.lastError
    };
  }

  function syncStatus() {
    broadcast('app:status', getStatus());
  }

  function getData() {
    const settings = store.data.settings;
    return {
      settings,
      chordNames: settings.holdKeys.map(keyName),
      commandChordNames: settings.commandKeys.map(keyName),
      dictionary: store.data.dictionary,
      snippets: store.data.snippets,
      instructions: store.data.instructions,
      history: store.data.history,
      stats: computeStats(store.data.history, Date.now())
    };
  }

  function pushData() {
    broadcast('data:changed', getData());
  }

  function setError(message) {
    state.lastError = message || '';
    syncStatus();
  }

  function commit() {
    store.scheduleSave();
  }

  function publicCommandPreview() {
    const p = state.commandPreview;
    if (!p) return null;
    return {
      id: p.id,
      text: p.text,
      source: p.source.slice(0, 600),
      sourceLength: p.source.length,
      instruction: p.instruction,
      label: p.label,
      selected: p.selected,
      app: describeApp(p.app || null)
    };
  }

  function broadcastCommandPreview() {
    broadcast('command:preview', publicCommandPreview());
  }

  function clearCommandPreview() {
    if (!state.commandPreview) return;
    state.commandPreview = null;
    broadcastCommandPreview();
  }

  function showCommandPreview(info) {
    const replace = info.replace && (info.replace.kind === 'selected' || info.replace.kind === 'recent')
      ? {
          kind: info.replace.kind,
          selected: !!info.replace.selected,
          entryId: String(info.replace.entryId || '')
        }
      : null;
    const p = {
      id: crypto.randomBytes(4).toString('hex'),
      at: Date.now(),
      text: String(info.text || ''),
      raw: String(info.raw || ''),
      rawTranscript: String(info.rawTranscript || ''),
      secs: Number(info.secs) || 0,
      source: String(info.source || ''),
      instruction: String(info.instruction || ''),
      label: String(info.label || ''),
      selected: !!info.selected,
      app: info.app || null,
      target: info.target || null,
      replace,
      busy: false
    };
    state.commandPreview = p;
    broadcastCommandPreview();
    return p;
  }

  function undoView() {
    const r = state.lastRewrite;
    if (!r || Date.now() > r.expiresAt) return null;
    return { id: r.id, at: r.at, expiresAt: r.expiresAt };
  }

  function broadcastUndo() {
    broadcast('undo:changed', undoView());
  }

  function clearUndo() {
    const had = !!state.lastRewrite;
    if (undoTimer) {
      clearTimeout(undoTimer);
      undoTimer = null;
    }
    state.lastRewrite = null;
    if (had) broadcastUndo();
  }

  function setUndoState(target, text, restore) {
    if (!target) return;
    if (undoTimer) clearTimeout(undoTimer);
    const id = crypto.randomBytes(4).toString('hex');
    const now = Date.now();
    const restoreSource = restore && restore.source ? normalizeVoiceSource(restore.source) : '';
    const restoreInfo = restoreSource
      ? {
          kind: restore.kind === 'recent' ? 'recent' : 'selected',
          source: restoreSource,
          recentEntryId: restore.recentEntryId || ''
        }
      : null;
    state.lastRewrite = {
      id,
      at: now,
      expiresAt: now + UNDO_WINDOW_MS,
      target,
      text: String(text || ''),
      restore: restoreInfo
    };
    undoTimer = setTimeout(() => {
      undoTimer = null;
      if (state.lastRewrite && state.lastRewrite.id === id) clearUndo();
    }, UNDO_WINDOW_MS + 100);
    if (undoTimer.unref) undoTimer.unref();
    broadcastUndo();
  }

  function normalizeVoiceSource(value) {
    return String(value == null ? '' : value).replace(/\r/g, '').trim().slice(0, MAX_VOICE_SOURCE);
  }

  function pruneRecentDictations(now) {
    const at = now == null ? Date.now() : now;
    state.recentDictations = state.recentDictations.filter((item) => at - item.at <= RECENT_DICTATION_MS);
  }

  function rememberRecentDictation(entry, target, text) {
    if (!entry || !entry.id || !hasWindowIdentity(target)) return;
    const now = Date.now();
    pruneRecentDictations(now);
    state.recentDictations = state.recentDictations.filter((item) => item.id !== entry.id);
    state.recentDictations.unshift({
      id: entry.id,
      entry,
      text: normalizeVoiceSource(text == null ? entry.out : text),
      target: Object.assign({}, target),
      at: now
    });
    if (state.recentDictations.length > RECENT_DICTATION_LIMIT) {
      state.recentDictations.length = RECENT_DICTATION_LIMIT;
    }
  }

  function latestRecentDictation(target, now) {
    if (!target) return null;
    pruneRecentDictations(now);
    return state.recentDictations.find((item) => sameTarget(item.target, target)) || null;
  }

  function forgetRecentDictation(entryId) {
    if (!entryId) return;
    state.recentDictations = state.recentDictations.filter((item) => item.id !== entryId);
  }

  function recordResult(info) {
    const entry = {
      id: Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
      t: Date.now(),
      raw: String(info.rawTranscript || ''),
      out: String(info.text || ''),
      words: countWords(info.text || ''),
      rw: countWords(info.rawTranscript || ''),
      secs: Math.round((Number(info.secs) || 0) * 10) / 10,
      mode: info.mode || 'clean'
    };
    store.data.history = addEntry(store.data.history, entry);
    commit();
    state.last = { entry, autoPasted: !!info.autoPasted, at: entry.t };
    if (info.autoPasted && info.target) rememberRecentDictation(entry, info.target, entry.out);
    broadcast('dictation:result', state.last);
    pushData();
    return entry;
  }

  function micIndexFor(name) {
    if (!name) return -1;
    const found = state.mics.find((mic) => mic.name === name);
    return found ? found.index : -1;
  }

  function warmMic() {
    if (!helper || !helper.ready) return;
    if (dictation && dictation.phase !== 'idle') return;
    helper.warm(micIndexFor(store.data.settings.micName));
  }

  function warmServer() {
    if (!server || SMOKE) return;
    if (cloudMode()) {
      server.stop();
      return;
    }
    const modelPath = modelForLanguage();
    if (!modelPath || !server.available()) return;
    server.ensure(modelPath, store.data.settings.language).catch((err) => {
      console.warn('Yapp: whisper server:', err.message);
    });
  }

  function applyKeys() {
    if (!helper) return;
    helper.setKeys(state.capturingKeys ? [] : codesToVks(store.data.settings.holdKeys));
  }

  function registerCommandShortcut() {
    const next = codesToAccelerator(store.data.settings.commandKeys);
    if (commandShortcutAccel && (state.capturingKeys || commandShortcutAccel !== next)) {
      try { globalShortcut.unregister(commandShortcutAccel); } catch { /* not registered */ }
      commandShortcutAccel = '';
    }
    if (SMOKE || !next || state.capturingKeys) {
      if (!next) commandShortcutOk = false;
      return;
    }
    if (next === commandShortcutAccel && commandShortcutOk) return;
    commandShortcutOk = false;
    try {
      commandShortcutOk = !!globalShortcut.register(next, () => { void startCommand(); });
    } catch {
      commandShortcutOk = false;
    }
    if (commandShortcutOk) commandShortcutAccel = next;
  }

  function applyAutoStart(enabled) {
    if (process.platform !== 'win32') return;
    try {
      app.setLoginItemSettings({
        openAtLogin: !!enabled,
        path: process.execPath,
        args: app.isPackaged ? [AUTO_START_ARG] : [APP_ROOT, AUTO_START_ARG],
        name: 'Yapp'
      });
    } catch (err) {
      console.warn('Yapp: could not update Start with Windows:', err.message);
    }
  }

  function saveSettings(patch) {
    if (!patch || typeof patch !== 'object') return store.data.settings;
    const before = store.data.settings;
    const next = sanitizeSettings(patch, before);
    store.data.settings = next;
    commit();
    if (JSON.stringify(next.holdKeys) !== JSON.stringify(before.holdKeys)) applyKeys();
    if (JSON.stringify(next.commandKeys) !== JSON.stringify(before.commandKeys)) registerCommandShortcut();
    if (next.micName !== before.micName) warmMic();
    if (next.language !== before.language || next.engine !== before.engine) warmServer();
    if (next.startWithWindows !== before.startWithWindows) applyAutoStart(next.startWithWindows);
    refreshTrayMenu();
    pushData();
    syncStatus();
    return next;
  }

  function cleanOptions(context, englishOutput) {
    const s = store.data.settings;
    const policy = context && typeof context === 'object' && context.style
      ? context
      : resolveAppPolicy(s, null);
    const style = policy.style;
    const english =
      typeof englishOutput === 'boolean'
        ? englishOutput
        : policy.outputLanguage === 'english' ||
          (policy.outputLanguage === 'preserve' && (s.language === 'en' || s.language === 'auto'));
    return {
      mode: !s.cleanup || style === 'raw' ? 'raw' : 'clean',
      style,
      dictionary: store.data.dictionary,
      snippets: store.data.snippets,
      commands: s.commands,
      fillers: s.fillers,
      capitalize: s.capitalize,
      smartList: s.smartList,
      english
    };
  }

  function buildPrompt() {
    return buildTranscriptionPrompt(store.data.settings.language, store.data.dictionary);
  }

  function helperSelection(timeoutMs) {
    return new Promise((resolve) => {
      if (!helper || !helper.alive) {
        resolve('');
        return;
      }
      let done = false;
      let timer = null;
      const onSelection = (text) => finish(text);
      const finish = (text) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        helper.removeListener('selection', onSelection);
        resolve(String(text || ''));
      };
      helper.on('selection', onSelection);
      timer = setTimeout(() => finish(''), timeoutMs || 1800);
      if (!helper.copySelection()) finish('');
    });
  }

  async function resolveVoiceCommandSource(target) {
    const checked = await resolvePasteTarget(helper, target, waitForTarget, 700);
    const sourceTarget = checked.target || target;
    const targetVerified = !!(checked.ok && hasWindowIdentity(sourceTarget));
    if (targetVerified) {
      let selected = '';
      try {
        selected = normalizeVoiceSource(await helperSelection(1200));
      } catch {
        selected = '';
      }
      if (selected) {
        return {
          source: selected,
          selected: true,
          target: sourceTarget,
          targetVerified: true,
          replace: { kind: 'selected', selected: true, entryId: '' }
        };
      }
    }
    const recent = latestRecentDictation(sourceTarget || target);
    if (recent && recent.text) {
      return {
        source: recent.text,
        selected: false,
        target: sourceTarget || target,
        targetVerified,
        replace: { kind: 'recent', selected: false, entryId: recent.id }
      };
    }
    return {
      source: '',
      selected: false,
      target: sourceTarget || target,
      targetVerified,
      replace: null,
      error: 'Nothing to rewrite. Select some text or dictate something first.'
    };
  }

  async function waitForTarget(expected, timeoutMs) {
    if (!expected || !helper || !helper.alive) return false;
    const deadline = Date.now() + (timeoutMs == null ? 900 : timeoutMs);
    while (Date.now() <= deadline) {
      let current = null;
      try { current = await helper.current(300); } catch { current = null; }
      if (sameTarget(expected, current)) return true;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    return false;
  }

  function offerSuggestions(items) {
    const dictionary = Array.isArray(store.data.dictionary) ? store.data.dictionary : [];
    const known = new Set(dictionary.map((item) => String(item.from || '').toLowerCase() + '\u0000' + String(item.to || '').toLowerCase()));
    const cleanItems = [];
    for (const item of Array.isArray(items) ? items : []) {
      const from = String(item && item.from != null ? item.from : '').trim();
      const to = String(item && item.to != null ? item.to : '').trim();
      if (!from || !to || from.length > 60 || to.length > 100) continue;
      const key = from.toLowerCase() + '\u0000' + to.toLowerCase();
      if (known.has(key)) continue;
      known.add(key);
      cleanItems.push({ from, to });
      if (cleanItems.length >= 5) break;
    }
    if (!cleanItems.length) return;
    state.pendingSuggestions = {
      id: crypto.randomBytes(4).toString('hex'),
      items: cleanItems,
      at: Date.now()
    };
    broadcast('suggestions:changed', state.pendingSuggestions);
  }

  function resolveSuggestions(selected) {
    const pending = state.pendingSuggestions;
    if (!pending) return { ok: true, added: 0, dictionary: store.data.dictionary };
    const chosen = [];
    for (const candidate of Array.isArray(selected) ? selected : []) {
      let match = null;
      if (typeof candidate === 'number') match = pending.items[candidate] || null;
      else if (candidate && typeof candidate === 'object') {
        match = pending.items.find((item) => item.from === candidate.from && item.to === candidate.to) || null;
      }
      if (match && !chosen.some((item) => item.from === match.from && item.to === match.to)) chosen.push(match);
    }
    const existing = Array.isArray(store.data.dictionary) ? store.data.dictionary.slice() : [];
    const knownFrom = new Set(existing.map((item) => String(item.from || '').toLowerCase()));
    const additions = chosen.filter((item) => !knownFrom.has(item.from.toLowerCase()));
    if (additions.length) {
      store.data.dictionary = sanitizeDictionary(existing.concat(additions));
      commit();
      pushData();
    }
    state.pendingSuggestions = null;
    broadcast('suggestions:changed', null);
    return { ok: true, added: additions.length, dictionary: store.data.dictionary };
  }

  function dismissSuggestions() {
    if (state.pendingSuggestions) {
      state.pendingSuggestions = null;
      broadcast('suggestions:changed', null);
    }
    return true;
  }

  async function startCommand() {
    if (!dictation || state.pipeline > 0 || dictation.phase !== 'idle') return;
    const notReady = commandNotReadyMessage();
    if (notReady) {
      flashErrorOverlay(notReady);
      return;
    }
    let target = null;
    if (helper && helper.alive) {
      try { target = await helper.target(700); } catch { target = null; }
    }
    if (!target) target = legacyForegroundTarget(helper);
    if (quick !== null && quick.active) return;
    if (!dictation || state.pipeline > 0 || dictation.phase !== 'idle') return;
    clearCommandPreview();
    clearUndo();
    const appInfo = target || legacyForegroundTarget(helper) || null;
    const q = startQuick(true, {
      mode: 'command',
      source: 'command',
      target,
      command: { source: '', selected: false, app: appInfo }
    });
    paintQuick(q, phaseOverlay('starting', overlayPhaseOptions(q, { command: true })));
    hideMainForQuick(q);
    await new Promise((resolve) => setTimeout(resolve, PASTE_FOCUS_MS + 180));
    if (quick !== q || !q.active || q.canceling) return;

    let selected = true;
    let source = '';
    try {
      source = await helperSelection();
    } catch {
      source = '';
    }
    if (quick !== q || !q.active || q.canceling) return;
    source = String(source || '').replace(/\r/g, '').trim();
    if (!source) {
      selected = false;
      const last = state.last && state.last.entry;
      source = last ? String(last.out || last.raw || '').trim() : '';
    }
    if (!source) {
      failQuick(q, 'Select some text or dictate something first.');
      return;
    }
    q.command.source = source.slice(0, 12000);
    q.command.selected = selected;
    q.command.app = legacyForegroundTarget(helper) || q.command.app;
    if (!dictation || dictation.phase !== 'idle' || state.pipeline > 0) return;
    dictation.uiToggle({ source: 'command', target, command: true });
  }

  async function handleCapture(session, q) {
    const wavPath = session.wavPath;
    if (session.canceled) {
      removeFile(wavPath);
      if (q) finishQuick(q, canceledOverlay(), OVERLAY_CANCELED_MS);
      return;
    }

    let wavBuffer = null;
    try {
      wavBuffer = fs.readFileSync(wavPath);
    } catch {
      wavBuffer = null;
    }
    const wav = analyzeWav(wavBuffer);
    if (wav.secs < MIN_SECONDS) {
      removeFile(wavPath);
      if (q) failQuick(q, 'Too short. Hold on a moment before stopping.');
      return;
    }
    if (isSilent(wav)) {
      const message = 'No speech detected. Check that your microphone is not muted.';
      setError(message);
      removeFile(wavPath);
      if (q) failQuick(q, message);
      return;
    }
    const secs = wav.secs;
    const command = !!(session.command || (q && q.mode === 'command'));
    let target = session.target || (q && q.target) || null;
    const appInfo = (q && q.command && q.command.app) || target || legacyForegroundTarget(helper) || null;

    state.pipeline += 1;
    syncStatus();
    if (q) paintQuick(q, processingOverlay(cloudMode(), command));
    let notice = '';
    try {
      const settings = store.data.settings;
      const context = resolveAppPolicy(settings, appInfo);
      const prompt = buildPrompt();
      let raw = '';
      let sourceDevanagari = false;
      if (settings.engine === 'groq') {
        raw = await transcribeGroq({
          apiKey: await cloudKey(),
          model: settings.groqModel,
          language: settings.language,
          prompt,
          wav: wavBuffer
        });
      } else {
        const modelPath = modelForLanguage();
        if (!modelPath) throw new Error(engineNotReadyMessage());
        if (server && server.available()) {
          try {
            raw = await server.transcribe({ modelPath, language: settings.language, prompt, wav: wavBuffer });
          } catch (serverErr) {
            if (!engine.cliPath) throw serverErr;
            raw = (await transcribe({
              cliPath: engine.cliPath,
              modelPath,
              wavPath,
              language: settings.language,
              prompt,
              threads: THREADS
            })).raw;
          }
        } else {
          raw = (await transcribe({
            cliPath: engine.cliPath,
            modelPath,
            wavPath,
            language: settings.language,
            prompt,
            threads: THREADS
          })).raw;
        }
      }
      if (!raw) {
        const message = 'No speech detected. Check that your microphone is not muted.';
        setError(message);
        if (q) failQuick(q, message);
        return;
      }
      sourceDevanagari = /[\u0900-\u097F]/.test(String(raw || ''));
      if (shouldRomanize(settings.language, raw) || (context.outputLanguage === 'hinglish' && sourceDevanagari)) {
        raw = toLatin(raw);
      }
      const rawTranscript = raw;
      const voiceCommand = command ? null : parseVoiceCommand(raw, store.data.instructions);

      let text = '';
      let enter = false;
      let mode = 'clean';
      let voiceCommandActive = false;
      let voiceSource = '';
      let voiceInstruction = '';
      let voiceLabel = '';
      let voiceReplace = null;
      if (command) {
        const source = q && q.command ? String(q.command.source || '').trim() : '';
        if (!source) throw new Error('Nothing to rewrite. Select some text or dictate something first.');
        const resolved = resolveCommandInstruction(raw, store.data.instructions);
        const instruction = resolved.instruction;
        if (!instruction) {
          if (q) failQuick(q, 'No command was heard.');
          return;
        }
        if (q && q.command) {
          q.command.instruction = instruction;
          q.command.label = resolved.label;
        }
        text = await rewriteGroq({ apiKey: await cloudKey(), source, instruction });
        mode = 'command';
        if (settings.commandPreview) {
          showCommandPreview({
            text,
            raw: String(raw).trim(),
            rawTranscript,
            secs,
            source,
            instruction,
            label: resolved.label,
            selected: !!(q && q.command && q.command.selected),
            app: appInfo,
            target
          });
          finishQuick(q, doneOverlay('preview'), 1200);
          showWindow();
          return;
        }
      } else if (voiceCommand) {
        if (voiceCommand.external) {
          throw new Error(voiceCommand.external.message);
        }
        if (!store.data.cloudKey) throw new Error('Add your Groq API key in Settings to use command mode.');
        const picked = await resolveVoiceCommandSource(target);
        if (!picked.source) {
          throw new Error(picked.error || 'Nothing to rewrite. Select some text or dictate something first.');
        }
        target = picked.target || target;
        voiceSource = picked.source;
        voiceInstruction = voiceCommand.instruction;
        voiceLabel = voiceCommand.label || '';
        voiceReplace = picked.replace;
        voiceCommandActive = true;
        text = await rewriteGroq({
          apiKey: await cloudKey(),
          source: voiceSource,
          instruction: voiceInstruction
        });
        mode = 'command';
        let previewOnly = !!settings.commandPreview || !picked.targetVerified;
        if (!previewOnly && settings.autoPaste) {
          const recheck = await resolvePasteTarget(helper, target, waitForTarget, 700);
          if (!recheck.ok || !hasWindowIdentity(recheck.target)) {
            previewOnly = true;
          } else {
            target = recheck.target;
            if (voiceReplace && voiceReplace.kind === 'selected') {
              let selectedNow = '';
              try {
                selectedNow = normalizeVoiceSource(await helperSelection(1200));
              } catch {
                selectedNow = '';
              }
              if (!selectedNow || selectedNow !== voiceSource) {
                throw new Error('The selected text changed. Nothing was pasted.');
              }
            }
          }
        }
        if (previewOnly) {
          showCommandPreview({
            text,
            raw: String(raw).trim(),
            rawTranscript,
            secs,
            source: voiceSource,
            instruction: voiceInstruction,
            label: voiceLabel,
            selected: !!picked.selected,
            app: appInfo || target,
            target,
            replace: voiceReplace
          });
          finishQuick(q, doneOverlay('preview'), 1200);
          showWindow();
          return;
        }
      } else {
        const cloudKeyAvailable = !!store.data.cloudKey;
        const hinglishPlan = hinglishOutputPlan(settings, cloudKeyAvailable, {
          outputLanguage: context.outputLanguage,
          romanized: sourceDevanagari
        });
        const hinglishActive = hinglishPlan === 'convert';
        const hinglishCorrect = hinglishPlan === 'correct';
        const hinglishRequest = hinglishActive || hinglishCorrect;
        const keptSpoken = hinglishPlan === 'keep-roman' || hinglishPlan === 'keep-source';
        const plan = planSemantic({ settings, context, hinglishActive, hinglishCorrect });
        let semanticDone = false;

        if (!cloudKeyAvailable) {
          if (hinglishPlan === 'keep-source') {
            notice = 'Kept the original text. Add a Groq API key in Settings to translate or correct it.';
          } else if (hinglishPlan === 'keep-roman') {
            notice = 'Kept Roman text. Add a Groq API key in Settings to translate or correct it.';
          } else if (plan.needsSemantic && plan.applyStyle) {
            notice = 'Used local formatting. Add a Groq API key in Settings to enable AI rewriting.';
          }
        } else if (plan.needsSemantic) {
          try {
            const pre = extractTrailingEnter(raw);
            const protectedInput = protectSnippets(pre.text, store.data.snippets);
            const prompts = buildSemanticPrompt(plan, protectedInput.text, {
              dictionary: store.data.dictionary,
              smartList: settings.smartList,
              suggestCorrections: !hinglishRequest
            });
            const rewritten = await writeGroq({
              apiKey: await cloudKey(),
              system: prompts.system,
              user: prompts.user
            });
            const parsed = parseSemanticResponse(rewritten);
            const restored = restoreSnippets(parsed.text, protectedInput.slots);
            if (!restored.ok) throw new Error('The writing model dropped a snippet placeholder.');
            const post = extractTrailingEnter(restored.text);
            const finalText = cleanText(post.text, { mode: 'raw' }).text;
            const finalEnter = pre.enter || post.enter;
            if (!finalText && !finalEnter) throw new Error('The writing model returned an empty result.');
            text = finalText;
            enter = finalEnter;
            mode = plan.mode === 'raw' ? 'raw' : 'clean';
            semanticDone = true;
            if (!hinglishRequest && parsed.suggestions.length) offerSuggestions(parsed.suggestions);
          } catch (err) {
            const message = err && err.message ? err.message : String(err);
            const keptLabel = /[\u0900-\u097F]/.test(String(raw || '')) ? 'Kept the original text. ' : 'Kept Roman Hinglish. ';
            notice = hinglishRequest ? keptLabel + message : 'Used local formatting. ' + message;
          }
        }

        if (!semanticDone) {
          const englishOutput = hinglishRequest || keptSpoken ? false : null;
          const cleaned = cleanText(raw, cleanOptions(context, englishOutput));
          text = cleaned.text;
          enter = cleaned.enter;
          mode = settings.cleanup && context.style !== 'raw' ? 'clean' : 'raw';
        }
        if (!text && !enter) {
          if (q) failQuick(q, 'Nothing to paste. Only filler words were heard.');
          return;
        }
      }

      const shouldPaste = !!text && settings.autoPaste;
      const needsTarget = shouldPaste || enter;
      let pasteTarget = target;
      let targetOk = false;
      let targetChanged = false;
      if (needsTarget) {
        if (q) await stepAsideForPaste(q);
        const resolved = await resolvePasteTarget(helper, target, waitForTarget, 900);
        pasteTarget = resolved.target;
        targetOk = resolved.ok;
        targetChanged = resolved.changed;
      }
      if (voiceCommandActive && shouldPaste && text && !targetOk) {
        showCommandPreview({
          text,
          raw: String(raw).trim(),
          rawTranscript,
          secs,
          source: voiceSource,
          instruction: voiceInstruction,
          label: voiceLabel,
          selected: !!(voiceReplace && voiceReplace.kind === 'selected'),
          app: appInfo || pasteTarget || target,
          target: pasteTarget || target,
          replace: voiceReplace
        });
        finishQuick(q, doneOverlay('preview'), 1200);
        showWindow();
        return;
      }

      let copied = false;
      let pasted = false;
      let pasteError = '';
      let undidPrevious = false;
      let restoredSource = false;
      let sourceCopied = false;
      if (text) {
        if (shouldPaste && targetOk) {
          try {
            if (voiceCommandActive && voiceReplace && voiceReplace.kind === 'recent') {
              const latest = latestRecentDictation(pasteTarget);
              if (!latest || latest.id !== voiceReplace.entryId) {
                throw new Error('A newer dictation is now the most recent. Nothing was pasted.');
              }
              const undone = await helper.undoAndWait(800);
              if (!undone) throw new Error('Could not replace the previous dictation. Nothing was pasted.');
              undidPrevious = true;
            }
            await helper.pasteAndWait(text, 4000, {
              ctrlShiftV: pasteShortcutFor(pasteTarget || appInfo) === 'ctrl-shift-v'
            });
            pasted = true;
          } catch (err) {
            pasteError = err && err.message ? err.message : String(err);
            if (undidPrevious) {
              try {
                const retry = await resolvePasteTarget(helper, pasteTarget, waitForTarget, 600);
                if (retry.ok) {
                  await helper.pasteAndWait(normalizeVoiceSource(voiceSource), 4000, {
                    ctrlShiftV: pasteShortcutFor(pasteTarget || appInfo) === 'ctrl-shift-v'
                  });
                  restoredSource = true;
                }
              } catch {
                restoredSource = false;
              }
            }
          }
        }
        if (!pasted && !restoredSource) {
          try {
            await helper.copyAndWait(undidPrevious ? normalizeVoiceSource(voiceSource) : text);
            if (undidPrevious) sourceCopied = true;
            else copied = true;
          } catch (err) {
            if (!pasteError) pasteError = err && err.message ? err.message : String(err);
          }
        }
      }
      let enterPressed = false;
      if (enter && targetOk) enterPressed = !!(helper && helper.enter());

      if (targetChanged) {
        notice = text
          ? 'Target changed. Nothing was pasted' + (copied ? ' — text is on the clipboard.' : '.')
          : 'Target changed. Enter was not pressed.';
        if (text && !copied && pasteError) notice += ' ' + pasteError;
      } else if (needsTarget && !targetOk) {
        notice = text
          ? 'No target app was in front. ' + (copied ? 'Text is on the clipboard.' : 'Nothing was pasted.')
          : 'No target app was in front. Enter was not pressed.';
        if (text && !copied && pasteError) notice += ' ' + pasteError;
      } else if (pasteError) {
        if (restoredSource) notice = 'Paste failed; the original dictation was restored. ' + pasteError;
        else if (sourceCopied) notice = 'Paste failed; the original dictation is on the clipboard. ' + pasteError;
        else notice = (pasted ? '' : (copied ? 'Paste failed. Text is on the clipboard. ' : 'Paste failed. ')) + pasteError;
      }

      if (pasted && voiceCommandActive && voiceReplace && voiceReplace.kind === 'recent') {
        forgetRecentDictation(voiceReplace.entryId);
      }
      recordResult({ rawTranscript, text, secs, mode, autoPasted: pasted, target: pasted ? pasteTarget : null });
      const undoAvailable = !!((command || voiceCommandActive) && pasted);
      const undoRestore =
        pasted && voiceCommandActive && voiceReplace
          ? {
              kind: voiceReplace.kind,
              source: voiceSource,
              recentEntryId: state.last && state.last.autoPasted && state.last.entry ? state.last.entry.id : ''
            }
          : null;
      if (undoAvailable) setUndoState(pasteTarget, text, undoRestore);
      if (notice) setError(notice);
      else if (state.lastError) setError('');
      if (q) {
        let outcome;
        if (!text) outcome = enterPressed ? 'enter' : 'failed';
        else if (pasted) outcome = 'pasted';
        else if (copied) outcome = targetChanged ? 'target-changed' : (needsTarget && !targetOk ? 'no-target' : 'copied');
        else outcome = 'failed';
        finishQuick(
          q,
          doneOverlay(outcome, { canUndo: undoAvailable }),
          undoAvailable ? OVERLAY_UNDO_MS : OVERLAY_DONE_MS
        );
      }
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      setError(message);
      if (q) failQuick(q, message);
    } finally {
      removeFile(wavPath);
      state.pipeline -= 1;
      syncStatus();
    }
  }

  async function resolveCommandPreview(payload) {
    const p = state.commandPreview;
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    const action = payload && payload.action;
    if (!p || p.id !== id) return { ok: false, error: 'This rewrite is no longer available.' };
    if (action !== 'insert' && action !== 'copy' && action !== 'discard') {
      return { ok: false, error: 'Unknown preview action.' };
    }
    if (p.busy) return { ok: false, error: 'That rewrite is already being handled.' };
    if (action === 'discard') {
      clearCommandPreview();
      return { ok: true, discarded: true };
    }
    const text = String(payload.text != null ? payload.text : p.text).replace(/\r/g, '').trim().slice(0, MAX_PREVIEW_CHARS);
    if (!text) return { ok: false, error: 'The rewrite is empty.' };
    if (!helper || !helper.alive) return { ok: false, error: 'Voice helper is not running.' };

    p.busy = true;
    try {
      if (action === 'copy') {
        try {
          await helper.copyAndWait(text, 3000);
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : 'Could not copy the rewrite.' };
        }
        recordResult({
          rawTranscript: p.rawTranscript,
          text,
          secs: p.secs,
          mode: 'command',
          autoPasted: false
        });
        if (state.lastError) setError('');
        clearCommandPreview();
        return { ok: true, copied: true, notice: 'Copied to clipboard.' };
      }

      await stepAsideForAction();
      const resolved = await resolvePasteTarget(helper, p.target, waitForTarget, 900);
      const targetOk = resolved.ok;
      const targetChanged = resolved.changed;
      const pasteTarget = resolved.target;
      let pasted = false;
      let copied = false;
      let pasteError = '';
      let undidPrevious = false;
      let restoredSource = false;
      let sourceCopied = false;
      const shortcutTarget = pasteTarget || p.app || p.target;
      const replaceKind = p.replace && (p.replace.kind === 'selected' || p.replace.kind === 'recent') ? p.replace.kind : '';
      if (targetOk) {
        try {
          if (replaceKind === 'selected') {
            let selectedNow = '';
            try {
              selectedNow = normalizeVoiceSource(await helperSelection(1200));
            } catch {
              selectedNow = '';
            }
            if (!selectedNow || selectedNow !== normalizeVoiceSource(p.source)) {
              showWindow();
              return { ok: false, error: 'The selected text changed. Nothing was pasted.' };
            }
          } else if (replaceKind === 'recent') {
            const latest = latestRecentDictation(pasteTarget);
            if (!latest || latest.id !== p.replace.entryId) {
              showWindow();
              return { ok: false, error: 'A newer dictation is now the most recent. Nothing was pasted.' };
            }
            const undone = await helper.undoAndWait(800);
            if (!undone) {
              showWindow();
              return { ok: false, error: 'Could not replace the previous dictation. Nothing was pasted.' };
            }
            undidPrevious = true;
          }
          await helper.pasteAndWait(text, 4000, {
            ctrlShiftV: pasteShortcutFor(shortcutTarget) === 'ctrl-shift-v'
          });
          pasted = true;
          if (replaceKind === 'recent' && p.replace.entryId) forgetRecentDictation(p.replace.entryId);
        } catch (err) {
          pasteError = err && err.message ? err.message : String(err);
          if (undidPrevious) {
            try {
              const retry = await resolvePasteTarget(helper, pasteTarget, waitForTarget, 600);
              if (retry.ok) {
                await helper.pasteAndWait(normalizeVoiceSource(p.source), 4000, {
                  ctrlShiftV: pasteShortcutFor(shortcutTarget) === 'ctrl-shift-v'
                });
                restoredSource = true;
              }
            } catch {
              restoredSource = false;
            }
          }
        }
      }
      if (!pasted && !undidPrevious) {
        try {
          await helper.copyAndWait(text, 3000);
          copied = true;
        } catch (err) {
          if (!pasteError) pasteError = err && err.message ? err.message : String(err);
        }
      } else if (!pasted && undidPrevious && !restoredSource) {
        try {
          await helper.copyAndWait(normalizeVoiceSource(p.source), 3000);
          sourceCopied = true;
        } catch (err) {
          if (!pasteError) pasteError = err && err.message ? err.message : String(err);
        }
      }
      let notice = '';
      if (targetChanged) {
        notice = 'Target changed. Nothing was pasted' + (copied ? ' — text is on the clipboard.' : '.');
        if (text && !copied && pasteError) notice += ' ' + pasteError;
      } else if (!targetOk) {
        notice = 'No target app was in front. ' + (copied ? 'Text is on the clipboard.' : 'Nothing was pasted.');
        if (text && !copied && pasteError) notice += ' ' + pasteError;
      } else if (pasteError) {
        if (restoredSource) notice = 'Paste failed; the original dictation was restored. ' + pasteError;
        else if (sourceCopied) notice = 'Paste failed; the original dictation is on the clipboard. ' + pasteError;
        else notice = (copied ? 'Paste failed. Text is on the clipboard. ' : 'Paste failed. ') + pasteError;
      }
      recordResult({
        rawTranscript: p.rawTranscript,
        text,
        secs: p.secs,
        mode: 'command',
        autoPasted: pasted,
        target: pasted ? pasteTarget : null
      });
      if (notice) setError(notice);
      else if (state.lastError) setError('');
      clearCommandPreview();
      if (pasted) {
        const undoRestore =
          p.replace && p.replace.kind
            ? {
                kind: p.replace.kind,
                source: p.source,
                recentEntryId: state.last && state.last.autoPasted && state.last.entry ? state.last.entry.id : ''
              }
            : null;
        setUndoState(pasteTarget, text, undoRestore);
        flashDoneOverlay(doneOverlay('pasted', { canUndo: true }), OVERLAY_UNDO_MS);
      } else {
        const outcome = copied ? (targetOk ? 'copied' : (targetChanged ? 'target-changed' : 'no-target')) : 'failed';
        flashDoneOverlay(doneOverlay(outcome), OVERLAY_DONE_MS);
      }
      return { ok: true, pasted, copied, targetChanged, notice, undoAvailable: pasted };
    } finally {
      p.busy = false;
    }
  }

  async function undoLastRewrite(source) {
    const fromMain = source !== 'overlay';
    const r = state.lastRewrite;
    if (!r) return { ok: false, error: 'Nothing to undo.' };
    if (Date.now() > r.expiresAt) {
      clearUndo();
      return { ok: false, error: 'The undo window expired.' };
    }
    if (!helper || !helper.alive) {
      const error = 'Voice helper is not running.';
      if (fromMain) setError(error);
      return { ok: false, error };
    }
    await stepAsideForAction();
    const resolved = await resolvePasteTarget(helper, r.target, waitForTarget, 900);
    if (state.lastRewrite !== r) {
      if (fromMain) showWindow();
      return { ok: false, error: 'The last rewrite changed. Nothing was undone.' };
    }
    if (!resolved.ok) {
      const error = 'Target changed. Nothing was undone.';
      if (fromMain) {
        showWindow();
        setError(error);
      } else {
        flashErrorOverlay(error);
      }
      return { ok: false, error };
    }
    const undone = await helper.undoAndWait(800);
    if (!undone) {
      const error = 'Could not send the undo to the target app.';
      if (fromMain) {
        showWindow();
        setError(error);
      } else {
        flashErrorOverlay(error);
      }
      return { ok: false, error };
    }
    let restoreWarning = '';
    if (r.restore && r.restore.kind === 'recent' && r.restore.source) {
      let restored = false;
      try {
        const retry = await resolvePasteTarget(helper, resolved.target, waitForTarget, 600);
        if (retry.ok) {
          await helper.pasteAndWait(r.restore.source, 4000, {
            ctrlShiftV: pasteShortcutFor(retry.target || r.target) === 'ctrl-shift-v'
          });
          restored = true;
        }
      } catch {
        restored = false;
      }
      if (!restored) {
        try {
          await helper.copyAndWait(r.restore.source, 3000);
          restoreWarning = 'Removed the rewrite, but could not restore the original dictation. The original is on the clipboard.';
        } catch {
          restoreWarning = 'Removed the rewrite, but could not restore the original dictation.';
        }
      }
    }
    if (r.restore && r.restore.recentEntryId && r.restore.source) {
      const item = state.recentDictations.find((entry) => entry.id === r.restore.recentEntryId);
      if (item) item.text = r.restore.source;
    }
    clearUndo();
    if (restoreWarning) {
      if (fromMain) {
        showWindow();
        setError(restoreWarning);
      } else {
        flashErrorOverlay(restoreWarning);
      }
      return { ok: false, error: restoreWarning };
    }
    if (fromMain) {
      if (state.lastError) setError('');
      showWindow();
    } else {
      flashDoneOverlay(doneOverlay('undone'), OVERLAY_DONE_MS);
    }
    return { ok: true };
  }

  function restartHelper() {
    if (!helper) return;
    state.helperReady = false;
    state.hookOk = false;
    state.micError = '';
    syncStatus();
    helper.restart(600);
  }

  function handleKeyDown(info) {
    if (!dictation || state.togglePending) return;
    if (dictation.phase !== 'idle') {
      dictation.onDown();
      return;
    }
    const settings = store.data.settings;
    const target = hasWindowIdentity(info) ? info : legacyForegroundTarget(helper);
    prepareCaptureOverlay('key', target, settings.talkMode !== 'toggle');
    dictation.onDown({ source: 'key', target });
  }

  async function toggleDictationFromUi() {
    if (!dictation) return;
    if (dictation.phase !== 'idle') {
      dictation.uiToggle();
      return;
    }
    if (state.togglePending) return;
    state.togglePending = true;
    try {
      let target = null;
      if (helper && helper.alive) {
        try { target = await helper.target(800); } catch { target = null; }
      }
      if (!target) target = legacyForegroundTarget(helper);
      if (!dictation || dictation.phase !== 'idle') return;
      const settings = store.data.settings;
      prepareCaptureOverlay('ui', target, settings.talkMode !== 'toggle' && settings.handsFree);
      dictation.uiToggle({ source: 'ui', target });
    } finally {
      state.togglePending = false;
    }
  }

  function createDictation() {
    dictation = new Dictation({
      talkMode: () => store.data.settings.talkMode,
      startCapture: () => {
        if (!helper || !helper.alive) throw new Error('Voice helper is not running.');
        if (!engineReady()) throw new Error(engineNotReadyMessage());
        fs.mkdirSync(TMP_DIR, { recursive: true });
        cleanOldRecordings(10 * 60 * 1000);
        const wavPath = path.join(TMP_DIR, 'rec-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.wav');
        if (!helper.recStart(wavPath, micIndexFor(store.data.settings.micName))) {
          throw new Error('Voice helper is not running.');
        }
        return wavPath;
      },
      stopCapture: () => helper.recStop(),
      handsFreeEnabled: () => store.data.settings.handsFree
    });

    dictation.on('state', (phase, locked) => {
      state.phase = phase;
      state.locked = !!locked;
      if (phase === 'starting' && state.lastError) state.lastError = '';
      if (helper) helper.cancelArm(phase === 'starting' || phase === 'recording' || phase === 'locked');
      if (phase === 'stopping' && dictation.session && !dictation.session.canceled) playCue('stop');
      syncStatus();
      updateQuickPhase(phase);
    });
    dictation.on('capture', (session) => {
      void handleCapture(session, quick);
    });
    dictation.on('error', (message) => {
      setError(message);
      if (/did not (start|stop) in time/i.test(message)) restartHelper();
      if (quick && quick.active) failQuick(quick, message);
    });
  }

  function createServer() {
    server = new EngineServer({ binPath: engine.serverPath, threads: THREADS });
    server.on('state', () => syncStatus());
  }

  function createHelper() {
    const exe = resolveHelper({ appRoot: APP_ROOT, resourcesPath: app.isPackaged ? process.resourcesPath : undefined });
    helper = new HelperClient(exe);

    helper.on('ready', (hookOk) => {
      state.helperReady = true;
      state.hookOk = !!hookOk;
      state.micError = '';
      applyKeys();
      helper.listMics();
      syncStatus();
    });
    helper.on('unavailable', () => {
      state.helperReady = false;
      state.hookOk = false;
      state.micError = exe ? '' : 'Voice helper not found. Run "npm run build:helper".';
      syncStatus();
    });
    helper.on('exit', () => {
      state.helperReady = false;
      state.hookOk = false;
      syncStatus();
    });
    helper.on('down', (info) => handleKeyDown(info || null));
    helper.on('up', () => { if (dictation) dictation.onUp(); });
    helper.on('cancel', () => {
      if (quick && quick.active) quickTalkCancel();
      else if (dictation) dictation.onCancelKey();
    });
    helper.on('recstarted', () => dictation.onRecStarted());
    helper.on('recstopped', () => dictation.onRecStopped());
    helper.on('recerror', (message) => {
      state.micError = message || '';
      dictation.onRecError(message);
      syncStatus();
    });
    helper.on('level', (value) => {
      if (dictation && (dictation.phase === 'recording' || dictation.phase === 'locked')) {
        const level = Math.max(0, Math.min(1, value / 1000));
        broadcast('dictation:level', level);
        if (quick && quick.active) sendOverlay('overlay:level', level);
        noteSpeechLevel(level);
        maybeAutoStop();
      }
    });
    helper.on('foreground', () => syncStatus());
    helper.on('mics', (list) => {
      state.mics = list;
      broadcast('mics:changed', list);
      if (state.micsWaiting) {
        const done = state.micsWaiting;
        state.micsWaiting = null;
        done(list);
      }
      warmMic();
    });
    helper.on('error', (message) => {
      if (message) setError('Helper: ' + message);
    });
    helper.on('log', (line) => {
      if (!SMOKE) console.log('[helper]', line);
    });

    helper.start();
  }

  function createWindow() {
    win = new BrowserWindow({
      width: 760,
      height: 520,
      minWidth: 680,
      minHeight: 460,
      show: false,
      title: 'Yapp',
      backgroundColor: '#111111',
      icon: iconPath('icon.png') || undefined,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false
      }
    });
    win.setMenu(null);
    win.once('ready-to-show', () => {
      if (!SMOKE && !(START_HIDDEN && tray)) win.show();
    });
    win.on('close', (event) => {
      if (!quitting && tray && !SMOKE) {
        event.preventDefault();
        win.hide();
      }
    });
    win.on('closed', () => {
      win = null;
    });
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-attach-webview', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.loadFile(RENDERER_FILE);
  }

  function showWindow() {
    if (!win) {
      createWindow();
      return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  function createTray() {
    const icon = iconPath('tray.png');
    if (!icon) return;
    try {
      tray = new Tray(nativeImage.createFromPath(icon));
      tray.setToolTip('Yapp');
      refreshTrayMenu();
      tray.on('click', () => showWindow());
    } catch (err) {
      console.warn('Yapp: tray unavailable:', err.message);
      tray = null;
    }
  }

  function refreshTrayMenu() {
    if (!tray) return;
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Yapp', click: () => showWindow() },
      { type: 'separator' },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: !!store.data.settings.startWithWindows,
        click: (item) => { saveSettings({ startWithWindows: !!item.checked }); }
      },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit(); } }
    ]));
  }

  function registerApi() {
    const api = {
      getState: () => ({
        status: getStatus(),
        data: getData(),
        last: state.last,
        version: app.getVersion(),
        platform: process.platform,
        dataFile: store.file,
        languageOptions: languageClientOptions(),
        offline: offline ? offline.status() : null,
        pendingSuggestions: state.pendingSuggestions,
        commandPreview: publicCommandPreview(),
        undo: undoView()
      }),
      ready: () => {
        if (!SMOKE) return;
        console.log('SMOKE_OK');
        quitting = true;
        setTimeout(() => app.quit(), 50);
      },
      setSettings: (patch) => saveSettings(patch),
      setDictionary: (list) => {
        store.data.dictionary = sanitizeDictionary(list);
        commit();
        pushData();
        return store.data.dictionary;
      },
      setSnippets: (list) => {
        store.data.snippets = sanitizeSnippets(list);
        commit();
        pushData();
        return store.data.snippets;
      },
      setInstructions: (list) => {
        store.data.instructions = sanitizeInstructions(list);
        commit();
        pushData();
        return store.data.instructions;
      },
      listHistory: (query) => searchHistory(store.data.history, typeof query === 'string' ? query : ''),
      deleteHistory: (id) => {
        store.data.history = removeEntry(store.data.history, typeof id === 'string' ? id : '');
        commit();
        pushData();
        return true;
      },
      clearHistory: () => {
        store.data.history = [];
        commit();
        pushData();
        return true;
      },
      copyHistory: (id) => {
        const entry = store.data.history.find((item) => item.id === id);
        if (!entry || !entry.out) return false;
        return helper ? helper.copy(entry.out) : false;
      },
      listMics: () => new Promise((resolve) => {
        if (!helper || !helper.ready) {
          resolve(state.mics);
          return;
        }
        let settled = false;
        const done = (list) => {
          if (settled) return;
          settled = true;
          state.micsWaiting = null;
          resolve(list || state.mics);
        };
        state.micsWaiting = done;
        helper.listMics();
        setTimeout(() => done(state.mics), 1500);
      }),
      checkKeys: (codes) => {
        const valid = validateHoldKeys(codes);
        return {
          valid: valid.length > 0,
          codes: valid,
          names: valid.map(keyName),
          warnings: holdKeyWarnings(valid)
        };
      },
      checkCommandKeys: (codes) => {
        const valid = validateCommandKeys(codes);
        const talk = validateHoldKeys(store.data.settings.holdKeys);
        const conflict = valid.length > 0 && talk.length > 0 && talk.every((code) => valid.includes(code));
        return { valid: valid.length > 0 && !conflict, conflict, codes: valid, names: valid.map(keyName) };
      },
      captureKeys: (active) => {
        state.capturingKeys = !!active;
        applyKeys();
        registerCommandShortcut();
        syncStatus();
        return state.capturingKeys;
      },
      cancelDictation: () => {
        if (quick && quick.active) quickTalkCancel();
        else if (dictation) dictation.onCancelKey();
        return true;
      },
      toggleDictation: () => {
        void toggleDictationFromUi();
        return true;
      },
      overlayStop: () => {
        quickTalkStop();
        return true;
      },
      overlayCancel: () => {
        quickTalkCancel();
        return true;
      },
      overlayUndo: () => {
        void undoLastRewrite('overlay');
        return true;
      },
      resolveCommandPreview: (payload) => resolveCommandPreview(payload),
      undoLastRewrite: (payload) => undoLastRewrite(payload && payload.source === 'overlay' ? 'overlay' : 'main'),
      dismissUndo: () => {
        clearUndo();
        return true;
      },
      previewCleanup: (text) => cleanText(String(text == null ? '' : text).slice(0, 5000), cleanOptions()),
      recheckEngine: () => {
        engine = resolveEngineNow();
        if (server) server.setBinPath(engine.serverPath);
        warmServer();
        syncStatus();
        return getStatus();
      },
      offlineStatus: () => (offline ? offline.status() : null),
      offlineInstallEngine: async () => {
        if (!offline) return { ok: false, error: 'Offline storage is unavailable.' };
        try {
          const status = await offline.installEngine();
          return { ok: true, status };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err), status: offline.status() };
        }
      },
      offlineInstallModel: async (key) => {
        if (!offline) return { ok: false, error: 'Offline storage is unavailable.' };
        try {
          const status = await offline.installModel(String(key || ''));
          return { ok: true, status };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err), status: offline.status() };
        }
      },
      offlineCancel: async () => {
        if (offline) await offline.cancel();
        return offline ? offline.status() : null;
      },
      offlineRemove: async () => {
        if (!offline) return { ok: false, error: 'Offline storage is unavailable.' };
        try {
          const status = await offline.remove();
          return { ok: true, status };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err), status: offline.status() };
        }
      },
      offlineOpenFolder: () => {
        if (!offline) return false;
        try { fs.mkdirSync(offline.dir, { recursive: true }); } catch { /* opener will report */ }
        void shell.openPath(offline.dir);
        return true;
      },
      applySuggestions: (items) => resolveSuggestions(items),
      dismissSuggestions: () => dismissSuggestions(),
      copyText: (text) => {
        if (typeof text !== 'string' || !text) return false;
        return helper ? helper.copy(text.slice(0, 20000)) : false;
      },
      setGroqKey: async (value) => {
        const key = cleanKey(typeof value === 'string' ? value : '');
        if (!key) {
          return { ok: false, error: 'That does not look like a Groq API key. It usually starts with "gsk_".' };
        }
        if (!(await safeStorage.isAsyncEncryptionAvailable())) {
          return { ok: false, error: 'Secure storage is unavailable on this system, so the key was not saved.' };
        }
        store.data.cloudKey = (await safeStorage.encryptStringAsync(key)).toString('base64');
        commit();
        syncStatus();
        return { ok: true };
      },
      testGroqKey: async (payload) => {
        const typed = payload && typeof payload === 'object' && typeof payload.key === 'string' ? payload.key : '';
        let key = '';
        if (typed.trim()) {
          key = cleanKey(typed);
          if (!key) {
            return { ok: false, error: 'That does not look like a Groq API key. It usually starts with "gsk_".' };
          }
        } else {
          try {
            key = await cloudKey();
          } catch (err) {
            return { ok: false, error: err && err.message ? err.message : 'Add your Groq API key in Settings.' };
          }
        }
        try {
          const result = await testGroqKeyRequest({ apiKey: key });
          return { ok: true, model: result.model };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : 'Could not test the Groq key.' };
        }
      },
      clearGroqKey: () => {
        store.data.cloudKey = '';
        commit();
        syncStatus();
        return { ok: true };
      },
      openGroq: () => {
        void shell.openExternal(GROQ_CONSOLE_URL);
        return true;
      },
      openDataFolder: () => {
        void shell.openPath(app.getPath('userData'));
        return true;
      },
      openRepo: () => {
        void shell.openExternal(REPO_URL);
        return true;
      },
      openCoffee: () => {
        void shell.openExternal(COFFEE_URL);
        return true;
      }
    };
    registerIpc(ipcMain, api, RENDERER_FILE, OVERLAY_FILE);
  }

  app.on('second-instance', () => showWindow());

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !quitting && !tray) app.quit();
  });

  app.whenReady().then(() => {
    if (SMOKE) {
      setTimeout(() => {
        console.error('SMOKE_FAIL renderer did not respond');
        app.exit(1);
      }, 20000);
    }
    ensureOffline();
    engine = resolveEngineNow();
    cleanOldRecordings();
    applyAutoStart(store.data.settings.startWithWindows);
    createServer();
    createDictation();
    createHelper();
    registerApi();
    createWindow();
    createTray();
    registerCommandShortcut();
    warmServer();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('before-quit', () => {
    quitting = true;
    if (overlayHideTimer) {
      clearTimeout(overlayHideTimer);
      overlayHideTimer = null;
    }
  });

  app.on('will-quit', () => {
    try { globalShortcut.unregisterAll(); } catch { /* not ready */ }
    store.flush();
    if (server) server.stop();
    if (helper) helper.stop();
  });
}
