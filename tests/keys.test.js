'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  codeToVk,
  isValidHoldKey,
  keyName,
  validateHoldKeys,
  codesToVks,
  validateCommandKeys,
  codesToAccelerator,
  holdKeyWarnings,
  MAX_HOLD_KEYS
} = require('../src/keys');

test('maps common keys to virtual-key codes', () => {
  assert.equal(codeToVk('KeyA'), 0x41);
  assert.equal(codeToVk('KeyZ'), 0x5a);
  assert.equal(codeToVk('Digit0'), 0x30);
  assert.equal(codeToVk('Digit9'), 0x39);
  assert.equal(codeToVk('Numpad5'), 0x65);
  assert.equal(codeToVk('F1'), 0x70);
  assert.equal(codeToVk('F24'), 0x87);
  assert.equal(codeToVk('ControlLeft'), 0xa2);
  assert.equal(codeToVk('AltRight'), 0xa5);
  assert.equal(codeToVk('Space'), 0x20);
  assert.equal(codeToVk('BracketLeft'), 0xdb);
  assert.equal(codeToVk('F25'), 0);
  assert.equal(codeToVk('NotAKey'), 0);
  assert.equal(codeToVk(undefined), 0);
  assert.equal(codeToVk(42), 0);
});

test('Escape and unknown keys are rejected as hold keys', () => {
  assert.equal(isValidHoldKey('Escape'), false);
  assert.equal(isValidHoldKey('MediaPlayPause'), false);
  assert.equal(isValidHoldKey('F13'), true);
  assert.equal(isValidHoldKey('ControlLeft'), true);
});

test('names are friendly', () => {
  assert.equal(keyName('ControlLeft'), 'Left Ctrl');
  assert.equal(keyName('KeyQ'), 'Q');
  assert.equal(keyName('Digit7'), '7');
  assert.equal(keyName('Numpad3'), 'Num 3');
  assert.equal(keyName('F12'), 'F12');
  assert.equal(keyName('BracketLeft'), '[');
  assert.equal(keyName('Mystery'), 'Mystery');
});

test('validateHoldKeys cleans a chord', () => {
  assert.deepEqual(
    validateHoldKeys(['AltLeft', 'Escape', 'ControlLeft', 'AltLeft', 'Nope', 'KeyX', 'KeyY']),
    ['AltLeft', 'ControlLeft', 'KeyX']
  );
  assert.equal(validateHoldKeys(null).length, 0);
  assert.equal(validateHoldKeys(Array.from({ length: 10 }, (_, i) => 'F' + (i + 1))).length, MAX_HOLD_KEYS);
});

test('codesToVks converts a chord', () => {
  assert.deepEqual(codesToVks(['ControlLeft', 'AltLeft']), [162, 164]);
  assert.deepEqual(codesToVks(['F13']), [0x7c]);
  assert.deepEqual(codesToVks(['Escape']), []);
});

test('validateCommandKeys requires a modifier plus one supported key', () => {
  assert.deepEqual(validateCommandKeys(['KeyM', 'ShiftLeft', 'ControlLeft']), ['ShiftLeft', 'ControlLeft', 'KeyM']);
  assert.deepEqual(validateCommandKeys(['ControlRight', 'Space']), ['ControlRight', 'Space']);
  assert.deepEqual(validateCommandKeys(['MetaLeft', 'F24']), ['MetaLeft', 'F24']);
  assert.deepEqual(validateCommandKeys(['AltLeft', 'Digit0']), ['AltLeft', 'Digit0']);
  assert.deepEqual(validateCommandKeys(['NumpadEnter', 'ControlLeft']), ['ControlLeft', 'NumpadEnter']);
  assert.deepEqual(validateCommandKeys(['KeyM']), []);
  assert.deepEqual(validateCommandKeys(['ControlLeft', 'ShiftLeft']), []);
  assert.deepEqual(validateCommandKeys(['ControlLeft', 'KeyA', 'KeyB']), []);
  assert.deepEqual(validateCommandKeys(['ControlLeft', 'Comma']), []);
  assert.deepEqual(validateCommandKeys(null), []);
});

test('hold-key warnings flag typing keys but not F-keys or modifiers only', () => {
  assert.equal(holdKeyWarnings(['F8']).length, 0);
  assert.equal(holdKeyWarnings(['ControlLeft', 'ShiftLeft']).length, 0);
  assert.equal(holdKeyWarnings(['Escape']).length, 0);
  assert.match(holdKeyWarnings(['Digit7'])[0], /7 can intercept ordinary typing/);
  assert.match(holdKeyWarnings(['Numpad3'])[0], /Num 3 can intercept ordinary typing/);
  assert.match(holdKeyWarnings(['KeyQ'])[0], /single letter key/);
  assert.equal(holdKeyWarnings(['ControlLeft', 'KeyQ']).some((line) => /intercept/.test(line)), true);
  assert.equal(holdKeyWarnings(null).length, 0);
});

test('codesToAccelerator builds canonical Electron accelerators', () => {
  assert.equal(codesToAccelerator(['KeyM', 'ShiftLeft', 'ControlLeft']), 'Control+Shift+M');
  assert.equal(codesToAccelerator(['ControlLeft', 'ShiftLeft', 'KeyM']), 'Control+Shift+M');
  assert.equal(codesToAccelerator(['MetaRight', 'AltRight', 'F5']), 'Alt+Super+F5');
  assert.equal(codesToAccelerator(['ControlLeft', 'Digit9']), 'Control+9');
  assert.equal(codesToAccelerator(['ShiftLeft', 'ArrowUp']), 'Shift+Up');
  assert.equal(codesToAccelerator(['ControlLeft']), '');
  assert.equal(codesToAccelerator([]), '');
});
