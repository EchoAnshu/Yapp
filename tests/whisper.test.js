'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseWhisperOutput, parseServerJson, transcribe } = require('../src/whisper');

test('parseWhisperOutput strips timestamps and joins lines', () => {
  const out = '[00:00:00.000 --> 00:00:02.000]  Hello there.\n[00:00:02.000 --> 00:00:04.000]  General Kenobi.\n';
  assert.equal(parseWhisperOutput(out), 'Hello there. General Kenobi.');
});

test('parseWhisperOutput drops blank markers', () => {
  assert.equal(parseWhisperOutput('[00:00:00.000 --> 00:00:02.000] [BLANK_AUDIO]\n'), '');
  assert.equal(parseWhisperOutput('[00:00:00.000 --> 00:00:02.000] (silence)\n[00:00:02.000 --> 00:00:03.000] Hi.\n'), 'Hi.');
  assert.equal(parseWhisperOutput('[00:00:00.000 --> 00:00:02.000] [Music]\n'), '');
  assert.equal(parseWhisperOutput(''), '');
  assert.equal(parseWhisperOutput(null), '');
  assert.equal(parseWhisperOutput('  plain text  \r\n'), 'plain text');
});

test('parseServerJson reads whisper-server JSON output', () => {
  assert.equal(parseServerJson('{"text":" Hello world.\\n"}'), 'Hello world.');
  assert.equal(parseServerJson('{"text":"[BLANK_AUDIO]"}'), '');
  assert.equal(parseServerJson('{"text":""}'), '');
  assert.equal(parseServerJson('{"text":"[00:00:00.000 --> 00:00:01.000]  Hi."}'), 'Hi.');
  assert.equal(parseServerJson('plain text'), 'plain text');
  assert.equal(parseServerJson(null), '');
});

test('transcribe validates its inputs before spawning', async () => {
  await assert.rejects(() => transcribe({ cliPath: '', modelPath: '', wavPath: '' }), /Whisper engine not found/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yapp-whisper-test-'));
  try {
    const fakeCli = path.join(dir, 'whisper-cli.exe');
    fs.writeFileSync(fakeCli, '');
    await assert.rejects(
      () => transcribe({ cliPath: fakeCli, modelPath: path.join(dir, 'missing.bin'), wavPath: path.join(dir, 'a.wav') }),
      /Whisper model not found/
    );
    const model = path.join(dir, 'model.bin');
    fs.writeFileSync(model, '');
    await assert.rejects(
      () => transcribe({ cliPath: fakeCli, modelPath: model, wavPath: path.join(dir, 'missing.wav') }),
      /Recording file is missing/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const realCli = process.env.YAPP_WHISPER_CLI;
const realModel = process.env.YAPP_WHISPER_MODEL;
const realWav = process.env.YAPP_TEST_WAV;

test(
  'transcribe runs the real engine (set YAPP_WHISPER_CLI, YAPP_WHISPER_MODEL, YAPP_TEST_WAV)',
  { skip: !(realCli && realModel && realWav) },
  async () => {
    const result = await transcribe({ cliPath: realCli, modelPath: realModel, wavPath: realWav, language: 'en' });
    assert.equal(typeof result.raw, 'string');
    assert.ok(result.raw.length > 0, 'expected some text from the sample wav');
  }
);
