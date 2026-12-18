'use strict';

const { whisperLanguage, GROQ_MODELS } = require('./config');
const { parseServerJson } = require('./whisper');

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_CONSOLE_URL = 'https://console.groq.com/keys';
const KEY_PATTERN = /^[A-Za-z0-9_\-]{20,300}$/;
const TIMEOUT_MS = 60000;

function cleanKey(value) {
  if (typeof value !== 'string') return '';
  let key = value.trim();
  if (key.length >= 2) {
    const first = key[0];
    const last = key[key.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) key = key.slice(1, -1).trim();
  }
  return KEY_PATTERN.test(key) ? key : '';
}

function groqLanguage(language) {
  const lang = whisperLanguage(String(language || ''));
  if (!lang || lang === 'auto') return '';
  return /^[a-z]{2}$/.test(lang) ? lang : '';
}

function groqErrorMessage(status, body) {
  let detail = '';
  try {
    const data = JSON.parse(String(body || ''));
    const raw = data && data.error && typeof data.error === 'object' ? data.error.message : data && data.error;
    if (typeof raw === 'string') detail = raw.replace(/\s+/g, ' ').trim().slice(0, 160);
  } catch {
    // not JSON
  }
  if (status === 401 || status === 403) return 'Groq rejected the API key. Check it in Settings.';
  if (status === 429) return 'Groq rate limit reached. Wait a moment and try again.';
  if (status === 413) return 'Recording is too long for Groq (25 MB max).';
  if (status >= 500) return 'Groq is having trouble right now. Try again in a moment.';
  if (status === 400) return 'Groq could not transcribe this recording' + (detail ? ': ' + detail : '.');
  return 'Groq transcription failed (HTTP ' + status + ').';
}

async function transcribeGroq(options) {
  const o = options || {};
  const {
    apiKey,
    model = GROQ_MODELS[0],
    language = '',
    prompt = '',
    wav,
    timeoutMs = TIMEOUT_MS,
    fetchImpl = fetch
  } = o;
  const key = cleanKey(apiKey);
  if (!key) throw new Error('Add your Groq API key in Settings.');
  if (!wav || !wav.length) throw new Error('Recording file is missing.');

  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
  form.append('model', GROQ_MODELS.includes(model) ? model : GROQ_MODELS[0]);
  form.append('response_format', 'json');
  form.append('temperature', '0');
  const lang = groqLanguage(language);
  if (lang) form.append('language', lang);
  if (prompt) form.append('prompt', String(prompt).trim().slice(0, 600));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  let body;
  try {
    res = await fetchImpl(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key },
      body: form,
      signal: controller.signal
    });
    body = await res.text();
  } catch {
    throw new Error(
      controller.signal.aborted ? 'Groq transcription timed out.' : 'Could not reach Groq. Check your internet connection.'
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(groqErrorMessage(res.status, body));
  return parseServerJson(body);
}

module.exports = {
  GROQ_URL,
  GROQ_CONSOLE_URL,
  TIMEOUT_MS,
  cleanKey,
  groqLanguage,
  groqErrorMessage,
  transcribeGroq
};
