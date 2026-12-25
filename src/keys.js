'use strict';

const FIXED = {
  ControlLeft: 0xa2, ControlRight: 0xa3, AltLeft: 0xa4, AltRight: 0xa5,
  ShiftLeft: 0xa0, ShiftRight: 0xa1, MetaLeft: 0x5b, MetaRight: 0x5c,
  Space: 0x20, Tab: 0x09, Enter: 0x0d, NumpadEnter: 0x0d, Backspace: 0x08,
  Delete: 0x2e, Insert: 0x2d, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22,
  ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
  CapsLock: 0x14, ScrollLock: 0x91, Pause: 0x13, NumLock: 0x90, ContextMenu: 0x5d,
  Semicolon: 0xba, Equal: 0xbb, Comma: 0xbc, Minus: 0xbd, Period: 0xbe, Slash: 0xbf,
  Backquote: 0xc0, BracketLeft: 0xdb, Backslash: 0xdc, BracketRight: 0xdd, Quote: 0xde,
  NumpadMultiply: 0x6a, NumpadAdd: 0x6b, NumpadSubtract: 0x6d, NumpadDecimal: 0x6e, NumpadDivide: 0x6f
};

const MODIFIERS = new Set(['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);
const MAX_HOLD_KEYS = 3;

const LABELS = {
  ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', MetaLeft: 'Left Win', MetaRight: 'Right Win',
  BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
  Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', NumpadEnter: 'Num Enter',
  ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down', PageUp: 'PgUp', PageDown: 'PgDn',
  CapsLock: 'Caps Lock', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End'
};

function codeToVk(code) {
  if (typeof code !== 'string') return 0;
  if (FIXED[code]) return FIXED[code];
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1].charCodeAt(0);
  if ((m = /^Digit(\d)$/.exec(code))) return 0x30 + Number(m[1]);
  if ((m = /^Numpad(\d)$/.exec(code))) return 0x60 + Number(m[1]);
  if ((m = /^F(\d{1,2})$/.exec(code)) && Number(m[1]) >= 1 && Number(m[1]) <= 24) return 0x6f + Number(m[1]);
  return 0;
}

function isModifierCode(code) {
  return MODIFIERS.has(code);
}

function isValidHoldKey(code) {
  return code !== 'Escape' && codeToVk(code) > 0;
}

function keyName(code) {
  if (LABELS[code]) return LABELS[code];
  const m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1];
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'Num ' + code.slice(6);
  if (/^F\d{1,2}$/.test(code)) return code;
  return String(code || '');
}

function validateHoldKeys(list) {
  const out = [];
  for (const code of Array.isArray(list) ? list : []) {
    if (isValidHoldKey(code) && !out.includes(code)) out.push(code);
    if (out.length >= MAX_HOLD_KEYS) break;
  }
  return out;
}

function codesToVks(codes) {
  return validateHoldKeys(codes).map(codeToVk);
}

function holdKeyWarnings(codes) {
  const warnings = [];
  const keys = validateHoldKeys(codes);
  const numberKey = keys.find((code) => /^(?:Digit|Numpad)\d$/.test(code));
  if (numberKey) warnings.push(keyName(numberKey) + ' can intercept ordinary typing. Use F8 or a modifier combination instead.');
  else if (keys.some((code) => /^Key[A-Z]$/.test(code))) {
    warnings.push('A single letter key can intercept ordinary typing. Use F8 or a modifier combination instead.');
  }
  return warnings;
}

const ACCEL_MODIFIERS = {
  ControlLeft: 'Control', ControlRight: 'Control',
  AltLeft: 'Alt', AltRight: 'Alt',
  ShiftLeft: 'Shift', ShiftRight: 'Shift',
  MetaLeft: 'Super', MetaRight: 'Super'
};

const ACCEL_KEYS = {
  Space: 'Space', Tab: 'Tab', Enter: 'Enter', NumpadEnter: 'Enter', Backspace: 'Backspace',
  Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down'
};

function accelKeyToken(code) {
  if (ACCEL_KEYS[code]) return ACCEL_KEYS[code];
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
  if ((m = /^Digit(\d)$/.exec(code))) return m[1];
  if ((m = /^F(\d{1,2})$/.exec(code)) && Number(m[1]) >= 1 && Number(m[1]) <= 24) return code;
  return '';
}

function validateCommandKeys(list) {
  const keys = validateHoldKeys(list);
  const mods = [];
  const plain = [];
  for (const code of keys) {
    if (isModifierCode(code)) {
      if (!mods.includes(code)) mods.push(code);
    } else if (accelKeyToken(code)) {
      plain.push(code);
    }
  }
  if (!mods.length || plain.length !== 1) return [];
  return mods.concat(plain).slice(0, MAX_HOLD_KEYS);
}

function codesToAccelerator(codes) {
  const keys = validateCommandKeys(codes);
  if (!keys.length) return '';
  const mods = [];
  for (const name of ['Control', 'Alt', 'Shift', 'Super']) {
    if (keys.some((code) => ACCEL_MODIFIERS[code] === name)) mods.push(name);
  }
  const main = keys.find((code) => !ACCEL_MODIFIERS[code]);
  return mods.concat(accelKeyToken(main)).join('+');
}

module.exports = {
  codeToVk,
  isModifierCode,
  isValidHoldKey,
  keyName,
  validateHoldKeys,
  codesToVks,
  holdKeyWarnings,
  validateCommandKeys,
  codesToAccelerator,
  MAX_HOLD_KEYS
};
