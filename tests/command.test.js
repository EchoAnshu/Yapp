'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_SPOKEN_INSTRUCTION,
  normalizeCommandSpeech,
  resolveCommandInstruction,
  looksLikeEditingInstruction,
  parseVoiceCommand
} = require('../src/command');

const saved = [
  { label: 'Standup update', text: 'Summarize my updates as three short bullets.' },
  { label: 'Reply to Sam', text: '  Write a brief, friendly reply.  ' }
];

test('saved instruction labels match regardless of case or punctuation', () => {
  assert.deepEqual(resolveCommandInstruction(' standup update. ', saved), {
    instruction: 'Summarize my updates as three short bullets.',
    label: 'Standup update'
  });
  assert.deepEqual(resolveCommandInstruction('REPLY TO SAM!', saved), {
    instruction: 'Write a brief, friendly reply.',
    label: 'Reply to Sam'
  });
  assert.equal(normalizeCommandSpeech('  Reply,  to   Sam! '), 'reply to sam');
});

test('unmatched or partial labels are sent as spoken', () => {
  assert.deepEqual(resolveCommandInstruction('  make   this formal ', saved), {
    instruction: 'make this formal',
    label: ''
  });
  assert.deepEqual(resolveCommandInstruction('standup', saved), { instruction: 'standup', label: '' });
  assert.deepEqual(resolveCommandInstruction('', saved), { instruction: '', label: '' });
  assert.deepEqual(resolveCommandInstruction(null, saved), { instruction: '', label: '' });
});

test('invalid saved rows are ignored and spoken text is capped', () => {
  assert.deepEqual(
    resolveCommandInstruction('shout it', [null, { label: '', text: 'x' }, { label: 'shout it', text: '  ' }]),
    { instruction: 'shout it', label: '' }
  );
  assert.equal(resolveCommandInstruction('a'.repeat(5000), []).instruction.length, MAX_SPOKEN_INSTRUCTION);
  assert.deepEqual(resolveCommandInstruction('anything', 'not a list'), { instruction: 'anything', label: '' });
});

test('voice commands recognize likely Yapp prefixes before clear editing instructions', () => {
  for (const prefix of ['Yapp', 'Yap', 'Yaap', 'YAPP', 'Yep', 'Yup']) {
    assert.deepEqual(parseVoiceCommand(prefix + ', make this formal.', saved), {
      matched: true,
      command: 'make this formal.',
      instruction: 'make this formal.',
      label: ''
    });
  }
  assert.equal(parseVoiceCommand('Yapp, shorten this.', saved).instruction, 'shorten this.');
  assert.equal(parseVoiceCommand('Yapp, turn this into bullets.', saved).instruction, 'turn this into bullets.');
  assert.equal(parseVoiceCommand('Yapp, fix grammar.', saved).instruction, 'fix grammar.');
  assert.equal(parseVoiceCommand('Yapp: translate this into English.', saved).instruction, 'translate this into English.');
  assert.equal(parseVoiceCommand('Yapp, please make this more professional.', saved).instruction, 'please make this more professional.');
  assert.equal(parseVoiceCommand('Yapp, bhai isko chhota kar do.', saved).instruction, 'bhai isko chhota kar do.');
  assert.equal(parseVoiceCommand('Yapp, yeh message short karo.', saved).instruction, 'yeh message short karo.');
  assert.equal(parseVoiceCommand('Yapp, is text ko English mein translate karo.', saved).instruction, 'is text ko English mein translate karo.');
  assert.equal(parseVoiceCommand('Yapp, isko formal bana do.', saved).instruction, 'isko formal bana do.');
});

test('leading wake fillers and polite requests still work without false triggers', () => {
  for (const text of [
    'Hey Yapp, make it formal.',
    'Okay, Yapp, make this shorter.',
    'Please Yapp, make this formal.',
    'Um, Yapp, summarize this.',
    'Yapp, can you make this formal?',
    'Yapp, could you please shorten this?'
  ]) {
    const parsed = parseVoiceCommand(text, saved);
    assert.ok(parsed && !parsed.external, text);
    assert.equal(parsed.matched, true, text);
  }
  assert.equal(parseVoiceCommand('Hey Yapp, make it formal.', saved).command, 'make it formal.');
  assert.equal(parseVoiceCommand('Please Yapp, make this formal.', saved).instruction, 'make this formal.');
  for (const text of [
    'Hey Yapp, this app is useful.',
    'Okay Yapp, I will send it tomorrow.',
    'Please Yapp, I will call you later.',
    'Yapp, I will send it tomorrow',
    'Yapp, this app is useful.'
  ]) {
    assert.equal(parseVoiceCommand(text, saved), null, text);
  }
});

test('voice prefixes expand saved labels and stay out of ordinary dictation', () => {
  assert.deepEqual(parseVoiceCommand('Yapp, standup update.', saved), {
    matched: true,
    command: 'standup update.',
    instruction: 'Summarize my updates as three short bullets.',
    label: 'Standup update'
  });
  assert.equal(parseVoiceCommand('Yapp, reply to Sam', saved).label, 'Reply to Sam');
  for (const text of [
    '',
    'Yapp',
    'Yapp,',
    'Yapp is a helpful dictation app.',
    'Yapp, this app is useful.',
    'Yapp, make sure you call mom.',
    'Yapp, what is this?',
    'Yapp, is this grammar correct?',
    'Yep, I will send it tomorrow.',
    'Yup, sounds good.',
    'Yap, hello there.',
    'Yapp, yeh message short hai.',
    'Yapp, yeh text clear hai.',
    'Yapp, yeh note saaf hai.',
    'make this formal.'
  ]) {
    assert.equal(parseVoiceCommand(text, saved), null, text);
  }
});

test('external actions are detected, never treated as edits, and preserve scheduling details', () => {
  const schedule = parseVoiceCommand('Yapp, schedule it for 9 PM.', saved);
  assert.deepEqual(schedule.external, {
    action: 'schedule',
    spoken: 'schedule it for 9 PM.',
    params: { title: '', date: '', time: '9 PM' },
    missing: ['title', 'date'],
    message: 'Scheduling is not available in Yapp; nothing was scheduled or pasted. Heard time 9 PM. Missing title, date.'
  });

  const complete = parseVoiceCommand('Yapp, schedule a meeting with Sam tomorrow at 9 AM.', saved);
  assert.equal(complete.external.action, 'schedule');
  assert.deepEqual(complete.external.params, { title: 'meeting with Sam', date: 'tomorrow', time: '9 AM' });
  assert.deepEqual(complete.external.missing, []);
  assert.match(complete.external.message, /not available in Yapp/i);
  assert.match(complete.external.message, /nothing was scheduled or pasted/i);

  const empty = parseVoiceCommand('Yapp, schedule this.', saved);
  assert.deepEqual(empty.external.missing, ['title', 'date', 'time']);
  assert.match(empty.external.message, /Missing title, date, time\./);

  const polite = parseVoiceCommand('Yapp, could you please send this to Sam?', saved);
  assert.equal(polite.external.action, 'send');
  assert.equal(polite.external.spoken, 'send this to Sam?');
  assert.match(polite.external.message, /nothing was sent or pasted/i);

  assert.equal(parseVoiceCommand('Yapp, reply to Sam', []).external.action, 'send');
  assert.equal(parseVoiceCommand('Yapp, call mom.', saved).external.action, 'call');
  assert.equal(parseVoiceCommand('Yapp, open Notepad.', saved).external.action, 'app');
  assert.equal(parseVoiceCommand('Yapp, isko bhej do.', saved).external.action, 'send');
  assert.match(parseVoiceCommand('Yapp, isko bhej do.', saved).external.message, /nothing was sent or pasted/i);

  assert.equal(parseVoiceCommand('Yapp, isko chhota kar do.', saved).external, undefined);
  assert.equal(parseVoiceCommand('Yapp, make this shorter.', saved).external, undefined);
});

test('editing instruction detection rejects requests without a clear edit action', () => {
  assert.equal(looksLikeEditingInstruction('make this formal'), true);
  assert.equal(looksLikeEditingInstruction('turn it into an email'), true);
  assert.equal(looksLikeEditingInstruction('change the first line to be shorter'), true);
  assert.equal(looksLikeEditingInstruction('can you make this formal'), false);
  assert.equal(looksLikeEditingInstruction('make sure the door is locked'), false);
  assert.equal(looksLikeEditingInstruction('this is already short'), false);
  assert.equal(looksLikeEditingInstruction(''), false);
});
