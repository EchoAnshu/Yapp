'use strict';

const HEADER_BYTES = 44;

// Basic loudness stats for the 16 kHz mono 16-bit WAV files the helper writes.
// Used to skip whisper on empty recordings, where it tends to hallucinate.
function analyzeWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length <= HEADER_BYTES) return { secs: 0, rms: 0, peak: 0 };
  const samples = Math.floor((buffer.length - HEADER_BYTES) / 2);
  if (samples <= 0) return { secs: 0, rms: 0, peak: 0 };

  let sum = 0;
  let peak = 0;
  for (let i = 0; i < samples; i++) {
    const value = buffer.readInt16LE(HEADER_BYTES + i * 2);
    sum += value * value;
    const abs = value < 0 ? -value : value;
    if (abs > peak) peak = abs;
  }
  return { secs: samples / 16000, rms: Math.sqrt(sum / samples), peak };
}

const isSilent = (stats) => !stats || stats.rms < 110;

module.exports = { analyzeWav, isSilent, HEADER_BYTES };
