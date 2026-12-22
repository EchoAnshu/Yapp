'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyStyle, cleanText } = require('../src/cleanup');

test('style: email splits long single-block text into paragraphs', () => {
  const out = cleanText('hi team. the meeting moved to friday. please update the deck. thanks for your help.', { style: 'email' }).text;
  assert.equal(out, 'Hi team. The meeting moved to friday.\n\nPlease update the deck. Thanks for your help.');
  assert.equal(applyStyle('One sentence only.', 'email'), 'One sentence only.');
  assert.equal(applyStyle('First sentence. Second sentence.', 'email'), 'First sentence. Second sentence.');
});

test('style: chat joins lines into one message', () => {
  assert.equal(applyStyle('Hello there.\n\nHow are you?', 'chat'), 'Hello there. How are you?');
  assert.equal(cleanText('hey there new line whats up', { style: 'chat' }).text, 'Hey there Whats up');
});

test('style: notes makes a bullet list without doubling existing lists', () => {
  assert.equal(cleanText('buy milk. call mom.', { style: 'notes' }).text, '- Buy milk.\n- Call mom.');
  assert.equal(applyStyle('- one\n- two', 'notes'), '- one\n- two');
  assert.equal(applyStyle('1. one\n2. two', 'notes'), '1. one\n2. two');
});

test('style: prompt adds a Task heading to multi-part text', () => {
  assert.equal(cleanText('hey there. how are you.', { style: 'prompt' }).text, 'Task:\n- Hey there.\n- How are you.');
  assert.equal(applyStyle('Just one short request.', 'prompt'), 'Just one short request.');
  assert.equal(applyStyle('- already\n- listed', 'prompt'), '- already\n- listed');
});

test('style: developer wraps code-like text but leaves prose and lists alone', () => {
  assert.equal(applyStyle('const x = 1;', 'developer'), '```\nconst x = 1;\n```');
  assert.equal(
    applyStyle('function add(a, b) {\n  return a + b;\n}', 'developer'),
    '```\nfunction add(a, b) {\n  return a + b;\n}\n```'
  );
  assert.equal(applyStyle('This is a normal paragraph. It has two sentences.', 'developer'), 'This is a normal paragraph. It has two sentences.');
  assert.equal(applyStyle('First line of prose\nSecond line with more words.', 'developer'), 'First line of prose\nSecond line with more words.');
  assert.equal(applyStyle('- one\n- two', 'developer'), '- one\n- two');
  assert.equal(applyStyle('```js\nconst x = 1;\n```', 'developer'), '```js\nconst x = 1;\n```');
});

test('style: raw skips clean-up and unknown styles are a safe no-op', () => {
  const raw = cleanText('um hello, world', { style: 'raw', fillers: true, commands: true });
  assert.equal(raw.text, 'um hello, world');
  assert.equal(raw.enter, false);
  assert.equal(cleanText('hello world', { style: 'clean' }).text, 'Hello world');
  assert.equal(applyStyle('hello world', 'unknown'), 'hello world');
});
