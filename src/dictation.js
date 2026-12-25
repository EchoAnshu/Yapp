'use strict';

const { EventEmitter } = require('events');

const TAP_MS = 280;
const MAX_RECORD_MS = 5 * 60 * 1000;
const START_TIMEOUT_MS = 3000;
const STOP_TIMEOUT_MS = 4000;

// Dictation state machine. It knows nothing about the helper process or
// Electron: callers feed it key/recorder events and it calls startCapture /
// stopCapture and emits 'state', 'capture' and 'error'.
//
//   idle -> starting -> recording -> stopping -> idle
//                 \-> locked ----/  (hands-free after a quick tap, or UI toggle)
class Dictation extends EventEmitter {
  constructor(options) {
    super();
    const o = options || {};
    this.now = o.now || (() => Date.now());
    this.startCapture = o.startCapture;
    this.stopCapture = o.stopCapture || (() => {});
    this.handsFreeEnabled = o.handsFreeEnabled || (() => true);
    this.talkMode = o.talkMode == null ? 'hold' : o.talkMode;
    this.tapMs = o.tapMs == null ? TAP_MS : o.tapMs;
    this.maxRecordMs = o.maxRecordMs == null ? MAX_RECORD_MS : o.maxRecordMs;
    this.startTimeoutMs = o.startTimeoutMs == null ? START_TIMEOUT_MS : o.startTimeoutMs;
    this.stopTimeoutMs = o.stopTimeoutMs == null ? STOP_TIMEOUT_MS : o.stopTimeoutMs;
    this.phase = 'idle';
    this.session = null;
    this.timer = null;
  }

  isLocked() {
    return !!(this.session && this.session.locked);
  }

  setPhase(phase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.emit('state', phase, this.isLocked());
  }

  armTimer(ms, fn) {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      fn();
    }, ms);
    if (this.timer.unref) this.timer.unref();
  }

  clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  getTalkMode() {
    const mode = typeof this.talkMode === 'function' ? this.talkMode() : this.talkMode;
    return mode === 'toggle' ? 'toggle' : 'hold';
  }

  onDown(meta) {
    const mode = this.getTalkMode();
    if (mode === 'toggle') {
      if (this.phase === 'idle') {
        this.begin(true, meta);
      } else if (this.phase === 'starting' || this.phase === 'recording' || this.phase === 'locked') {
        this.requestStop();
      }
      return;
    }
    if (this.phase === 'idle') this.begin(false, meta);
    else if (this.phase === 'starting' || this.phase === 'recording' || this.phase === 'locked') this.requestStop();
  }

  onUp() {
    if (this.getTalkMode() === 'toggle') return;
    const s = this.session;
    if (this.phase === 'locked') {
      this.requestStop();
      return;
    }
    if (!s || (this.phase !== 'starting' && this.phase !== 'recording')) return;
    if (s.canceled || s.stopWhenStarted) return;
    const quick = this.now() - s.downAt < this.tapMs;
    if (quick && this.handsFreeEnabled()) {
      s.locked = true;
      if (this.phase === 'recording') this.setPhase('locked');
    } else {
      this.requestStop();
    }
  }

  onCancelKey() {
    const s = this.session;
    if (this.phase === 'idle' || !s) return;
    s.canceled = true;
    if (this.phase === 'starting') {
      s.stopWhenStarted = true;
      return;
    }
    if (this.phase === 'stopping') return;
    this.stopNow();
  }

  uiToggle(meta) {
    if (this.phase === 'idle') this.begin(true, meta);
    else if (this.phase === 'stopping') this.onCancelKey();
    else this.requestStop();
  }

  onRecStarted() {
    const s = this.session;
    if (!s || this.phase !== 'starting') return;
    s.startedAt = this.now();
    if (s.canceled || s.stopWhenStarted) {
      this.stopNow();
      return;
    }
    this.armTimer(this.maxRecordMs, () => this.requestStop());
    this.setPhase(s.locked ? 'locked' : 'recording');
  }

  onRecStopped() {
    if (this.phase !== 'stopping' || !this.session) return;
    this.finish(!!this.session.canceled);
  }

  onRecError(message) {
    const msg = message || 'Microphone error.';
    if (this.phase === 'idle') {
      this.emit('error', msg);
      return;
    }
    this.finish(true, msg);
  }

  begin(lockOnStart, meta) {
    const context = meta && typeof meta === 'object' ? Object.assign({}, meta) : {};
    let wavPath;
    try {
      wavPath = this.startCapture(context);
    } catch (err) {
      this.emit('error', err && err.message ? err.message : String(err));
      return;
    }
    if (!wavPath) {
      this.emit('error', 'Could not prepare a recording file.');
      return;
    }
    this.session = {
      wavPath,
      downAt: this.now(),
      startedAt: 0,
      stoppedAt: 0,
      locked: !!lockOnStart,
      stopWhenStarted: false,
      canceled: false,
      source: context.source || '',
      target: context.target || null,
      command: !!context.command
    };
    this.armTimer(this.startTimeoutMs, () => {
      if (this.phase === 'starting' && this.session) this.finish(true, 'Microphone did not start in time.');
    });
    this.setPhase('starting');
  }

  requestStop() {
    const s = this.session;
    if (this.phase === 'starting') {
      if (s) s.stopWhenStarted = true;
      return;
    }
    if (this.phase !== 'recording' && this.phase !== 'locked') return;
    this.stopNow();
  }

  stopNow() {
    this.armTimer(this.stopTimeoutMs, () => {
      if (this.phase === 'stopping') this.finish(true, 'Microphone did not stop in time.');
    });
    this.setPhase('stopping');
    try {
      this.stopCapture();
    } catch (err) {
      this.finish(true, err && err.message ? err.message : String(err));
    }
  }

  finish(canceled, errorMessage) {
    const s = this.session;
    this.clearTimer();
    this.session = null;
    this.setPhase('idle');
    if (!s) return;
    if (errorMessage) this.emit('error', errorMessage);
    s.canceled = !!(canceled || s.canceled);
    s.stoppedAt = this.now();
    this.emit('capture', s);
  }
}

module.exports = { Dictation, TAP_MS, MAX_RECORD_MS, START_TIMEOUT_MS, STOP_TIMEOUT_MS };
