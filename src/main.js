'use strict';

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, safeStorage } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Store } = require('./store');
const { sanitizeSettings, sanitizeDictionary, sanitizeSnippets } = require('./config');
const { addEntry, removeEntry, searchHistory, computeStats, countWords } = require('./history');
const { cleanText } = require('./cleanup');
const { analyzeWav, isSilent } = require('./audio');
const { transcribe } = require('./whisper');
const { EngineServer } = require('./engine');
const { transcribeGroq, cleanKey, GROQ_CONSOLE_URL } = require('./cloud');
const { toLatin, shouldRomanize } = require('./hinglish');
const { HelperClient } = require('./helper');
const { Dictation } = require('./dictation');
const { resolveEngine, resolveHelper, pickModel } = require('./paths');
const { codesToVks, keyName, validateHoldKeys } = require('./keys');
const { registerIpc } = require('./ipc');

const APP_ROOT = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');
const RENDERER_FILE = path.join(__dirname, '..', 'renderer', 'index.html');
const REPO_URL = 'https://github.com/EchoAnshu/Yapp';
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
  let server = null;
  let helper = null;
  let dictation = null;
  let win = null;
  let tray = null;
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
    capturingKeys: false
  };

  function iconPath(name) {
    const file = path.join(APP_ROOT, 'assets', name);
    return fs.existsSync(file) ? file : null;
  }

  function broadcast(channel, payload) {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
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

  function engineNotReadyMessage() {
    const settings = store.data.settings;
    if (settings.engine === 'groq') {
      return store.data.cloudKey
        ? 'Saved Groq key could not be read. Re-enter it in Settings.'
        : 'Add your Groq API key in Settings.';
    }
    return settings.language === 'en' || settings.language === 'auto'
      ? 'Speech model not found. Run "npm run setup".'
      : 'Model for this language is not installed. Run "npm run setup -- -Model small".';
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
    return {
      phase: state.phase === 'idle' && busy ? 'processing' : state.phase,
      locked: state.locked,
      queued: state.pipeline,
      helperReady: state.helperReady,
      hookOk: state.hookOk,
      engineReady: engineReady(),
      cloud,
      engine: {
        cliPath: engine.cliPath,
        modelPath,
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
      dictionary: store.data.dictionary,
      snippets: store.data.snippets,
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
    if (next.micName !== before.micName) warmMic();
    if (next.language !== before.language || next.engine !== before.engine) warmServer();
    if (next.startWithWindows !== before.startWithWindows) applyAutoStart(next.startWithWindows);
    refreshTrayMenu();
    pushData();
    syncStatus();
    return next;
  }

  function cleanOptions() {
    const s = store.data.settings;
    return {
      mode: s.cleanup ? 'clean' : 'raw',
      dictionary: store.data.dictionary,
      snippets: store.data.snippets,
      commands: s.commands,
      fillers: s.fillers,
      capitalize: s.capitalize,
      english: s.language === 'en' || s.language === 'auto'
    };
  }

  function buildPrompt() {
    const settings = store.data.settings;
    const words = store.data.dictionary.map((item) => item.to).filter(Boolean).slice(0, 40);
    if (settings.language === 'hinglish') {
      // An explicit roman-script instruction keeps whisper in Latin letters
      // and stops it falling into its silence-hallucination loop on short clips.
      const hint = 'Transcribe Hindi and English exactly as spoken. Write everything in Roman letters, the way people type Hinglish. Example: haan bhai, kal meeting hai. Main theek hoon, aaj meeting nahi hai, kal karte hain.';
      return words.length ? hint + ' ' + words.join(', ') + '.' : hint;
    }
    return words.length ? words.join(', ') + '.' : '';
  }

  async function handleCapture(session) {
    const wavPath = session.wavPath;
    if (session.canceled) {
      removeFile(wavPath);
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
      return;
    }
    if (isSilent(wav)) {
      setError('No speech detected. Check that your microphone is not muted.');
      removeFile(wavPath);
      return;
    }
    const secs = wav.secs;

    state.pipeline += 1;
    syncStatus();
    try {
      const settings = store.data.settings;
      const prompt = buildPrompt();
      let raw = '';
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
        setError('No speech detected. Check that your microphone is not muted.');
        return;
      }
      if (shouldRomanize(settings.language, raw)) raw = toLatin(raw);

      const cleaned = cleanText(raw, cleanOptions());
      const text = cleaned.text;
      if (!text && !cleaned.enter) return;

      if (text) {
        if (settings.autoPaste) helper.paste(text);
        else helper.copy(text);
      }
      if (cleaned.enter) helper.enter();

      const entry = {
        id: Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
        t: Date.now(),
        raw,
        out: text,
        words: countWords(text),
        rw: countWords(raw),
        secs: Math.round(secs * 10) / 10,
        mode: settings.cleanup ? 'clean' : 'raw'
      };
      store.data.history = addEntry(store.data.history, entry);
      commit();
      state.last = { entry, autoPasted: settings.autoPaste && !!text, at: entry.t };
      broadcast('dictation:result', state.last);
      pushData();
      if (state.lastError) setError('');
    } catch (err) {
      setError(err && err.message ? err.message : String(err));
    } finally {
      removeFile(wavPath);
      state.pipeline -= 1;
      syncStatus();
    }
  }

  function restartHelper() {
    if (!helper) return;
    state.helperReady = false;
    state.hookOk = false;
    state.micError = '';
    syncStatus();
    helper.restart(600);
  }

  function createDictation() {
    dictation = new Dictation({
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
      syncStatus();
    });
    dictation.on('capture', (session) => {
      void handleCapture(session);
    });
    dictation.on('error', (message) => {
      setError(message);
      if (/did not (start|stop) in time/i.test(message)) restartHelper();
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
    helper.on('down', () => dictation.onDown());
    helper.on('up', () => dictation.onUp());
    helper.on('cancel', () => dictation.onCancelKey());
    helper.on('recstarted', () => dictation.onRecStarted());
    helper.on('recstopped', () => dictation.onRecStopped());
    helper.on('recerror', (message) => {
      state.micError = message || '';
      dictation.onRecError(message);
      syncStatus();
    });
    helper.on('level', (value) => {
      if (dictation && (dictation.phase === 'recording' || dictation.phase === 'locked')) {
        broadcast('dictation:level', Math.max(0, Math.min(1, value / 1000)));
      }
    });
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
      width: 1000,
      height: 740,
      minWidth: 840,
      minHeight: 620,
      show: false,
      title: 'Yapp',
      backgroundColor: '#f5efe3',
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
        dataFile: store.file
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
        return { valid: valid.length > 0, codes: valid, names: valid.map(keyName) };
      },
      captureKeys: (active) => {
        state.capturingKeys = !!active;
        applyKeys();
        return true;
      },
      cancelDictation: () => {
        if (dictation) dictation.onCancelKey();
        return true;
      },
      toggleDictation: () => {
        if (dictation) dictation.uiToggle();
        return true;
      },
      previewCleanup: (text) => cleanText(String(text == null ? '' : text).slice(0, 5000), cleanOptions()),
      recheckEngine: () => {
        engine = resolveEngine({ appRoot: APP_ROOT });
        if (server) server.setBinPath(engine.serverPath);
        warmServer();
        syncStatus();
        return getStatus();
      },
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
      }
    };
    registerIpc(ipcMain, api, RENDERER_FILE);
  }

  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    if (SMOKE) {
      setTimeout(() => {
        console.error('SMOKE_FAIL renderer did not respond');
        app.exit(1);
      }, 20000);
    }
    engine = resolveEngine({ appRoot: APP_ROOT });
    cleanOldRecordings();
    applyAutoStart(store.data.settings.startWithWindows);
    createServer();
    createDictation();
    createHelper();
    registerApi();
    createWindow();
    createTray();
    warmServer();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.on('will-quit', () => {
    store.flush();
    if (server) server.stop();
    if (helper) helper.stop();
  });
}
