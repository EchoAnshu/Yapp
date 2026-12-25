'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  detectAppContext,
  detectAppStyle,
  isBrowser,
  matchesApp,
  profileForStyle,
  resolveContext
} = require('../src/apps');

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
  assert.equal(detectAppContext({ exe: 'unknown.exe', name: 'unknown', title: 'Notepad' }).profile, 'notes');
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
