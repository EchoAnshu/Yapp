'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectAppStyle, matchesApp, resolveStyle, describeApp, isTerminal, pasteShortcutFor } = require('../src/apps');
const { sanitizeSettings } = require('../src/config');

test('built-in profiles map common apps from process names', () => {
  assert.equal(detectAppStyle({ exe: 'OUTLOOK.EXE', name: 'OUTLOOK', title: 'Inbox - Outlook' }), 'email');
  assert.equal(detectAppStyle({ exe: 'whatsapp.exe', name: 'WhatsApp', title: 'WhatsApp' }), 'chat');
  assert.equal(detectAppStyle({ exe: 'Discord.exe', name: 'Discord', title: 'general' }), 'chat');
  assert.equal(detectAppStyle({ exe: 'Code.exe', name: 'Code', title: 'main.js - Yapp - Visual Studio Code' }), 'developer');
  assert.equal(detectAppStyle({ exe: 'Cursor.exe', name: 'Cursor', title: 'settings.js' }), 'developer');
  assert.equal(detectAppStyle({ exe: 'Notepad.exe', name: 'Notepad', title: 'notes.txt - Notepad' }), 'clean');
  assert.equal(detectAppStyle({ exe: 'wordpad.exe', name: 'WordPad', title: 'Draft - WordPad' }), 'clean');
  assert.equal(detectAppStyle({ exe: 'Obsidian.exe', name: 'Obsidian', title: 'Daily' }), 'notes');
});

test('browser window titles pick the matching web app', () => {
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'ChatGPT - Google Chrome' }), 'prompt');
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'Claude' }), 'prompt');
  assert.equal(detectAppStyle({ exe: 'msedge.exe', name: 'msedge', title: 'Inbox (3) - Gmail - Microsoft Edge' }), 'email');
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'Google' }), '');
  assert.equal(detectAppStyle({ exe: 'chrome.exe', name: 'chrome', title: 'Project notes - Notion' }), 'notes');
});

test('unknown or missing app info never guesses', () => {
  assert.equal(detectAppStyle(null), '');
  assert.equal(detectAppStyle({}), '');
  assert.equal(detectAppStyle({ exe: 'explorer.exe', name: 'explorer', title: 'Downloads' }), '');
});

test('manual style is used unless automatic matching is enabled', () => {
  const settings = sanitizeSettings({ style: 'clean', appStyles: false });
  const outlook = { exe: 'outlook.exe', name: 'OUTLOOK', title: 'Inbox' };
  assert.equal(resolveStyle(settings, outlook), 'clean');
  assert.equal(resolveStyle(settings, null), 'clean');
  assert.equal(resolveStyle({ ...settings, appStyles: true }, outlook), 'email');
  assert.equal(resolveStyle({ ...settings, appStyles: true }, { exe: 'explorer.exe', name: 'explorer', title: 'Home' }), 'clean');
  assert.equal(resolveStyle({ style: 'raw' }, { exe: 'explorer.exe', name: 'explorer', title: 'Home' }), 'raw');
});

test('per-app overrides win over automatic matching and manual style', () => {
  const settings = sanitizeSettings({
    style: 'clean',
    appStyles: true,
    appOverrides: [
      { app: 'whatsapp.exe', style: 'notes' },
      { app: 'Inbox', style: 'chat' },
      { app: 'chatgpt', style: 'developer' }
    ]
  });
  const whatsapp = { exe: 'WhatsApp.exe', name: 'WhatsApp', title: 'WhatsApp' };
  const outlook = { exe: 'OUTLOOK.EXE', name: 'OUTLOOK', title: 'Inbox - Outlook' };
  const chatgpt = { exe: 'chrome.exe', name: 'chrome', title: 'ChatGPT - Google Chrome' };
  assert.equal(resolveStyle(settings, whatsapp), 'notes');
  assert.equal(resolveStyle(settings, outlook), 'chat');
  assert.equal(resolveStyle(settings, chatgpt), 'developer');
});

test('override matching is case-insensitive and ignores invalid rules', () => {
  const info = { exe: 'Slack.exe', name: 'Slack', title: 'Yapp team - Slack' };
  assert.equal(matchesApp('slack.exe', info), true);
  assert.equal(matchesApp('SLACK', info), true);
  assert.equal(matchesApp('yapp team', info), true);
  assert.equal(matchesApp('', info), false);
  assert.equal(matchesApp('discord', info), false);
  const settings = {
    style: 'clean',
    appStyles: true,
    appOverrides: [{ app: 'slack', style: 'bogus' }, { app: 'slack.exe', style: 'chat' }]
  };
  assert.equal(resolveStyle(settings, info), 'chat');
});

test('terminals use Ctrl+Shift+V paste and browsers never do', () => {
  assert.equal(isTerminal({ exe: 'WindowsTerminal.exe', name: 'Windows Terminal', title: 'PowerShell' }), true);
  assert.equal(isTerminal({ exe: 'pwsh.exe', name: 'pwsh', title: 'pwsh' }), true);
  assert.equal(isTerminal({ exe: 'cmd.exe', name: 'cmd', title: 'C:\\' }), true);
  assert.equal(isTerminal({ exe: 'mintty.exe', name: 'mintty', title: 'Git Bash' }), true);
  assert.equal(isTerminal({ exe: 'alacritty.exe', name: 'Alacritty', title: '' }), true);
  assert.equal(isTerminal({ exe: 'unknown.exe', name: '', title: 'Administrator: Command Prompt' }), true);
  assert.equal(isTerminal({ exe: 'unknown.exe', name: '', title: 'Windows PowerShell' }), true);
  assert.equal(isTerminal({ exe: 'chrome.exe', name: 'chrome', title: 'PowerShell - Google Chrome' }), false);
  assert.equal(isTerminal({ exe: 'Code.exe', name: 'Code', title: 'main.js - Yapp - Visual Studio Code' }), false);
  assert.equal(isTerminal({ exe: 'Notepad.exe', name: 'Notepad', title: 'notes.txt - Notepad' }), false);
  assert.equal(isTerminal({}), false);
  assert.equal(isTerminal(null), false);
  assert.equal(pasteShortcutFor({ exe: 'WindowsTerminal.exe', name: 'Windows Terminal', title: '' }), 'ctrl-shift-v');
  assert.equal(pasteShortcutFor({ exe: 'Notepad.exe', name: 'Notepad', title: 'notes.txt - Notepad' }), 'ctrl-v');
});

test('describeApp formats a compact label for the UI', () => {
  assert.equal(describeApp(null), '');
  assert.equal(describeApp({}), '');
  assert.equal(describeApp({ exe: 'OUTLOOK.EXE', name: 'OUTLOOK', title: 'Inbox - Outlook' }), 'OUTLOOK — Inbox - Outlook');
  assert.equal(describeApp({ exe: 'C:\\Program Files\\App\\thing.exe', name: '', title: '' }), 'thing.exe');
  const long = describeApp({ name: 'chrome', title: 'x'.repeat(120) });
  assert.ok(long.length < 80);
  assert.ok(long.endsWith('…'));
});
