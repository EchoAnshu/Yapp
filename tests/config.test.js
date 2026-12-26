'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SETTINGS,
  LIMITS,
  whisperLanguage,
  sanitizeSettings,
  sanitizeDictionary,
  sanitizeSnippets,
  sanitizeInstructions,
  sanitizeAppOverrides,
  sanitizeCloudKey,
  sanitizeData,
  STYLES
} = require('../src/config');

test('defaults are sane', () => {
  const s = sanitizeSettings(null);
  assert.deepEqual(s, DEFAULT_SETTINGS);
  assert.deepEqual(s.holdKeys, ['F8']);
  assert.equal(s.talkMode, 'toggle');
  assert.equal(s.engine, 'groq');
  assert.equal(s.semantic, true);
  assert.equal(s.theme, 'dark');
  assert.equal(s.startWithWindows, false);
  assert.equal(s.soundCues, true);
  assert.equal(s.commandPreview, true);
});

test('sound cues and command preview are boolean settings', () => {
  assert.equal(sanitizeSettings({ soundCues: false }).soundCues, false);
  assert.equal(sanitizeSettings({ soundCues: 'muted' }).soundCues, true);
  assert.equal(sanitizeSettings({ commandPreview: false }).commandPreview, false);
  assert.equal(sanitizeSettings({ commandPreview: 0 }).commandPreview, true);
  const base = sanitizeSettings({ soundCues: false, commandPreview: false });
  assert.equal(sanitizeSettings({}, base).soundCues, false);
  assert.equal(sanitizeSettings({}, base).commandPreview, false);
});

test('Start with Windows is an opt-in boolean', () => {
  assert.equal(sanitizeSettings({ startWithWindows: true }).startWithWindows, true);
  assert.equal(sanitizeSettings({ startWithWindows: 'yes' }).startWithWindows, false);
  assert.equal(sanitizeSettings({ startWithWindows: true }, { startWithWindows: true }).startWithWindows, true);
});

test('garbage input falls back to defaults', () => {
  assert.deepEqual(sanitizeSettings('nope'), DEFAULT_SETTINGS);
  assert.deepEqual(sanitizeData(null), {
    settings: DEFAULT_SETTINGS,
    dictionary: [],
    snippets: [],
    instructions: [],
    history: [],
    cloudKey: ''
  });
  assert.deepEqual(sanitizeData([1, 2, 3]).dictionary, []);
});

test('hold keys are validated, de-duplicated and capped at three', () => {
  assert.deepEqual(sanitizeSettings({ holdKeys: ['Escape', 'KeyA', 'KeyA', 'F5', 'KeyB', 'KeyC'] }).holdKeys, ['KeyA', 'F5', 'KeyB']);
  assert.deepEqual(sanitizeSettings({ holdKeys: [] }).holdKeys, DEFAULT_SETTINGS.holdKeys);
  assert.deepEqual(sanitizeSettings({ holdKeys: ['NotAKey'] }).holdKeys, DEFAULT_SETTINGS.holdKeys);
  assert.deepEqual(sanitizeSettings({ holdKeys: ['F13'] }).holdKeys, ['F13']);
});

test('base keeps earlier values for missing fields', () => {
  const base = sanitizeSettings({ autoPaste: false, micName: 'Blue Yeti' });
  const next = sanitizeSettings({ language: 'de' }, base);
  assert.equal(next.autoPaste, false);
  assert.equal(next.micName, 'Blue Yeti');
  assert.equal(next.language, 'de');
});

test('hinglish is a valid language and maps to whisper Hindi', () => {
  assert.equal(sanitizeSettings({ language: 'hinglish' }).language, 'hinglish');
  assert.equal(whisperLanguage('hinglish'), 'hi');
  assert.equal(whisperLanguage('hi'), 'hi');
  assert.equal(whisperLanguage('en'), 'en');
  assert.equal(whisperLanguage('auto'), 'auto');
});

test('expanded languages are accepted by settings sanitizing', () => {
  for (const code of ['bn', 'ta', 'ur', 'ar', 'sw']) {
    assert.equal(sanitizeSettings({ language: code }).language, code);
  }
});

test('wrong types are ignored', () => {
  const s = sanitizeSettings({
    autoPaste: 'yes',
    handsFree: 1,
    language: 'klingon',
    theme: 'neon',
    micName: 42,
    engine: 'warp',
    groqModel: 'gpt',
    talkMode: 'shout',
    semantic: 'yes'
  });
  assert.equal(s.autoPaste, true);
  assert.equal(s.handsFree, true);
  assert.equal(s.language, 'en');
  assert.equal(s.theme, 'dark');
  assert.equal(s.engine, 'groq');
  assert.equal(s.groqModel, 'whisper-large-v3');
  assert.equal(s.micName, '');
  assert.equal(s.talkMode, 'toggle');
  assert.equal(s.semantic, true);
});

test('talk mode and semantic rewriting are validated', () => {
  assert.equal(sanitizeSettings({ talkMode: 'hold' }).talkMode, 'hold');
  assert.equal(sanitizeSettings({ talkMode: 'toggle' }).talkMode, 'toggle');
  assert.equal(sanitizeSettings({ talkMode: 'nope' }).talkMode, 'toggle');
  assert.equal(sanitizeSettings({ semantic: false }).semantic, false);
  assert.equal(sanitizeSettings({ semantic: 0 }).semantic, true);
});

test('engine and Groq model are validated', () => {
  assert.equal(sanitizeSettings({ engine: 'groq' }).engine, 'groq');
  assert.equal(sanitizeSettings({ groqModel: 'whisper-large-v3-turbo' }).groqModel, 'whisper-large-v3-turbo');
  const kept = sanitizeSettings({ language: 'hinglish' }, sanitizeSettings({ engine: 'groq', groqModel: 'whisper-large-v3-turbo' }));
  assert.equal(kept.engine, 'groq');
  assert.equal(kept.groqModel, 'whisper-large-v3-turbo');
  assert.equal(kept.language, 'hinglish');
});

test('encrypted cloud key survives sanitizing, junk does not', () => {
  const ok = Buffer.from('fake encrypted blob 123456').toString('base64');
  assert.equal(sanitizeCloudKey(ok), ok);
  assert.equal(sanitizeCloudKey('  ' + ok + '  '), ok);
  assert.equal(sanitizeCloudKey('short'), '');
  assert.equal(sanitizeCloudKey('has spaces and is long enough to pass length'), '');
  assert.equal(sanitizeCloudKey({}), '');
  assert.equal(sanitizeCloudKey('A'.repeat(5000)), '');
  const data = sanitizeData({ cloudKey: ok, settings: { engine: 'groq' } });
  assert.equal(data.cloudKey, ok);
  assert.equal(data.settings.engine, 'groq');
});

test('mic name is trimmed and capped', () => {
  const s = sanitizeSettings({ micName: '  ' + 'x'.repeat(300) + '  ' });
  assert.equal(s.micName.length, LIMITS.micName);
});

test('dictionary rows are sanitized', () => {
  const out = sanitizeDictionary([
    { from: '  yap ', to: ' Yapp ' },
    { from: '', to: 'nope' },
    { from: 'only', to: '   ' },
    null,
    'junk',
    { from: 'a'.repeat(300), to: 'b'.repeat(1000) }
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { from: 'yap', to: 'Yapp' });
  assert.equal(out[1].from.length, LIMITS.pairKey);
  assert.equal(out[1].to.length, LIMITS.pairText);
});

test('dictionary and snippets are capped', () => {
  const many = Array.from({ length: 500 }, (_, i) => ({ from: 'k' + i, to: 'v' + i }));
  assert.equal(sanitizeDictionary(many).length, LIMITS.dictionary);
  const triggers = Array.from({ length: 500 }, (_, i) => ({ trigger: 't' + i, text: 'x'.repeat(5000) }));
  const snippets = sanitizeSnippets(triggers);
  assert.equal(snippets.length, LIMITS.snippets);
  assert.equal(snippets[0].text.length, LIMITS.snippetText);
});

test('saved command instructions are trimmed, de-duplicated and capped', () => {
  const out = sanitizeInstructions([
    { label: '  Standup update ', text: '  Summarize my updates as three bullets.  ' },
    { label: 'standup update', text: 'duplicate label' },
    { label: '', text: 'no label' },
    { label: 'no text', text: '   ' },
    null,
    { label: 'x'.repeat(200), text: 'y'.repeat(1000) }
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { label: 'Standup update', text: 'Summarize my updates as three bullets.' });
  assert.equal(out[1].label.length, LIMITS.instructionLabel);
  assert.equal(out[1].text.length, LIMITS.instructionText);
  const many = Array.from({ length: 100 }, (_, i) => ({ label: 'label ' + i, text: 'text ' + i }));
  assert.equal(sanitizeInstructions(many).length, LIMITS.instructions);
});

test('sanitizeData keeps valid history entries', () => {
  const data = sanitizeData({
    settings: { theme: 'dark' },
    history: [{ t: 1, out: 'hi' }, null],
    dictionary: [{ from: 'a', to: 'b' }],
    instructions: [{ label: 'Email', text: 'Make it concise.' }, null]
  });
  assert.equal(data.settings.theme, 'dark');
  assert.equal(data.history.length, 1);
  assert.equal(data.dictionary.length, 1);
  assert.equal(data.instructions.length, 1);
});

test('writing styles include developer and fall back to clean', () => {
  assert.ok(STYLES.includes('developer'));
  assert.equal(sanitizeSettings({ style: 'developer' }).style, 'developer');
  assert.equal(sanitizeSettings({ style: 'raw' }).style, 'raw');
  assert.equal(sanitizeSettings({ style: 'poetic' }).style, 'clean');
});

test('app-aware settings are opt-in and sanitized', () => {
  assert.equal(DEFAULT_SETTINGS.appStyles, false);
  assert.deepEqual(DEFAULT_SETTINGS.appOverrides, []);
  assert.equal(sanitizeSettings(null).appStyles, false);
  assert.equal(sanitizeSettings({ appStyles: true }).appStyles, true);
  assert.equal(sanitizeSettings({ appStyles: 'yes' }).appStyles, false);
  const base = sanitizeSettings({ appStyles: true });
  assert.equal(sanitizeSettings({}, base).appStyles, true);
  const rules = sanitizeAppOverrides([
    { app: '  whatsapp.exe ', style: 'chat' },
    { app: 'WHATSAPP.EXE', style: 'clean' },
    { app: 'ChatGPT', style: 'nonsense' },
    { app: '', style: 'email' },
    null,
    { app: 'x'.repeat(300), style: 'developer' }
  ]);
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0], { app: 'WHATSAPP.EXE', language: 'auto', style: 'natural' });
  assert.equal(rules[1].style, 'developer');
  assert.equal(rules[1].app.length, LIMITS.pairKey);
  const many = Array.from({ length: 200 }, (_, i) => ({ app: 'app' + i, style: 'chat' }));
  assert.equal(sanitizeAppOverrides(many).length, LIMITS.appRules);
});

test('output language and writing style settings validate independently', () => {
  assert.equal(DEFAULT_SETTINGS.outputLanguage, 'auto');
  assert.equal(DEFAULT_SETTINGS.writingStyle, 'auto');
  const s = sanitizeSettings({ outputLanguage: 'hinglish', writingStyle: 'professional' });
  assert.equal(s.outputLanguage, 'hinglish');
  assert.equal(s.writingStyle, 'professional');
  for (const code of ['auto', 'preserve', 'hinglish', 'english']) {
    assert.equal(sanitizeSettings({ outputLanguage: code }).outputLanguage, code);
  }
  for (const style of ['auto', 'natural', 'casual', 'professional', 'notes', 'prompt', 'developer', 'raw']) {
    assert.equal(sanitizeSettings({ writingStyle: style }).writingStyle, style);
  }
  assert.equal(sanitizeSettings({ outputLanguage: 'klingon' }).outputLanguage, 'auto');
  assert.equal(sanitizeSettings({ writingStyle: 'poetic' }).writingStyle, 'auto');
  assert.equal(sanitizeSettings({ writingStyle: 'clean' }).writingStyle, 'natural');
  const base = sanitizeSettings({ outputLanguage: 'english', writingStyle: 'notes' });
  assert.equal(sanitizeSettings({}, base).outputLanguage, 'english');
  assert.equal(sanitizeSettings({}, base).writingStyle, 'notes');
  const legacy = sanitizeSettings({ language: 'hinglish', hinglishOutput: 'roman', style: 'email' });
  assert.equal(legacy.language, 'hinglish');
  assert.equal(legacy.hinglishOutput, 'roman');
  assert.equal(legacy.style, 'email');
  assert.equal(legacy.writingStyle, 'professional');
  assert.equal(sanitizeSettings({ style: 'raw' }).writingStyle, 'raw');
  assert.equal(sanitizeSettings({ style: 'developer' }).writingStyle, 'developer');
  assert.equal(sanitizeSettings({ style: 'clean' }).writingStyle, 'auto');
});

test('per-app overrides store language and writing style with legacy migration', () => {
  const out = sanitizeAppOverrides([
    { app: '  WhatsApp.EXE ', language: 'hinglish', style: 'casual' },
    { app: 'whatsapp.exe', outputLanguage: 'english', writingStyle: 'professional' },
    { app: 'Gmail', language: 'preserve' },
    { app: 'Outlook', style: 'notes' },
    { app: 'Slack', style: 'chat' },
    { app: 'Notion', language: 'auto', style: 'auto' },
    { app: 'Bad', language: 'nonsense', style: 'nonsense' },
    null
  ]);
  assert.deepEqual(out, [
    { app: 'whatsapp.exe', language: 'english', style: 'professional' },
    { app: 'Gmail', language: 'preserve', style: 'auto' },
    { app: 'Outlook', language: 'auto', style: 'notes' },
    { app: 'Slack', language: 'auto', style: 'casual' },
    { app: 'Notion', language: 'auto', style: 'auto' }
  ]);
  const data = sanitizeData({ settings: { appOverrides: out } });
  assert.deepEqual(data.settings.appOverrides, out);
});

test('command shortcut defaults to Ctrl+Shift+M and rejects invalid combos', () => {
  assert.deepEqual(DEFAULT_SETTINGS.commandKeys, ['ControlLeft', 'ShiftLeft', 'KeyM']);
  assert.deepEqual(sanitizeSettings(null).commandKeys, DEFAULT_SETTINGS.commandKeys);
  assert.deepEqual(sanitizeSettings({ commandKeys: ['ControlLeft', 'ShiftLeft', 'KeyK'] }).commandKeys, [
    'ControlLeft',
    'ShiftLeft',
    'KeyK'
  ]);
  assert.deepEqual(sanitizeSettings({ commandKeys: ['KeyM'] }).commandKeys, DEFAULT_SETTINGS.commandKeys);
  assert.deepEqual(sanitizeSettings({ commandKeys: ['ControlLeft', 'ShiftLeft'] }).commandKeys, DEFAULT_SETTINGS.commandKeys);
  assert.deepEqual(sanitizeSettings({ commandKeys: ['ControlLeft', 'KeyA', 'KeyB'] }).commandKeys, DEFAULT_SETTINGS.commandKeys);
  // A command shortcut must never contain the whole talk chord.
  const base = sanitizeSettings({ holdKeys: ['ControlLeft', 'ShiftLeft'] });
  assert.deepEqual(base.commandKeys, []);
  const restored = sanitizeSettings({ holdKeys: ['ControlLeft', 'AltLeft'] }, base);
  assert.deepEqual(restored.commandKeys, DEFAULT_SETTINGS.commandKeys);
});
