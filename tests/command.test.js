'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_SPOKEN_INSTRUCTION, normalizeCommandSpeech, resolveCommandInstruction } = require('../src/command');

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
