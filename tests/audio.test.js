'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeWav, isSilent, HEADER_BYTES } = require('../src/audio');

function makeWav(samples) {
  const header = Buffer.alloc(HEADER_BYTES);
  const body = Buffer.alloc(samples.length * 2);
  samples.forEach((value, i) => body.writeInt16LE(value, i * 2));
  return Buffer.concat([header, body]);
}

test('analyzeWav handles missing or empty data', () => {
  assert.deepEqual(analyzeWav(null), { secs: 0, rms: 0, peak: 0 });
  assert.deepEqual(analyzeWav(Buffer.alloc(10)), { secs: 0, rms: 0, peak: 0 });
  assert.deepEqual(analyzeWav(Buffer.alloc(HEADER_BYTES)), { secs: 0, rms: 0, peak: 0 });
  assert.deepEqual(analyzeWav(Buffer.alloc(HEADER_BYTES + 1)), { secs: 0, rms: 0, peak: 0 });
});

test('analyzeWav measures duration, rms and peak', () => {
  const samples = [];
  for (let i = 0; i < 16000; i++) samples.push(i % 2 === 0 ? 1000 : -1000);
  const stats = analyzeWav(makeWav(samples));
  assert.equal(stats.secs, 1);
  assert.equal(Math.round(stats.rms), 1000);
  assert.equal(stats.peak, 1000);

  const quiet = analyzeWav(makeWav([10, -20, 5, 0]));
  assert.equal(quiet.peak, 20);
  assert.ok(quiet.rms > 0 && quiet.rms < 20);
});

test('isSilent flags near-zero audio but not speech-like audio', () => {
  assert.equal(isSilent({ rms: 1, peak: 17 }), true);
  assert.equal(isSilent({ rms: 0, peak: 0 }), true);
  assert.equal(isSilent({ rms: 109, peak: 400 }), true);
  assert.equal(isSilent({ rms: 150, peak: 900 }), false);
  assert.equal(isSilent({ rms: 2551, peak: 31908 }), false);
  assert.equal(isSilent(null), true);
});
