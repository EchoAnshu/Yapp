'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeEntry, addEntry } = require('../src/history');

test('history accepts raw, clean and command modes', () => {
  assert.equal(sanitizeEntry({ out: 'hello', mode: 'clean' }).mode, 'clean');
  assert.equal(sanitizeEntry({ out: 'hello', mode: 'raw' }).mode, 'raw');
  assert.equal(sanitizeEntry({ out: 'Dear team,', mode: 'command' }).mode, 'command');
  assert.equal(sanitizeEntry({ out: 'hello', mode: 'other' }).mode, 'clean');
});

test('addEntry keeps a command-mode entry', () => {
  const list = addEntry([], { id: 'c1', t: 123, raw: 'make it formal', out: 'Dear team,', secs: 2, mode: 'command' });
  assert.equal(list.length, 1);
  assert.equal(list[0].mode, 'command');
  assert.equal(list[0].out, 'Dear team,');
  assert.equal(list[0].raw, 'make it formal');
});
