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

  paste(text) {
    return this.send('PASTE ' + encode(text));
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
      case 'PASTEERR':
      case 'COPYERR':
      case 'ERROR': {
        const kind = cmd === 'RECERROR' ? 'recerror' : cmd === 'PASTEERR' ? 'pasteerr' : cmd === 'COPYERR' ? 'copyerr' : 'error';
        this.emit(kind, rest);
        if (kind !== 'recerror') this.emit('log', cmd + ' ' + rest);
        break;
      }
      case 'FOREGROUND': {
        const parts = decode(rest).split('\t');
        const info = {
          exe: parts[0] || '',
          name: parts[1] || '',
          title: parts.slice(2).join('\t').slice(0, 200)
        };
        if (info.exe || info.name) {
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
      case 'DOWN':
      case 'UP':
      case 'CANCEL':
      case 'RECSTARTED':
      case 'RECSTOPPED':
      case 'PASTED':
      case 'COPIED':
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

module.exports = { HelperClient };
