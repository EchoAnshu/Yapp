'use strict';

const { spawn } = require('child_process');
const EventEmitter = require('events');

const MAX_BUFFER = 1024 * 1024;
const RESTART_MIN_MS = 1000;
const RESTART_MAX_MS = 10000;

function encode(text) {
  return Buffer.from(String(text == null ? '' : text), 'utf8').toString('base64');
}

function decode(text) {
  return Buffer.from(String(text || ''), 'base64').toString('utf8');
}

function parseTarget(encoded) {
  if (!encoded || encoded === '-') return null;
  const decoded = decode(encoded);
  const parts = decoded.split(decoded.includes('\u001f') ? '\u001f' : '\t');
  const info = {
    exe: parts[0] || '',
    name: parts[1] || '',
    title: String(parts[2] || '').slice(0, 300),
    pid: parts.length > 3 ? Number(parts[3]) || 0 : 0,
    hwnd: parts.length > 4 ? Number(parts[4]) || 0 : 0
  };
  return info.exe || info.name || info.title ? info : null;
}

function encodeTarget(target) {
  const t = target || {};
  return encode([t.exe || '', t.name || '', t.title || '', Number(t.pid) || 0, Number(t.hwnd) || 0].join('\u001f'));
}

class HelperClient extends EventEmitter {
  constructor(exePath) {
    super();
    this.exePath = exePath;
    this.proc = null;
    this.buffer = '';
    this.ready = false;
    this.hookOk = false;
    this.stopping = false;
    this.backoff = RESTART_MIN_MS;
    this.restartTimer = null;
    this.micBuffer = null;
    this.foreground = null;
    this.pending = new Map();
    this.nextRequestId = 1;
  }

  rejectPending(reason) {
    const entries = Array.from(this.pending.values());
    this.pending.clear();
    for (const entry of entries) {
      if (entry.timer) clearTimeout(entry.timer);
      if (entry.nullOnTimeout) entry.resolve(null);
      else entry.reject(new Error(reason || 'Helper request canceled.'));
    }
  }

  makeRequestId() {
    return 'r' + (this.nextRequestId++);
  }

  registerRequest(kind, id, timeoutMs, options) {
    const o = options || {};
    return new Promise((resolve, reject) => {
      let timer = null;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (this.pending.get(kind + ':' + id)) {
            this.pending.delete(kind + ':' + id);
            if (o.nullOnTimeout) resolve(null);
            else reject(new Error(o.timeoutMessage || 'The voice helper did not respond in time.'));
          }
        }, timeoutMs);
        if (timer.unref) timer.unref();
      }
      this.pending.set(kind + ':' + id, { resolve, reject, timer, nullOnTimeout: !!o.nullOnTimeout });
    });
  }

  settleRequest(kind, id, ok, payload, legacyEvent, legacyErrorKind) {
    const key = kind + ':' + id;
    const request = id ? this.pending.get(key) : null;
    if (request) {
      this.pending.delete(key);
      if (request.timer) clearTimeout(request.timer);
      if (ok) {
        if (kind === 'target' || kind === 'current') request.resolve(payload || null);
        else if (kind === 'focus' || kind === 'undo') request.resolve(payload === true);
        else request.resolve(true);
      } else request.reject(new Error(payload || 'The voice helper could not complete that action.'));
      return true;
    }
    if (!id) {
      if (legacyEvent) this.emit(legacyEvent);
      else if (legacyErrorKind) {
        this.emit(legacyErrorKind, payload);
        if (legacyErrorKind !== 'recerror') this.emit('log', (legacyErrorKind === 'pasteerr' ? 'PASTEERR ' : 'COPYERR ') + payload);
      }
      return true;
    }
    return false;
  }

  target(timeoutMs) {
    if (!this.alive) return Promise.resolve(null);
    const id = this.makeRequestId();
    const promise = this.registerRequest('target', id, timeoutMs == null ? 1200 : timeoutMs, { nullOnTimeout: true });
    if (!this.send('TARGET ' + id)) {
      this.settleRequest('target', id, true, null);
      return promise;
    }
    return promise;
  }

  current(timeoutMs) {
    if (!this.alive) return Promise.resolve(null);
    const id = this.makeRequestId();
    const promise = this.registerRequest('current', id, timeoutMs == null ? 800 : timeoutMs, { nullOnTimeout: true });
    if (!this.send('CURRENT ' + id)) {
      this.settleRequest('current', id, true, null);
      return promise;
    }
    return promise;
  }

  focusTarget(target, timeoutMs) {
    if (!this.alive || !target || !Number(target.hwnd)) return Promise.resolve(false);
    const id = this.makeRequestId();
    const promise = this.registerRequest('focus', id, timeoutMs == null ? 800 : timeoutMs, { nullOnTimeout: true });
    if (!this.send('FOCUS ' + id + ' ' + encodeTarget(target))) {
      this.settleRequest('focus', id, true, false);
      return promise;
    }
    return promise;
  }

  pasteAndWait(text, timeoutMs, options) {
    if (!this.alive) return Promise.reject(new Error('Voice helper is not running.'));
    const id = this.makeRequestId();
    const shiftV = !!(options && options.ctrlShiftV);
    const promise = this.registerRequest('paste', id, timeoutMs == null ? 4000 : timeoutMs, {
      timeoutMessage: 'Paste timed out. Your text is on the clipboard.'
    });
    if (!this.send('PASTE ' + (shiftV ? '-s ' : '') + id + ' ' + encode(text))) {
      this.settleRequest('paste', id, false, 'Paste could not be sent.');
    }
    return promise;
  }

  undoAndWait(timeoutMs) {
    if (!this.alive) return Promise.resolve(false);
    const id = this.makeRequestId();
    const promise = this.registerRequest('undo', id, timeoutMs == null ? 1000 : timeoutMs, { nullOnTimeout: true });
    if (!this.send('UNDO ' + id)) {
      this.settleRequest('undo', id, true, false);
      return promise;
    }
    return promise;
  }

  copyAndWait(text, timeoutMs) {
    if (!this.alive) return Promise.reject(new Error('Voice helper is not running.'));
    const id = this.makeRequestId();
    const promise = this.registerRequest('copy', id, timeoutMs == null ? 3000 : timeoutMs, {
      timeoutMessage: 'Copy timed out.'
    });
    if (!this.send('COPY ' + id + ' ' + encode(text))) {
      this.settleRequest('copy', id, false, 'Copy could not be sent.');
    }
    return promise;
  }

  get alive() {
    return !!this.proc;
  }

  start() {
    this.stopping = false;
    if (this.proc || !this.exePath) return;

    let proc;
    try {
      proc = spawn(this.exePath, [String(process.pid)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (err) {
      this.emit('unavailable', err.message);
      this.scheduleRestart();
      return;
    }

    this.proc = proc;
    this.buffer = '';
    this.ready = false;

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      if (this.proc === proc) this.onData(chunk);
    });
    proc.stdin.on('error', () => {});
    proc.on('error', (err) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.ready = false;
      this.rejectPending('Voice helper stopped.');
      this.emit('unavailable', err.message);
      if (!this.stopping) this.scheduleRestart();
    });
    proc.on('exit', () => {
      if (this.proc !== proc) return;
      const wasReady = this.ready;
      this.proc = null;
      this.ready = false;
      this.hookOk = false;
      this.foreground = null;
      this.rejectPending('Voice helper stopped.');
      if (wasReady) this.emit('exit');
      if (!this.stopping) this.scheduleRestart();
    });
  }

  scheduleRestart() {
    if (this.stopping || this.restartTimer) return;
    const delay = this.backoff;
    this.backoff = Math.min(this.backoff * 2, RESTART_MAX_MS);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.start();
    }, delay);
    if (this.restartTimer.unref) this.restartTimer.unref();
  }

  stop() {
    this.stopping = true;
    this.rejectPending('Voice helper stopped.');
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const proc = this.proc;
    if (!proc) return;
    this.send('QUIT');
    const timer = setTimeout(() => {
      if (this.proc === proc) {
        try { proc.kill(); } catch { /* already gone */ }
      }
    }, 500);
    if (timer.unref) timer.unref();
  }

  restart(delayMs) {
    const old = this.proc;
    this.proc = null;
    this.ready = false;
    this.hookOk = false;
    this.buffer = '';
    this.micBuffer = null;
    this.foreground = null;
    this.stopping = false;
    this.backoff = RESTART_MIN_MS;
    this.rejectPending('Voice helper restarted.');
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (old) {
      try { old.kill(); } catch { /* already gone */ }
    }
    const delay = typeof delayMs === 'number' && delayMs >= 0 ? delayMs : 0;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.start();
    }, delay);
    if (this.restartTimer.unref) this.restartTimer.unref();
  }

  send(line) {
    const proc = this.proc;
    if (!proc || !proc.stdin || proc.stdin.destroyed) return false;
    try {
      proc.stdin.write(line + '\n');
      return true;
    } catch {
      return false;
    }
  }

  setKeys(vks) {
    return this.send('SETKEY ' + (Array.isArray(vks) ? vks.join(',') : ''));
  }

  listMics() {
    return this.send('MICS');
  }

  warm(deviceIndex) {
    const index = Number.isInteger(deviceIndex) ? deviceIndex : -1;
    return this.send('WARM ' + index);
  }

  recStart(wavPath, deviceIndex) {
    const index = Number.isInteger(deviceIndex) && deviceIndex >= 0 ? deviceIndex : -1;
    return this.send('RECSTART ' + encode(wavPath) + ' ' + index);
  }

  recStop() {
    return this.send('RECSTOP');
  }

  cancelArm(on) {
    return this.send('CANCELARM ' + (on ? '1' : '0'));
  }

  paste(text, options) {
    const shiftV = !!(options && options.ctrlShiftV);
    return this.send('PASTE ' + (shiftV ? '-s ' : '') + encode(text));
  }

  undo() {
    return this.send('UNDO');
  }

  cue(kind) {
    if (kind !== 'start' && kind !== 'stop') return false;
    return this.send('CUE ' + kind);
  }

  copySelection() {
    return this.send('GETSELECTION');
  }

  copy(text) {
    return this.send('COPY ' + encode(text));
  }

  enter() {
    return this.send('ENTER');
  }

  tab() {
    return this.send('TAB');
  }

  onData(chunk) {
    this.buffer += chunk;
    let index;
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, '');
      this.buffer = this.buffer.slice(index + 1);
      if (line.trim()) this.handleLine(line.trim());
    }
    if (this.buffer.length > MAX_BUFFER) {
      this.buffer = '';
      this.emit('error', 'Helper sent malformed output.');
    }
  }

  handleLine(line) {
    const space = line.indexOf(' ');
    const cmd = space < 0 ? line : line.slice(0, space);
    const rest = space < 0 ? '' : line.slice(space + 1);

    switch (cmd) {
      case 'READY':
        this.onReady(rest === '1');
        break;
      case 'LEVEL':
        this.emit('level', Number(rest) || 0);
        break;
      case 'MIC':
        if (this.micBuffer) {
          const gap = rest.indexOf(' ');
          if (gap > 0) {
            this.micBuffer.push({
              index: Number(rest.slice(0, gap)) || 0,
              name: Buffer.from(rest.slice(gap + 1), 'base64').toString('utf8')
            });
          }
        }
        break;
      case 'MICS_BEGIN':
        this.micBuffer = [];
        break;
      case 'MICS_END': {
        const list = this.micBuffer || [];
        this.micBuffer = null;
        this.emit('mics', list);
        break;
      }
      case 'RECERROR':
      case 'ERROR': {
        const kind = cmd === 'RECERROR' ? 'recerror' : 'error';
        this.emit(kind, rest);
        if (kind !== 'recerror') this.emit('log', cmd + ' ' + rest);
        break;
      }
      case 'PASTEERR':
      case 'COPYERR': {
        const kind = cmd === 'PASTEERR' ? 'paste' : 'copy';
        const errorKind = cmd === 'PASTEERR' ? 'pasteerr' : 'copyerr';
        const gap = rest.indexOf(' ');
        const id = gap < 0 ? rest : rest.slice(0, gap);
        const reason = gap < 0 ? '' : rest.slice(gap + 1);
        if (id && this.pending.has(kind + ':' + id)) {
          this.settleRequest(kind, id, false, reason || cmd);
        } else {
          this.settleRequest(kind, '', false, rest, null, errorKind);
        }
        break;
      }
      case 'FOREGROUND': {
        const parsed = parseTarget(rest);
        if (parsed && (parsed.exe || parsed.name)) {
          const info = { exe: parsed.exe, name: parsed.name, title: parsed.title };
          this.foreground = info;
          this.emit('foreground', info);
        }
        break;
      }
      case 'SELECTION':
        this.emit('selection', decode(rest));
        break;
      case 'SELECTION_EMPTY':
        this.emit('selection', '');
        break;
      case 'TARGET':
      case 'CURRENT': {
        const gap = rest.indexOf(' ');
        const id = gap < 0 ? rest : rest.slice(0, gap);
        const encoded = gap < 0 ? '' : rest.slice(gap + 1).trim();
        if (id && this.pending.has(cmd.toLowerCase() + ':' + id)) {
          this.settleRequest(cmd.toLowerCase(), id, true, encoded ? parseTarget(encoded) : null);
        } else if (!id) {
          this.emit('log', line);
        }
        break;
      }
      case 'PASTED':
      case 'COPIED': {
        const kind = cmd === 'PASTED' ? 'paste' : 'copy';
        const id = rest.trim();
        if (!id) this.settleRequest(kind, '', true, true, cmd.toLowerCase());
        else if (!this.settleRequest(kind, id, true, true)) this.emit('log', line);
        break;
      }
      case 'FOCUSED':
      case 'FOCUSERR': {
        const ok = cmd === 'FOCUSED';
        const gap = rest.indexOf(' ');
        const id = (gap < 0 ? rest : rest.slice(0, gap)).trim();
        if (!id || !this.settleRequest('focus', id, true, ok)) this.emit('log', line);
        break;
      }
      case 'UNDONE': {
        const id = rest.trim();
        if (!id || !this.settleRequest('undo', id, true, true)) this.emit('log', line);
        break;
      }
      case 'DOWN': {
        const info = rest ? parseTarget(rest) : null;
        if (info) {
          this.foreground = info;
          this.emit('foreground', info);
          this.emit('down', info);
        } else {
          this.foreground = null;
          this.emit('down');
        }
        break;
      }
      case 'UP':
      case 'CANCEL':
      case 'RECSTARTED':
      case 'RECSTOPPED':
        this.emit(cmd.toLowerCase());
        break;
      default:
        this.emit('log', line);
    }
  }

  onReady(hookOk) {
    this.ready = true;
    this.hookOk = hookOk;
    this.backoff = RESTART_MIN_MS;
    this.emit('ready', hookOk);
  }
}

module.exports = { HelperClient, parseTarget };
