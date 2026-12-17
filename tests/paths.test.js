'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveEngine, resolveHelper } = require('../src/paths');

function touch(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '');
}

test('resolveEngine finds nothing in an empty layout', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-paths-'));
  try {
    const res = resolveEngine({ appRoot: path.join(dir, 'app'), home: path.join(dir, 'home'), env: {} });
    assert.deepEqual(res, { cliPath: '', modelPath: '' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveEngine prefers env, then app, then home', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-paths-'));
  try {
    const home = path.join(dir, 'home');
    const app = path.join(dir, 'app');
    const envCli = path.join(dir, 'custom', 'whisper-cli.exe');
    const envModel = path.join(dir, 'custom', 'model.bin');
    touch(path.join(home, 'whisper', 'bin', 'whisper-cli.exe'));
    touch(path.join(home, 'whisper', 'ggml-small.en.bin'));
    touch(path.join(home, 'whisper', 'ggml-base.en.bin'));

    let res = resolveEngine({ appRoot: app, home, env: {} });
    assert.equal(res.cliPath, path.resolve(path.join(home, 'whisper', 'bin', 'whisper-cli.exe')));
    assert.equal(res.modelPath, path.resolve(path.join(home, 'whisper', 'ggml-small.en.bin')));

    touch(path.join(app, 'bin', 'whisper', 'whisper-cli.exe'));
    touch(path.join(app, 'bin', 'models', 'ggml-base.en.bin'));
    res = resolveEngine({ appRoot: app, home, env: {} });
    assert.equal(res.cliPath, path.resolve(path.join(app, 'bin', 'whisper', 'whisper-cli.exe')));
    assert.equal(res.modelPath, path.resolve(path.join(app, 'bin', 'models', 'ggml-base.en.bin')));

    touch(envCli);
    touch(envModel);
    res = resolveEngine({ appRoot: app, home, env: { YAPP_WHISPER_CLI: envCli, YAPP_WHISPER_MODEL: envModel } });
    assert.equal(res.cliPath, path.resolve(envCli));
    assert.equal(res.modelPath, path.resolve(envModel));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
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
