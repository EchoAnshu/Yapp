'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { serverArgs, EngineServer } = require('../src/engine');
const { parseServerJson } = require('../src/whisper');

test('serverArgs builds the whisper-server command line', () => {
  assert.deepEqual(serverArgs({ modelPath: 'm.bin', language: 'hi', threads: 6, port: 8123 }), [
    '-m',
    'm.bin',
    '-t',
    '6',
    '-l',
    'hi',
    '--host',
    '127.0.0.1',
    '--port',
    '8123',
    '-nt'
  ]);
});

test('parseServerJson reads the text field and filters noise', () => {
  assert.equal(parseServerJson('{"text":" Hello there. "}'), 'Hello there.');
  assert.equal(parseServerJson('{"text":"[BLANK_AUDIO]"}'), '');
  assert.equal(parseServerJson('{"text":"a\\nb"}'), 'a b');
  assert.equal(parseServerJson('not json'), 'not json');
  assert.equal(parseServerJson(''), '');
});

test('EngineServer reports availability and stops cleanly', () => {
  const server = new EngineServer({ binPath: 'Z:\\missing\\whisper-server.exe' });
  assert.equal(server.available(), false);
  assert.deepEqual(server.status(), { ready: false, modelPath: '', language: '', error: '' });
  server.stop();
});

const realServer = process.env.YAPP_WHISPER_SERVER;
const realModel = process.env.YAPP_WHISPER_MODEL;
const realWav = process.env.YAPP_TEST_WAV;

test(
  'EngineServer transcribes the sample wav (set YAPP_WHISPER_SERVER, YAPP_WHISPER_MODEL, YAPP_TEST_WAV)',
  { skip: !(realServer && realModel && realWav) },
  async () => {
    const server = new EngineServer({ binPath: realServer, threads: 4 });
    try {
      const first = Date.now();
      const one = await server.transcribe({
        modelPath: realModel,
        language: 'en',
        wav: fs.readFileSync(realWav)
      });
      const cold = Date.now() - first;
      assert.ok(one.length > 0, 'expected text from the sample wav');
      const second = Date.now();
      const two = await server.transcribe({
        modelPath: realModel,
        language: 'en',
        wav: fs.readFileSync(realWav)
      });
      const warm = Date.now() - second;
      assert.ok(two.length > 0);
      assert.ok(warm < cold, 'warm transcription should beat the cold start');
      assert.equal(server.status().ready, true);
    } finally {
      server.stop();
    }
  }
);
