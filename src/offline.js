'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { execFile } = require('child_process');
const { WHISPER_CLI, WHISPER_SERVER } = require('./paths');

const RELEASE_API = 'https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest';
const ENGINE_ASSET = 'whisper-bin-x64.zip';
const MODEL_BASE = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
const MODELS = {
  en: {
    key: 'en',
    label: 'English only (small.en)',
    fileName: 'ggml-small.en.bin',
    bytes: 487614201,
    url: MODEL_BASE + 'ggml-small.en.bin',
    hint: 'Faster and more accurate for English.'
  },
  multi: {
    key: 'multi',
    label: 'Multilingual (small)',
    fileName: 'ggml-small.bin',
    bytes: 487601967,
    url: MODEL_BASE + 'ggml-small.bin',
    hint: 'For Hinglish, Hindi, and every other language.'
  }
};

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  if (n >= 1024 * 1024) return Math.round(n / (1024 * 1024)) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function dirBytes(dir) {
  let total = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      try {
        if (entry.isDirectory()) total += dirBytes(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
      } catch {
        // skip transient files
      }
    }
  } catch {
    // missing directory
  }
  return total;
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function fileSize(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

function findFileRecursive(dir, name) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return '';
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === String(name).toLowerCase()) return full;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = findFileRecursive(path.join(dir, entry.name), name);
    if (found) return found;
  }
  return '';
}

function psQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function extractZip(zipPath, destDir) {
  return new Promise((resolve, reject) => {
    const command = 'Expand-Archive -LiteralPath ' + psQuote(zipPath) + ' -DestinationPath ' + psQuote(destDir) + ' -Force';
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { windowsHide: true, timeout: 120000 },
      (err) => {
        if (err) reject(new Error('Could not extract the offline engine archive.'));
        else resolve();
      }
    );
  });
}

function looksAborted(err) {
  return !!err && (err.name === 'AbortError' || /aborted|AbortError/i.test(String(err.message || err)));
}

async function* bodyChunks(body) {
  if (!body) return;
  if (typeof body.getReader === 'function') {
    const reader = body.getReader();
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        if (next.value) yield Buffer.from(next.value);
      }
    } finally {
      try { reader.releaseLock(); } catch { /* already released */ }
    }
    return;
  }
  if (typeof body === 'string' || Buffer.isBuffer(body) || ArrayBuffer.isView(body) || body instanceof ArrayBuffer) {
    yield Buffer.from(body);
    return;
  }
  if (typeof body[Symbol.asyncIterator] === 'function') {
    for await (const chunk of body) yield Buffer.from(chunk);
  }
}

class OfflineManager extends EventEmitter {
  constructor(options) {
    super();
    const o = options || {};
    if (!o.dir) throw new Error('OfflineManager needs a storage directory.');
    this.dir = path.resolve(o.dir);
    this.whisperDir = path.join(this.dir, 'whisper');
    this.modelsDir = path.join(this.dir, 'models');
    this.fetchImpl = o.fetchImpl || fetch;
    this.extractImpl = o.extractImpl || extractZip;
    this.busy = false;
    this.task = null;
    this.lastError = '';
    this.controller = null;
    this.releaseCache = null;
  }

  modelStatus(spec) {
    const file = path.join(this.modelsDir, spec.fileName);
    const bytes = fileSize(file);
    return { installed: bytes > 0, bytes: bytes || spec.bytes, path: bytes > 0 ? file : '' };
  }

  status() {
    const cli = path.join(this.whisperDir, WHISPER_CLI);
    const server = path.join(this.whisperDir, WHISPER_SERVER);
    const engineInstalled = isFile(cli);
    return {
      dir: this.dir,
      engineInstalled,
      serverInstalled: isFile(server),
      engineBytes: engineInstalled ? dirBytes(this.whisperDir) : 0,
      engineExpectedBytes: 0,
      engineLabel: ENGINE_ASSET,
      models: Object.fromEntries(
        Object.values(MODELS).map((spec) => [spec.key, Object.assign({}, spec, this.modelStatus(spec))])
      ),
      busy: this.busy,
      task: this.task ? Object.assign({}, this.task) : null,
      error: this.lastError
    };
  }

  emitChange() {
    this.emit('change', this.status());
  }

  setTask(task) {
    this.task = task;
    this.emitChange();
  }

  async cancel() {
    if (this.controller) this.controller.abort();
    if (this.busy) {
      this.lastError = '';
      this.task = null;
      this.busy = false;
      this.controller = null;
      this.emitChange();
    }
  }

  async downloadTo(url, dest, onProgress, controller) {
    let res;
    try {
      res = await this.fetchImpl(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Yapp' },
        signal: controller.signal
      });
    } catch (err) {
      if (looksAborted(err)) throw err;
      throw new Error('Could not reach the download server. Check your internet connection.');
    }
    if (!res || !res.ok) {
      throw new Error('Download failed (HTTP ' + (res ? res.status : '?') + '). Try again in a moment.');
    }
    const total = Number(res.headers && res.headers.get ? res.headers.get('content-length') : 0) || 0;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const part = dest + '.part';
    const out = fs.createWriteStream(part);
    let streamError = null;
    out.on('error', (err) => { streamError = err; });
    let received = 0;
    let done = false;
    try {
      for await (const chunk of bodyChunks(res.body)) {
        if (controller.signal.aborted) {
          const abortErr = new Error('Download canceled.');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        if (streamError) throw streamError;
        received += chunk.length;
        if (!out.write(chunk)) await new Promise((resolve, reject) => {
          out.once('drain', resolve);
          out.once('error', reject);
        });
        if (onProgress) onProgress(received, total);
      }
      if (streamError) throw streamError;
      await new Promise((resolve, reject) => {
        out.once('error', reject);
        out.end(resolve);
      });
      done = true;
    } catch (err) {
      try { out.destroy(); } catch { /* ignore */ }
      try { fs.unlinkSync(part); } catch { /* ignore */ }
      throw err;
    }
    if (!done) throw new Error('Download failed.');
    fs.renameSync(part, dest);
    return received;
  }

  runTask(label, fn, controller) {
    this.busy = true;
    this.lastError = '';
    this.controller = controller;
    this.task = { label, received: 0, total: 0, pct: 0 };
    this.emitChange();
    return fn().catch((err) => {
      if (looksAborted(err)) {
        this.lastError = '';
        throw new Error('Download canceled.');
      }
      this.lastError = err && err.message ? err.message : String(err);
      throw err;
    }).finally(() => {
      if (this.controller === controller) {
        this.busy = false;
        this.controller = null;
        this.task = null;
      }
      this.emitChange();
    }).then(() => this.status());
  }

  async latestEngineUrl() {
    if (this.releaseCache && Date.now() - this.releaseCache.at < 10 * 60 * 1000) return this.releaseCache.url;
    let res;
    try {
      res = await this.fetchImpl(RELEASE_API, {
        headers: { 'User-Agent': 'Yapp', Accept: 'application/vnd.github+json' },
        redirect: 'follow'
      });
    } catch {
      throw new Error('Could not reach GitHub to find the offline engine.');
    }
    if (!res || !res.ok) {
      throw new Error('Could not check the latest whisper.cpp release (HTTP ' + (res ? res.status : '?') + ').');
    }
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error('GitHub returned an unreadable release list.');
    }
    const asset = data && Array.isArray(data.assets)
      ? data.assets.find((item) => item && item.name === ENGINE_ASSET)
      : null;
    if (!asset || typeof asset.browser_download_url !== 'string' || !/^https:\/\/github\.com\//i.test(asset.browser_download_url)) {
      throw new Error('The Windows offline engine was not found in the latest whisper.cpp release.');
    }
    this.releaseCache = { at: Date.now(), url: asset.browser_download_url, size: Number(asset.size) || 0 };
    return this.releaseCache.url;
  }

  async installEngine() {
    if (this.busy) throw new Error('An offline download is already running.');
    const controller = new AbortController();
    return this.runTask('Offline engine', async () => {
      const url = await this.latestEngineUrl();
      const zipPath = path.join(this.dir, ENGINE_ASSET);
      const tempDir = path.join(this.dir, 'extract-tmp');
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
      await this.downloadTo(url, zipPath, (received, total) => {
        this.task = { label: 'Offline engine', received, total, pct: total ? Math.min(100, Math.round((received / total) * 100)) : 0 };
        this.emitChange();
      }, controller);
      await this.extractImpl(zipPath, tempDir, controller.signal);
      const cli = findFileRecursive(tempDir, WHISPER_CLI);
      if (!cli) throw new Error('The downloaded archive did not contain whisper-cli.exe.');
      const sourceDir = path.dirname(cli);
      fs.mkdirSync(this.whisperDir, { recursive: true });
      fs.cpSync(sourceDir, this.whisperDir, { recursive: true, force: true });
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
      try { fs.unlinkSync(zipPath); } catch { /* ignore */ }
      return this.status();
    }, controller);
  }

  async installModel(key) {
    if (this.busy) throw new Error('An offline download is already running.');
    const spec = MODELS[key];
    if (!spec) throw new Error('Unknown offline model.');
    const controller = new AbortController();
    return this.runTask(spec.label, async () => {
      const dest = path.join(this.modelsDir, spec.fileName);
      fs.mkdirSync(this.modelsDir, { recursive: true });
      await this.downloadTo(spec.url, dest, (received, total) => {
        const expected = total || spec.bytes;
        this.task = { label: spec.label, received, total: expected, pct: Math.min(100, Math.round((received / expected) * 100)) };
        this.emitChange();
      }, controller);
      return this.status();
    }, controller);
  }

  async remove() {
    if (this.controller) {
      try { this.controller.abort(); } catch { /* ignore */ }
    }
    this.controller = null;
    this.busy = false;
    this.task = null;
    this.lastError = '';
    try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch (err) {
      this.lastError = err && err.message ? err.message : String(err);
      this.emitChange();
      throw new Error('Could not remove the offline files. Close any app using them and try again.');
    }
    this.emitChange();
    return this.status();
  }
}

module.exports = {
  RELEASE_API,
  ENGINE_ASSET,
  MODEL_BASE,
  MODELS,
  OfflineManager,
  extractZip,
  findFileRecursive,
  formatBytes,
  isFile,
  fileSize
};
