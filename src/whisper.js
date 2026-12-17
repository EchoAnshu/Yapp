'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const { whisperLanguage } = require('./config');

const NOISE_LINE = /^(?:\[(?:blank_audio|silence|music|inaudible|noise|sound|laughter|applause|coughing|sneezing|sigh|audio)\]|\((?:silence|music|inaudible|blank audio)\))$/i;
const ENGLISH_ONLY = /\.en\.bin$/i;

function parseWhisperOutput(stdout) {
  const lines = String(stdout || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\[[\d:.\s\->]+\]\s*/, '').trim())
    .filter((line) => line && !NOISE_LINE.test(line));
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

// whisper-server answers /inference with {"text": "..."} for response_format=json.
function parseServerJson(body) {
  try {
    const data = JSON.parse(String(body || ''));
    return parseWhisperOutput(typeof data.text === 'string' ? data.text : '');
  } catch {
    return parseWhisperOutput(body);
  }
}



function transcribe(options) {
  const opts = options || {};
  const { cliPath, modelPath, wavPath, language = 'auto', prompt = '', threads = 0, timeoutMs = 120000 } = opts;

  return new Promise((resolve, reject) => {
    if (!cliPath || !fs.existsSync(cliPath)) return reject(new Error('Whisper engine not found. Run "npm run setup".'));
    if (!modelPath || !fs.existsSync(modelPath)) return reject(new Error('Whisper model not found. Run "npm run setup".'));
    if (!wavPath || !fs.existsSync(wavPath)) return reject(new Error('Recording file is missing.'));

    const args = ['-m', modelPath, '-f', wavPath, '-nt', '-np'];
    if (Number.isInteger(threads) && threads > 0) args.push('-t', String(threads));
    const lang = ENGLISH_ONLY.test(modelPath) ? 'en' : whisperLanguage(language);
    if (lang && lang !== 'auto' && lang !== 'en') args.push('-l', String(lang));
    else if (lang === 'auto') args.push('-l', 'auto');
    if (prompt) args.push('--prompt', String(prompt).trim().slice(0, 600));

    let child;
    try {
      child = spawn(cliPath, args, { windowsHide: true });
    } catch (err) {
      return reject(new Error('Could not start whisper engine: ' + err.message));
    }

    let stdout = '';
    let stderr = '';
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* already gone */ }
      finish(reject, new Error('Transcription timed out.'));
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => finish(reject, new Error('Could not start whisper engine: ' + err.message)));
    child.on('close', (code) => {
      const raw = parseWhisperOutput(stdout);
      if (code !== 0 && !raw) {
        return finish(reject, new Error('Whisper failed: ' + (stderr.trim().slice(-240) || 'exit ' + code)));
      }
      finish(resolve, { raw, stderr });
    });
  });
}

module.exports = { transcribe, parseWhisperOutput, parseServerJson, ENGLISH_ONLY };
