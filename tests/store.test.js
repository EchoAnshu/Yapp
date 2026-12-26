'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../src/store');

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-store-'));
  return { dir, file: path.join(dir, 'nested', 'yapp.json') };
}

test('load returns defaults when the file is missing', () => {
  const { dir, file } = tempFile();
  try {
    const store = new Store(file, 5);
    const data = store.load();
    assert.deepEqual(data.settings.holdKeys, ['F8']);
    assert.equal(data.settings.engine, 'groq');
    assert.equal(data.settings.talkMode, 'toggle');
    assert.deepEqual(data.history, []);
    assert.deepEqual(data.dictionary, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('load sanitizes corrupt files', () => {
  const { dir, file } = tempFile();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not json');
    const store = new Store(file, 5);
    store.load();
    assert.equal(store.data.settings.language, 'en');
    assert.deepEqual(store.data.history, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('save writes atomically and load round-trips', () => {
  const { dir, file } = tempFile();
  try {
    const store = new Store(file, 5);
    store.load();
    store.data.settings.autoPaste = false;
    store.data.history = [{ id: 'x', t: 5, raw: 'r', out: 'hello', words: 1, rw: 1, secs: 1, mode: 'clean' }];
    assert.equal(store.save(), true);
    assert.ok(fs.existsSync(file));
    assert.equal(fs.existsSync(file + '.tmp'), false);

    const again = new Store(file, 5);
    again.load();
    assert.equal(again.data.settings.autoPaste, false);
    assert.equal(again.data.history[0].out, 'hello');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('scheduleSave debounces writes', async () => {
  const { dir, file } = tempFile();
  try {
    const store = new Store(file, 20);
    store.load();
    store.data.settings.theme = 'dark';
    store.scheduleSave();
    assert.equal(fs.existsSync(file), false);
    await new Promise((resolve) => setTimeout(resolve, 90));
    assert.equal(fs.existsSync(file), true);
    const again = new Store(file, 5);
    again.load();
    assert.equal(again.data.settings.theme, 'dark');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
