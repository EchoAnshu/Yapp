'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  LANGUAGE_OPTIONS,
  LANGUAGES,
  HINGLISH_PROMPT,
  languageProfile,
  languageHint,
  whisperLanguage,
  languageClientOptions,
  buildTranscriptionPrompt,
  hinglishOutputPlan
} = require('../src/language');

test('the language registry covers the original list plus grouped expansions', () => {
  const expected = [
    'en', 'hinglish', 'auto', 'hi', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'ja', 'ko', 'zh',
    'bn', 'mr', 'ta', 'te', 'gu', 'kn', 'ml', 'pa', 'ur',
    'ar', 'tr', 'vi', 'th', 'id', 'ms', 'pl', 'uk', 'fa', 'he', 'sw'
  ];
  assert.deepEqual(LANGUAGES, expected);
  assert.equal(new Set(LANGUAGES).size, LANGUAGES.length);
  assert.equal(languageProfile('hinglish').label, 'Hinglish (Hindi + English)');
  assert.ok(LANGUAGE_OPTIONS.every((item) => item.code && item.label));
});

test('language metadata drives renderer hints without leaking prompts', () => {
  assert.equal(languageHint('hinglish'), 'Hindi and English, written in Roman letters.');
  assert.match(languageHint('auto'), /Auto-detect/);
  assert.match(languageHint('ur'), /right to left/);
  assert.equal(languageHint('klingon'), '');
  const client = languageClientOptions();
  assert.deepEqual(client.map((item) => item.code), LANGUAGES);
  assert.equal(client.find((item) => item.code === 'bn').group, 'More Indian languages');
  assert.equal(client.find((item) => item.code === 'ar').group, 'More world languages');
  assert.equal(client.find((item) => item.code === 'en').group, '');
  assert.ok(client.every((item) => !('prompt' in item)));
  assert.equal(client.find((item) => item.code === 'hinglish').hint, 'Hindi and English, written in Roman letters.');
});

test('whisperLanguage maps Hinglish to Hindi and passes other codes through', () => {
  assert.equal(whisperLanguage('hinglish'), 'hi');
  assert.equal(whisperLanguage('hi'), 'hi');
  assert.equal(whisperLanguage('bn'), 'bn');
  assert.equal(whisperLanguage('ur'), 'ur');
  assert.equal(whisperLanguage('auto'), 'auto');
});

test('transcription prompts use the language profile and bounded dictionary hints', () => {
  assert.equal(buildTranscriptionPrompt('hinglish'), HINGLISH_PROMPT);
  assert.equal(buildTranscriptionPrompt('hinglish', [{ to: 'Yapp' }, { to: '' }]), HINGLISH_PROMPT + ' Yapp.');
  assert.equal(buildTranscriptionPrompt('en'), '');
  assert.equal(buildTranscriptionPrompt('en', [{ to: 'Yapp' }, { to: 'OpenAI' }, null, { to: '  ' }]), 'Yapp, OpenAI.');
  assert.equal(buildTranscriptionPrompt('bn'), '');

  const many = Array.from({ length: 50 }, (_, index) => ({ to: 'w' + index }));
  const prompt = buildTranscriptionPrompt('bn', many);
  assert.ok(prompt.startsWith('w0, w1'));
  assert.ok(prompt.endsWith('w39.'));
  assert.ok(!prompt.includes('w40'));
  assert.equal(prompt.split(', ').length, 40);
});

test('Hinglish output conversion only runs for Hinglish with English selected', () => {
  const english = { language: 'hinglish', hinglishOutput: 'english' };
  assert.equal(hinglishOutputPlan(english, true), 'convert');
  assert.equal(hinglishOutputPlan(english, false), 'keep-roman');
  assert.equal(hinglishOutputPlan({ language: 'hinglish', hinglishOutput: 'roman' }, true), 'none');
  assert.equal(hinglishOutputPlan({ language: 'en', hinglishOutput: 'english' }, true), 'none');
  assert.equal(hinglishOutputPlan({ language: 'hi' }, true), 'none');
  assert.equal(hinglishOutputPlan(null, true), 'none');
});
