'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert/strict');

function loadOverlay() {
  const calls = { stop: 0, cancel: 0, undo: 0 };
  const listeners = {};
  const elements = new Map();
  const bars = [0, 1, 2, 3].map(() => makeElement('bar'));
  let onState = null;
  let onLevel = null;

  function makeElement(id) {
    return {
      id,
      hidden: false,
      disabled: false,
      dataset: {},
      style: {},
      textContent: '',
      listeners: {},
      addEventListener(type, handler) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(handler);
      }
    };
  }

  function getElement(id) {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  }

  const document = {
    getElementById: getElement,
    querySelectorAll(selector) {
      return selector === '.bars i' ? bars : [];
    },
    addEventListener(type, handler) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(handler);
    }
  };
  const window = {
    yappOverlay: {
      stop: () => { calls.stop += 1; },
      cancel: () => { calls.cancel += 1; },
      undo: () => { calls.undo += 1; },
      onState: (handler) => { onState = handler; },
      onLevel: (handler) => { onLevel = handler; }
    }
  };
  const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'overlay.js'), 'utf8');
  vm.runInNewContext(source, {
    window,
    document,
    setInterval: () => 1,
    clearInterval: () => {},
    Date,
    Math,
    Number,
    String,
    Array
  });

  return {
    calls,
    elements: { card: getElement('card'), undo: getElement('undo'), stop: getElement('stop'), cancel: getElement('cancel') },
    render: (info) => onState(info),
    keydown: (event) => {
      for (const handler of listeners.keydown || []) handler(event);
    },
    level: (value) => onLevel(value)
  };
}

test('overlay buttons call Stop, Cancel and Undo once per enabled click', () => {
  const overlay = loadOverlay();
  const listening = { kind: 'listening', title: 'Listening', detail: 'Speak', canStop: true, canCancel: true, canUndo: true, elapsedMs: 0 };

  overlay.level(0.4);
  overlay.render(listening);
  assert.equal(overlay.elements.stop.hidden, false);
  assert.equal(overlay.elements.cancel.hidden, false);
  assert.equal(overlay.elements.undo.hidden, false);

  overlay.elements.stop.listeners.click[0]();
  overlay.elements.stop.listeners.click[0]();
  assert.equal(overlay.calls.stop, 1);
  assert.equal(overlay.elements.stop.disabled, true);

  overlay.render(listening);
  overlay.elements.cancel.listeners.click[0]();
  overlay.elements.cancel.listeners.click[0]();
  assert.equal(overlay.calls.cancel, 1);
  assert.equal(overlay.elements.cancel.disabled, true);

  overlay.render(listening);
  overlay.elements.undo.listeners.click[0]();
  overlay.elements.undo.listeners.click[0]();
  assert.equal(overlay.calls.undo, 1);
  assert.equal(overlay.elements.undo.disabled, true);
});

test('overlay Escape cancels once while Cancel is available', () => {
  const overlay = loadOverlay();
  const listening = { kind: 'listening', title: 'Listening', detail: 'Speak', canStop: true, canCancel: true, elapsedMs: 0 };
  let prevented = 0;
  const escape = (repeat) => ({ key: 'Escape', repeat, preventDefault: () => { prevented += 1; } });

  overlay.render(listening);
  overlay.keydown(escape(true));
  assert.equal(overlay.calls.cancel, 0);
  assert.equal(prevented, 0);
  overlay.keydown(escape(false));
  overlay.keydown(escape(false));
  assert.equal(overlay.calls.cancel, 1);
  assert.equal(prevented, 1);

  overlay.render({ kind: 'done', title: 'Pasted', detail: 'Ready', canCancel: false });
  overlay.keydown(escape(false));
  assert.equal(overlay.calls.cancel, 1);
  assert.equal(prevented, 1);

  overlay.render({ kind: 'starting', title: 'Starting…', detail: 'Getting ready', canCancel: true });
  overlay.elements.cancel.hidden = false;
  overlay.elements.cancel.disabled = false;
  let hiddenPrevented = 0;
  overlay.keydown({ key: 'Enter', repeat: false, preventDefault: () => { hiddenPrevented += 1; } });
  assert.equal(hiddenPrevented, 0);
  assert.equal(overlay.calls.cancel, 1);
  overlay.render({ kind: 'done', title: 'Done', detail: 'Done', canCancel: false });
});
