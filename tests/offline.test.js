'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  RELEASE_API,
  ENGINE_ASSET,
  MODEL_BASE,
  MODELS,
  OfflineManager,
  findFileRecursive,
  formatBytes
} = require('../src/offline');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-offline-'));
}

function downloadResponse(body, opts) {
  const o = opts || {};
  const buf = Buffer.from(body || '');
  const status = o.status == null ? 200 : o.status;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        if (String(name).toLowerCase() === 'content-length') {
          return o.contentLength == null ? String(buf.length) : String(o.contentLength);
        }
        return null;
      }
    },
    body: o.body === undefined ? buf : o.body
  };
}

function releaseResponse(assets) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ assets })
  };
}

test('model metadata uses the intended official sources and sizes', () => {
  assert.equal(RELEASE_API, 'https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest');
  assert.equal(ENGINE_ASSET, 'whisper-bin-x64.zip');
  assert.equal(MODEL_BASE, 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/');
  assert.equal(MODELS.en.fileName, 'ggml-small.en.bin');
  assert.equal(MODELS.en.bytes, 487614201);
  assert.equal(MODELS.en.url, MODEL_BASE + 'ggml-small.en.bin');
  assert.equal(MODELS.multi.fileName, 'ggml-small.bin');
  assert.equal(MODELS.multi.bytes, 487601967);
  assert.equal(MODELS.multi.url, MODEL_BASE + 'ggml-small.bin');
});

test('formatBytes keeps labels compact', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(900), '900 B');
  assert.equal(formatBytes(1536), '2 KB');
  assert.equal(formatBytes(MODELS.en.bytes), '465 MB');
  assert.equal(formatBytes(2 * 1024 * 1024 * 1024), '2.00 GB');
  assert.equal(formatBytes('bad'), '0 B');
});

test('OfflineManager requires a storage directory and reports empty state', () => {
  assert.throws(() => new OfflineManager({}), /storage directory/);
  const dir = path.join(tmpDir(), 'does-not-exist');
  try {
    const offline = new OfflineManager({ dir });
    const status = offline.status();
    assert.equal(status.dir, path.resolve(dir));
    assert.equal(status.engineInstalled, false);
    assert.equal(status.engineBytes, 0);
    assert.equal(status.serverInstalled, false);
    assert.equal(status.engineExpectedBytes, 0);
    assert.equal(status.models.en.installed, false);
    assert.equal(status.models.en.bytes, MODELS.en.bytes);
    assert.equal(status.models.en.path, '');
    assert.equal(status.models.multi.installed, false);
    assert.equal(status.busy, false);
    assert.equal(status.task, null);
    assert.equal(status.error, '');
  } finally {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  }
});

test('installModel downloads to the model directory and updates status', async () => {
  const dir = tmpDir();
  try {
    const requests = [];
    const offline = new OfflineManager({
      dir,
      fetchImpl: async (url, init) => {
        requests.push({ url, init });
        return downloadResponse('weights', { contentLength: 7 });
      }
    });
    const events = [];
    offline.on('change', (status) => events.push(status));
    const status = await offline.installModel('en');
    const dest = path.join(dir, 'models', 'ggml-small.en.bin');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, MODELS.en.url);
    assert.equal(requests[0].init.redirect, 'follow');
    assert.equal(fs.readFileSync(dest, 'utf8'), 'weights');
    assert.equal(status.models.en.installed, true);
    assert.equal(status.models.en.bytes, 7);
    assert.equal(status.models.en.path, dest);
    assert.equal(status.busy, false);
    assert.equal(status.task, null);
    assert.ok(events.length >= 2);
    assert.ok(events.some((event) => event.busy && event.task && event.task.label === MODELS.en.label));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installModel rejects unknown models before fetching', async () => {
  const dir = tmpDir();
  try {
    let called = false;
    const offline = new OfflineManager({ dir, fetchImpl: async () => { called = true; } });
    await assert.rejects(() => offline.installModel('large'), /Unknown offline model/);
    assert.equal(called, false);
    assert.equal(offline.busy, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('model download failures report an error and leave no partial file', async () => {
  const dir = tmpDir();
  try {
    const offline = new OfflineManager({
      dir,
      fetchImpl: async () => downloadResponse('missing', { status: 404 })
    });
    await assert.rejects(() => offline.installModel('multi'), /Download failed \(HTTP 404\)/);
    assert.match(offline.lastError, /Download failed \(HTTP 404\)/);
    assert.equal(offline.busy, false);
    assert.equal(offline.task, null);
    assert.equal(fs.existsSync(path.join(dir, 'models', 'ggml-small.bin')), false);
    assert.equal(fs.existsSync(path.join(dir, 'models', 'ggml-small.bin.part')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('network failures while downloading are mapped to a friendly message', async () => {
  const dir = tmpDir();
  try {
    const offline = new OfflineManager({
      dir,
      fetchImpl: async () => { throw new TypeError('fetch failed'); }
    });
    await assert.rejects(() => offline.installModel('en'), /Could not reach the download server/);
    assert.match(offline.lastError, /Could not reach the download server/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('canceling a download aborts it and clears busy state', async () => {
  const dir = tmpDir();
  try {
    const offline = new OfflineManager({
      dir,
      fetchImpl: (url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })
    });
    const pending = offline.installModel('en');
    assert.equal(offline.busy, true);
    await assert.rejects(() => offline.installModel('multi'), /already running/);
    await offline.cancel();
    await assert.rejects(pending, /Download canceled/);
    assert.equal(offline.busy, false);
    assert.equal(offline.task, null);
    assert.equal(offline.lastError, '');
    assert.equal(fs.existsSync(path.join(dir, 'models', 'ggml-small.en.bin')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installEngine fetches the matching x64 asset, extracts it and locates the CLI', async () => {
  const dir = tmpDir();
  const assetUrl = 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.0/whisper-bin-x64.zip';
  try {
    const releaseCalls = [];
    let extraction = null;
    const offline = new OfflineManager({
      dir,
      fetchImpl: async (url, init) => {
        if (url === RELEASE_API) {
          releaseCalls.push(init);
          return releaseResponse([
            { name: 'whisper-bin-arm64.zip', browser_download_url: 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.0/whisper-bin-arm64.zip' },
            { name: ENGINE_ASSET, browser_download_url: assetUrl }
          ]);
        }
        assert.equal(url, assetUrl);
        return downloadResponse('zip-bytes');
      },
      extractImpl: async (zipPath, destDir, signal) => {
        extraction = { zipPath, destDir, signal };
        assert.equal(fs.readFileSync(zipPath, 'utf8'), 'zip-bytes');
        fs.mkdirSync(path.join(destDir, 'Release'), { recursive: true });
        fs.writeFileSync(path.join(destDir, 'Release', 'whisper-cli.exe'), 'cli');
        fs.writeFileSync(path.join(destDir, 'Release', 'whisper-server.exe'), 'server');
        fs.writeFileSync(path.join(destDir, 'Release', 'whisper.dll'), 'dll');
      }
    });
    const status = await offline.installEngine();
    assert.equal(extraction.destDir, path.join(dir, 'extract-tmp'));
    assert.equal(releaseCalls.length, 1);
    assert.match(releaseCalls[0].headers.Accept, /github/);
    assert.equal(status.engineInstalled, true);
    assert.equal(status.serverInstalled, true);
    assert.ok(status.engineBytes > 0);
    assert.equal(fs.readFileSync(path.join(dir, 'whisper', 'whisper-cli.exe'), 'utf8'), 'cli');
    assert.equal(fs.readFileSync(path.join(dir, 'whisper', 'whisper-server.exe'), 'utf8'), 'server');
    assert.equal(fs.existsSync(path.join(dir, ENGINE_ASSET)), false);
    assert.equal(fs.existsSync(path.join(dir, 'extract-tmp')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installEngine rejects a release without the Windows x64 asset or with an untrusted URL', async () => {
  const dir = tmpDir();
  try {
    let calls = 0;
    const missing = new OfflineManager({
      dir,
      fetchImpl: async () => {
        calls++;
        return releaseResponse([{ name: 'other.zip', browser_download_url: 'https://github.com/x/y.zip' }]);
      }
    });
    await assert.rejects(() => missing.installEngine(), /was not found in the latest whisper\.cpp release/);
    assert.equal(calls, 1);
    assert.equal(missing.busy, false);

    const untrusted = new OfflineManager({
      dir,
      fetchImpl: async () => releaseResponse([
        { name: ENGINE_ASSET, browser_download_url: 'https://evil.example/' + ENGINE_ASSET }
      ])
    });
    await assert.rejects(() => untrusted.installEngine(), /was not found in the latest whisper\.cpp release/);
    assert.equal(untrusted.busy, false);
    assert.equal(untrusted.lastError.includes('not found'), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installEngine reports an archive without whisper-cli.exe', async () => {
  const dir = tmpDir();
  try {
    const offline = new OfflineManager({
      dir,
      fetchImpl: async (url) => {
        if (url === RELEASE_API) {
          return releaseResponse([{ name: ENGINE_ASSET, browser_download_url: 'https://github.com/a/' + ENGINE_ASSET }]);
        }
        return downloadResponse('zip');
      },
      extractImpl: async (zipPath, destDir) => {
        fs.mkdirSync(destDir, { recursive: true });
        fs.writeFileSync(path.join(destDir, 'readme.txt'), 'nope');
      }
    });
    await assert.rejects(() => offline.installEngine(), /did not contain whisper-cli\.exe/);
    assert.match(offline.lastError, /did not contain whisper-cli\.exe/);
    assert.equal(offline.busy, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('remove clears all offline files and can be called when empty', async () => {
  const dir = tmpDir();
  try {
    const offline = new OfflineManager({
      dir,
      fetchImpl: async () => downloadResponse('weights')
    });
    await offline.installModel('en');
    assert.ok(fs.existsSync(path.join(dir, 'models', 'ggml-small.en.bin')));
    const status = await offline.remove();
    assert.equal(fs.existsSync(dir), false);
    assert.equal(status.models.en.installed, false);
    const again = await offline.remove();
    assert.equal(again.engineInstalled, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('findFileRecursive matches nested names case-insensitively', () => {
  const dir = tmpDir();
  try {
    assert.equal(findFileRecursive(path.join(dir, 'missing'), 'whisper-cli.exe'), '');
    fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
    const target = path.join(dir, 'a', 'b', 'Whisper-CLI.EXE');
    fs.writeFileSync(target, 'x');
    assert.equal(findFileRecursive(dir, 'whisper-cli.exe'), target);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
