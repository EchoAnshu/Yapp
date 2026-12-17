'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveEngine, resolveHelper, pickModel } = require('../src/paths');

function touch(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '');
}

test('resolveEngine finds nothing in an empty layout', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-paths-'));
  try {
    const res = resolveEngine({ appRoot: path.join(dir, 'app'), home: path.join(dir, 'home'), env: {} });
    assert.deepEqual(res, { cliPath: '', serverPath: '', models: { en: '', multi: '' } });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveEngine prefers env, then app, then home', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-paths-'));
  try {
    const home = path.join(dir, 'home');
    const app = path.join(dir, 'app');
    touch(path.join(home, 'whisper', 'bin', 'whisper-cli.exe'));
    touch(path.join(home, 'whisper', 'bin', 'whisper-server.exe'));
    touch(path.join(home, 'whisper', 'ggml-small.en.bin'));
    touch(path.join(home, 'whisper', 'ggml-base.en.bin'));
    touch(path.join(home, 'whisper', 'ggml-small.bin'));

    let res = resolveEngine({ appRoot: app, home, env: {} });
    assert.equal(res.cliPath, path.resolve(path.join(home, 'whisper', 'bin', 'whisper-cli.exe')));
    assert.equal(res.serverPath, path.resolve(path.join(home, 'whisper', 'bin', 'whisper-server.exe')));
    assert.equal(res.models.en, path.resolve(path.join(home, 'whisper', 'ggml-small.en.bin')));
    assert.equal(res.models.multi, path.resolve(path.join(home, 'whisper', 'ggml-small.bin')));

    touch(path.join(app, 'bin', 'whisper', 'whisper-cli.exe'));
    touch(path.join(app, 'bin', 'whisper', 'whisper-server.exe'));
    touch(path.join(app, 'bin', 'models', 'ggml-base.en.bin'));
    touch(path.join(app, 'bin', 'models', 'ggml-base.bin'));
    res = resolveEngine({ appRoot: app, home, env: {} });
    assert.equal(res.cliPath, path.resolve(path.join(app, 'bin', 'whisper', 'whisper-cli.exe')));
    assert.equal(res.serverPath, path.resolve(path.join(app, 'bin', 'whisper', 'whisper-server.exe')));
    assert.equal(res.models.en, path.resolve(path.join(app, 'bin', 'models', 'ggml-base.en.bin')));
    assert.equal(res.models.multi, path.resolve(path.join(app, 'bin', 'models', 'ggml-base.bin')));

    const envCli = path.join(dir, 'custom', 'whisper-cli.exe');
    const envServer = path.join(dir, 'custom', 'whisper-server.exe');
    const envModel = path.join(dir, 'custom', 'ggml-medium.bin');
    touch(envCli);
    touch(envServer);
    touch(envModel);
    res = resolveEngine({
      appRoot: app,
      home,
      env: {
        YAPP_WHISPER_CLI: envCli,
        YAPP_WHISPER_SERVER: envServer,
        YAPP_WHISPER_MODEL: envModel
      }
    });
    assert.equal(res.cliPath, path.resolve(envCli));
    assert.equal(res.serverPath, path.resolve(envServer));
    assert.equal(res.models.en, path.resolve(envModel));
    assert.equal(res.models.multi, path.resolve(envModel));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an English-only env model does not count as multilingual', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-paths-'));
  try {
    const home = path.join(dir, 'home');
    const app = path.join(dir, 'app');
    const envModel = path.join(dir, 'custom.en.bin');
    touch(envModel);
    touch(path.join(home, 'whisper', 'ggml-small.bin'));

    const res = resolveEngine({ appRoot: app, home, env: { YAPP_WHISPER_MODEL: envModel } });
    assert.equal(res.models.en, path.resolve(envModel));
    assert.equal(res.models.multi, path.resolve(path.join(home, 'whisper', 'ggml-small.bin')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pickModel uses the right model for each language', () => {
  assert.equal(pickModel({ models: { en: 'E', multi: 'M' } }, 'en'), 'E');
  assert.equal(pickModel({ models: { en: 'E', multi: 'M' } }, 'hinglish'), 'M');
  assert.equal(pickModel({ models: { en: 'E', multi: 'M' } }, 'auto'), 'M');
  assert.equal(pickModel({ models: { en: 'E', multi: 'M' } }, 'hi'), 'M');
  assert.equal(pickModel({ models: { en: 'E', multi: '' } }, 'en'), 'E');
  assert.equal(pickModel({ models: { en: 'E', multi: '' } }, 'auto'), 'E');
  assert.equal(pickModel({ models: { en: 'E', multi: '' } }, 'hinglish'), '');
  assert.equal(pickModel({ models: { en: '', multi: 'M' } }, 'en'), 'M');
  assert.equal(pickModel({}, 'en'), '');
});

test('resolveHelper finds the helper in env, resources or the app bin', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-paths-'));
  try {
    const app = path.join(dir, 'app');
    const res = path.join(dir, 'resources');
    assert.equal(resolveHelper({ appRoot: app, env: {} }), '');

    touch(path.join(res, 'bin', 'yapp-helper.exe'));
    assert.equal(
      resolveHelper({ appRoot: app, env: {}, resourcesPath: res }),
      path.resolve(path.join(res, 'bin', 'yapp-helper.exe'))
    );

    touch(path.join(app, 'bin', 'yapp-helper.exe'));
    assert.equal(resolveHelper({ appRoot: app, env: {} }), path.resolve(path.join(app, 'bin', 'yapp-helper.exe')));

    const custom = path.join(dir, 'myhelper.exe');
    touch(custom);
    assert.equal(
      resolveHelper({ appRoot: app, env: { YAPP_HELPER: custom }, resourcesPath: res }),
      path.resolve(custom)
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
