'use strict';

const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');

const { whisperLanguage } = require('./config');
const { parseServerJson, ENGLISH_ONLY } = require('./whisper');

const START_TIMEOUT_MS = 20000;
const INFERENCE_TIMEOUT_MS = 120000;
const TAIL_LINES = 30;

function serverArgs(options) {
  const o = options || {};
  const args = ['-m', String(o.modelPath || ''), '-t', String(o.threads || 4)];
  args.push('-l', String(o.language || 'en'));
  args.push('--host', '127.0.0.1', '--port', String(o.port || 8080), '-nt');
  return args;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

function waitForPort(port, timeoutMs, child) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    let timer = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(value);
    };

    const attempt = () => {
      if (settled) return;
      if (child.exitCode !== null || child.signalCode !== null) {
        finish(reject, new Error('Whisper server stopped during startup.'));
        return;
      }
      if (Date.now() > deadline) {
        finish(reject, new Error('Whisper server did not start in time.'));
        return;
      }
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        finish(resolve);
      });
      socket.once('error', () => {
        socket.destroy();
        timer = setTimeout(attempt, 120);
      });
    };

    attempt();
  });
}

// Keeps one whisper-server process alive so each dictation only pays for
// decoding, not model loading. Restarts when the model or language changes.
class EngineServer extends EventEmitter {
  constructor(options) {
    super();
    const o = options || {};
    this.binPath = o.binPath || '';
    this.threads = o.threads || 4;
    this.child = null;
    this.port = 0;
    this.modelPath = '';
    this.language = '';
    this.lastError = '';
    this.tail = [];
    this.starting = null;
  }

  available() {
    return !!this.binPath && fs.existsSync(this.binPath);
  }

  status() {
    return {
      ready: !!this.child,
      modelPath: this.modelPath,
      language: this.language,
      error: this.lastError
    };
  }

  setBinPath(binPath) {
    if (binPath !== this.binPath) {
      this.stop();
      this.binPath = binPath || '';
    }
  }

  effectiveLanguage(language, modelPath) {
    return ENGLISH_ONLY.test(modelPath || '') ? 'en' : whisperLanguage(language || 'en');
  }

  async ensure(modelPath, language) {
    const lang = this.effectiveLanguage(language, modelPath);
    if (this.child && this.modelPath === modelPath && this.language === lang) return;
    if (this.starting) {
      try {
        await this.starting;
      } catch {
        // the retry below reports the real error
      }
      return this.ensure(modelPath, language);
    }
    this.stop();
    if (!this.available()) throw new Error('Whisper server not found.');
    if (!modelPath || !fs.existsSync(modelPath)) throw new Error('Whisper model not found.');
    this.starting = this.start(modelPath, lang);
    try {
      await this.starting;
    } finally {
      this.starting = null;
    }
  }

  async start(modelPath, language) {
    const port = await freePort();
    const child = spawn(this.binPath, serverArgs({ modelPath, language, threads: this.threads, port }), {
      windowsHide: true
    });

    this.child = child;
    this.port = port;
    this.modelPath = modelPath;
    this.language = language;
    this.tail = [];
    this.lastError = '';

    const collect = (chunk) => {
      this.tail.push(String(chunk));
      if (this.tail.length > TAIL_LINES) this.tail.shift();
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('exit', () => {
      if (this.child !== child) return;
      this.child = null;
      this.port = 0;
      this.lastError = this.lastError || 'Whisper server stopped.';
      this.emit('state');
    });

    try {
      await waitForPort(port, START_TIMEOUT_MS, child);
      this.lastError = '';
      this.emit('state');
    } catch (err) {
      this.lastError = err.message + (this.tail.length ? ' ' + this.tail.join('').trim().slice(-200) : '');
      this.stop();
      this.emit('state');
      throw err;
    }
  }

  async transcribe(options) {
    const o = options || {};
    const { modelPath, language, prompt = '', wav, timeoutMs = INFERENCE_TIMEOUT_MS } = o;
    if (!wav || !wav.length) throw new Error('Recording file is missing.');

    await this.ensure(modelPath, language);
    const lang = this.effectiveLanguage(language, modelPath);

    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
    form.append('response_format', 'json');
    form.append('temperature', '0');
    form.append('language', lang);
    if (prompt) form.append('prompt', String(prompt).trim().slice(0, 600));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch('http://127.0.0.1:' + this.port + '/inference', {
        method: 'POST',
        body: form,
        signal: controller.signal
      });
    } catch {
      throw new Error(controller.signal.aborted ? 'Transcription timed out.' : 'Whisper server request failed.');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error('Whisper server error (HTTP ' + res.status + ').');
    return parseServerJson(await res.text());
  }

  stop() {
    const child = this.child;
    this.child = null;
    this.port = 0;
    this.modelPath = '';
    this.language = '';
    if (child) {
      try {
        child.kill();
      } catch {
        // already gone
      }
      this.emit('state');
    }
  }
}

module.exports = { EngineServer, serverArgs };
