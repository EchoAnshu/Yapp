'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  detectAppContext,
  detectAppStyle,
  isBrowser,
  matchesApp,
  profileForStyle,
  resolveContext,
  resolveAppPolicy
} = require('../src/apps');
const { sanitizeSettings } = require('../src/config');

test('detectAppContext returns profile, style, label and source for known apps', () => {
  assert.deepEqual(detectAppContext({ exe: 'OUTLOOK.EXE', name: 'OUTLOOK', title: 'Inbox - Outlook' }), {
    style: 'email',
    profile: 'outlook',
    label: 'Outlook',
    source: 'auto'
  });
  assert.deepEqual(detectAppContext({ exe: 'whatsapp.exe', name: 'WhatsApp', title: 'WhatsApp' }), {
    style: 'chat',
    profile: 'whatsapp',
    label: 'WhatsApp',
    source: 'auto'
  });
  assert.equal(detectAppContext({ exe: 'chrome.exe', name: 'chrome', title: 'ChatGPT - Google Chrome' }).profile, 'chatgpt');
  assert.equal(detectAppContext({ exe: 'msedge.exe', name: 'msedge', title: 'Inbox (3) - Gmail - Microsoft Edge' }).profile, 'gmail');
  assert.equal(detectAppContext({ exe: 'chrome.exe', name: 'chrome', title: 'Project notes - Notion' }).profile, 'notion');
  assert.equal(detectAppContext({ exe: 'chrome.exe', name: 'chrome', title: 'Google' }), null);
  assert.equal(detectAppContext({ exe: 'explorer.exe', name: 'explorer', title: 'Downloads' }), null);
  assert.equal(detectAppContext(null), null);
});

test('browser classification requires known web apps and honors search exclusions', () => {
  assert.equal(isBrowser({ exe: 'C:\\Program Files\\Google\\Chrome\\chrome.exe', name: 'chrome', title: '' }), true);
  assert.equal(isBrowser({ exe: 'OUTLOOK.EXE', name: 'OUTLOOK', title: '' }), false);
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'ChatGPT - Google Search' }), '');
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'Grok - Google Search' }), '');
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'Grok' }), 'prompt');
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'GitHub' }), '');
  assert.equal(detectAppStyle({ exe: 'brave.exe', name: 'brave', title: 'VS Code - vscode.dev' }), 'developer');
});

test('non-browser titles can match without process rules', () => {
  assert.equal(detectAppContext({ exe: 'thunderbird.exe', name: 'thunderbird', title: 'Inbox - Work' }).profile, 'email');
  assert.equal(detectAppContext({ exe: 'someapp.exe', name: 'someapp', title: 'Discord' }).profile, 'chat');
  assert.equal(detectAppContext({ exe: 'unknown.exe', name: 'unknown', title: 'Notepad' }).profile, 'text');
  assert.equal(detectAppContext({ exe: 'OneNote.exe', name: 'OneNote', title: 'Daily notes' }).profile, 'notes');
});

test('resolveContext reports override, auto and manual sources', () => {
  const info = { exe: 'chrome.exe', name: 'chrome', title: 'Inbox (3) - Gmail - Google Chrome' };
  const override = resolveContext({
    style: 'notes',
    appStyles: true,
    appOverrides: [{ app: 'chrome', style: 'chat' }]
  }, info);
  assert.deepEqual(override, { style: 'chat', profile: 'chat', source: 'override', label: 'chrome' });

  const auto = resolveContext({ style: 'notes', appStyles: true, appOverrides: [] }, info);
  assert.deepEqual(auto, { style: 'email', profile: 'gmail', source: 'auto', label: 'Gmail' });

  const manual = resolveContext({ style: 'notes', appStyles: false }, info);
  assert.deepEqual(manual, { style: 'notes', profile: 'notes', source: 'manual', label: '' });

  const unknown = resolveContext({ style: 'clean', appStyles: true }, { exe: 'chrome.exe', name: 'chrome', title: 'Google' });
  assert.deepEqual(unknown, { style: 'clean', profile: 'clean', source: 'manual', label: '' });

  const invalidOverride = resolveContext({
    style: 'clean',
    appStyles: true,
    appOverrides: [{ app: 'chrome', style: 'bogus' }, { app: '', style: 'notes' }]
  }, info);
  assert.equal(invalidOverride.profile, 'gmail');

  const noInfo = resolveContext({ style: 'prompt', appStyles: true }, null);
  assert.equal(noInfo.profile, 'prompt');
  assert.equal(noInfo.source, 'manual');
});

test('resolveAppPolicy applies automatic language and writing style per app', () => {
  const settings = sanitizeSettings({});
  const policy = (info) => resolveAppPolicy(settings, info);

  const whatsapp = policy({ exe: 'WhatsApp.exe', name: 'WhatsApp', title: 'WhatsApp' });
  assert.equal(whatsapp.outputLanguage, 'preserve');
  assert.equal(whatsapp.writingStyle, 'casual');
  assert.equal(whatsapp.style, 'chat');
  assert.equal(whatsapp.profile, 'whatsapp');
  assert.equal(whatsapp.label, 'WhatsApp');
  assert.equal(whatsapp.source, 'auto');
  assert.equal(whatsapp.languageSource, 'auto');
  assert.equal(whatsapp.writingStyleSource, 'auto');

  const instagram = policy({ exe: 'chrome.exe', name: 'chrome', title: 'Instagram' });
  assert.equal(instagram.profile, 'instagram');
  assert.equal(instagram.outputLanguage, 'preserve');
  assert.equal(instagram.writingStyle, 'casual');

  const discord = policy({ exe: 'someapp.exe', name: 'someapp', title: 'Discord' });
  assert.equal(discord.profile, 'chat');
  assert.equal(discord.outputLanguage, 'preserve');
  assert.equal(discord.writingStyle, 'casual');

  const gmail = policy({ exe: 'chrome.exe', name: 'chrome', title: 'Inbox (3) - Gmail - Google Chrome' });
  assert.equal(gmail.profile, 'gmail');
  assert.equal(gmail.outputLanguage, 'english');
  assert.equal(gmail.writingStyle, 'professional');
  assert.equal(gmail.style, 'email');

  const outlook = policy({ exe: 'OUTLOOK.EXE', name: 'OUTLOOK', title: 'Inbox - Outlook' });
  assert.equal(outlook.profile, 'outlook');
  assert.equal(outlook.outputLanguage, 'english');
  assert.equal(outlook.writingStyle, 'professional');

  const chatgpt = policy({ exe: 'chrome.exe', name: 'chrome', title: 'ChatGPT - Google Chrome' });
  assert.equal(chatgpt.profile, 'chatgpt');
  assert.equal(chatgpt.outputLanguage, 'english');
  assert.equal(chatgpt.writingStyle, 'prompt');

  const claude = policy({ exe: 'chrome.exe', name: 'chrome', title: 'Claude' });
  assert.equal(claude.profile, 'claude');
  assert.equal(claude.writingStyle, 'prompt');
  const gemini = policy({ exe: 'chrome.exe', name: 'chrome', title: 'Gemini' });
  assert.equal(gemini.profile, 'gemini');
  assert.equal(gemini.outputLanguage, 'english');

  const notion = policy({ exe: 'chrome.exe', name: 'chrome', title: 'Project notes - Notion' });
  assert.equal(notion.profile, 'notion');
  assert.equal(notion.outputLanguage, 'preserve');
  assert.equal(notion.writingStyle, 'notes');

  const notes = policy({ exe: 'OneNote.exe', name: 'OneNote', title: 'Daily notes' });
  assert.equal(notes.profile, 'notes');
  assert.equal(notes.outputLanguage, 'preserve');
  assert.equal(notes.writingStyle, 'notes');
  assert.equal(notes.style, 'notes');

  const notepad = policy({ exe: 'Notepad.exe', name: 'Notepad', title: 'notes.txt - Notepad' });
  assert.equal(notepad.profile, 'text');
  assert.equal(notepad.outputLanguage, 'preserve');
  assert.equal(notepad.writingStyle, 'natural');
  assert.equal(notepad.style, 'clean');
  assert.equal(notepad.label, 'Plain text');

  const wordpad = policy({ exe: 'wordpad.exe', name: 'WordPad', title: 'Draft - WordPad' });
  assert.equal(wordpad.profile, 'text');
  assert.equal(wordpad.outputLanguage, 'preserve');
  assert.equal(wordpad.writingStyle, 'natural');

  const developer = policy({ exe: 'Code.exe', name: 'Code', title: 'main.js - Visual Studio Code' });
  assert.equal(developer.profile, 'developer');
  assert.equal(developer.outputLanguage, 'preserve');
  assert.equal(developer.writingStyle, 'developer');

  const unknown = policy({ exe: 'explorer.exe', name: 'explorer', title: 'Downloads' });
  assert.equal(unknown.outputLanguage, 'preserve');
  assert.equal(unknown.writingStyle, 'natural');
  assert.equal(unknown.style, 'clean');
  assert.equal(unknown.profile, 'clean');
  assert.equal(unknown.label, '');
  assert.equal(unknown.source, 'manual');

  const noInfo = resolveAppPolicy(settings, null);
  assert.equal(noInfo.outputLanguage, 'preserve');
  assert.equal(noInfo.writingStyle, 'natural');
});

test('resolveAppPolicy supports independent global and per-app choices', () => {
  const global = sanitizeSettings({ outputLanguage: 'hinglish', writingStyle: 'notes' });
  const whatsapp = { exe: 'WhatsApp.exe', name: 'WhatsApp', title: 'WhatsApp' };
  const fromGlobal = resolveAppPolicy(global, whatsapp);
  assert.equal(fromGlobal.outputLanguage, 'hinglish');
  assert.equal(fromGlobal.writingStyle, 'notes');
  assert.equal(fromGlobal.style, 'notes');
  assert.equal(fromGlobal.profile, 'notes');
  assert.equal(fromGlobal.languageSource, 'global');
  assert.equal(fromGlobal.writingStyleSource, 'global');
  assert.equal(fromGlobal.source, 'manual');

  const mixed = sanitizeSettings({
    outputLanguage: 'english',
    writingStyle: 'professional',
    appOverrides: [
      { app: 'WhatsApp', language: 'hinglish', style: 'auto' },
      { app: 'Notion', language: 'auto', style: 'notes' },
      { app: 'Gmail', language: 'preserve', style: 'natural' }
    ]
  });
  const chat = resolveAppPolicy(mixed, whatsapp);
  assert.equal(chat.outputLanguage, 'hinglish');
  assert.equal(chat.languageSource, 'override');
  assert.equal(chat.writingStyle, 'casual');
  assert.equal(chat.writingStyleSource, 'auto');
  assert.equal(chat.style, 'chat');
  assert.equal(chat.profile, 'whatsapp');
  assert.equal(chat.source, 'override');

  const notion = resolveAppPolicy(mixed, { exe: 'chrome.exe', name: 'chrome', title: 'Project notes - Notion' });
  assert.equal(notion.outputLanguage, 'preserve');
  assert.equal(notion.languageSource, 'auto');
  assert.equal(notion.writingStyle, 'notes');
  assert.equal(notion.writingStyleSource, 'override');
  assert.equal(notion.profile, 'notion');

  const gmail = resolveAppPolicy(mixed, { exe: 'chrome.exe', name: 'chrome', title: 'Inbox - Gmail' });
  assert.equal(gmail.outputLanguage, 'preserve');
  assert.equal(gmail.writingStyle, 'natural');
  assert.equal(gmail.style, 'clean');
  assert.equal(gmail.profile, 'clean');
  assert.equal(gmail.label, 'Gmail');
  assert.equal(gmail.languageSource, 'override');
  assert.equal(gmail.writingStyleSource, 'override');
});

test('per-app Auto opts back into app detection instead of inheriting global settings', () => {
  const settings = sanitizeSettings({
    outputLanguage: 'english',
    writingStyle: 'professional',
    appOverrides: [{ app: 'WhatsApp', language: 'auto', style: 'auto' }]
  });
  const policy = resolveAppPolicy(settings, { exe: 'WhatsApp.exe', name: 'WhatsApp', title: 'WhatsApp' });
  assert.equal(policy.outputLanguage, 'preserve');
  assert.equal(policy.writingStyle, 'casual');
  assert.equal(policy.style, 'chat');
  assert.equal(policy.profile, 'whatsapp');
  assert.equal(policy.label, 'WhatsApp');
  assert.equal(policy.source, 'override');
  assert.equal(policy.languageSource, 'auto');
  assert.equal(policy.writingStyleSource, 'auto');
});

test('matchesApp and profileForStyle handle edge inputs', () => {
  const info = { exe: 'C:\\Program Files\\Slack\\slack.exe', name: 'Slack', title: 'Yapp team - Slack' };
  assert.equal(matchesApp('slacks', info), false);
  assert.equal(matchesApp('slack.exe', info), true);
  assert.equal(matchesApp('C:\\Program Files\\Slack\\slack.exe', info), true);
  assert.equal(matchesApp('team - sl', info), true);
  assert.equal(matchesApp('s', info), false);
  assert.equal(matchesApp('', info), false);
  assert.equal(matchesApp('slack', null), false);
  assert.equal(profileForStyle('email'), 'email');
  assert.equal(profileForStyle('bogus'), 'clean');
});
