'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldRomanize } = require('../src/hinglish');

const HINDI = '\u0939\u093f\u0928\u094d\u0926\u0940';

test('hinglish always romanizes, auto only for Devanagari output', () => {
  assert.equal(shouldRomanize('hinglish', 'namaste'), true);
  assert.equal(shouldRomanize('hinglish', HINDI), true);
  assert.equal(shouldRomanize('auto', 'hello there'), false);
  assert.equal(shouldRomanize('auto', HINDI), true);
  assert.equal(shouldRomanize('auto', ''), false);
  assert.equal(shouldRomanize('auto', null), false);
  assert.equal(shouldRomanize('hi', HINDI), false);
  assert.equal(shouldRomanize('en', HINDI), false);
});
