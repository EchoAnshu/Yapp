'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanText, protectSnippets, restoreSnippets } = require('../src/cleanup');

test('empty input stays empty', () => {
  assert.deepEqual(cleanText('   \n '), { text: '', enter: false, edits: [] });
  assert.deepEqual(cleanText(null), { text: '', enter: false, edits: [] });
});

test('basic spacing and sentence case', () => {
  assert.equal(cleanText('hello world').text, 'Hello world');
  assert.equal(cleanText('hello world. how are you').text, 'Hello world. How are you');
  assert.equal(cleanText('i think i am ready').text, 'I think I am ready');
});

test('removes fillers', () => {
  assert.equal(cleanText('um so I think uh we should go').text, 'So I think we should go');
  assert.equal(cleanText('we should, um, go now').text, 'We should go now');
  assert.equal(cleanText('um hello', { fillers: false }).text, 'Um hello');
});

test('spoken punctuation commands', () => {
  assert.equal(cleanText('hello comma world period').text, 'Hello, world.');
  assert.equal(cleanText('what time is it question mark').text, 'What time is it?');
  assert.equal(cleanText('wait exclamation mark').text, 'Wait!');
  assert.equal(cleanText('first line new line second line').text, 'First line\nSecond line');
  assert.equal(cleanText('one new paragraph two').text, 'One\n\nTwo');
  assert.equal(cleanText('use open paren optional close paren').text, 'Use (optional)');
  assert.equal(cleanText('hello comma world', { commands: false }).text, 'Hello comma world');
});

test('press enter is extracted, not typed', () => {
  const a = cleanText('open the door press enter');
  assert.equal(a.text, 'Open the door');
  assert.equal(a.enter, true);
  const b = cleanText('hello press enter world');
  assert.equal(b.text, 'Hello\nWorld');
  assert.equal(b.enter, false);
});

test('fixes single-word false starts', () => {
  assert.equal(cleanText('meet at 3, actually 4').text, 'Meet at 4');
  assert.equal(cleanText('lets go to the park, i mean the beach').text, 'Lets go to the beach');
});

test('fixes two-word false starts', () => {
  assert.equal(cleanText('send it to john, no wait, to mary').text, 'Send it to mary');
});

test('scratch that drops the current sentence', () => {
  assert.equal(cleanText('buy milk scratch that buy bread').text, 'Buy bread');
  assert.equal(cleanText('first sentence. scratch that second one').text, 'Second one');
});

test('drops repeated words', () => {
  assert.equal(cleanText('I I think the the cat sat').text, 'I think the cat sat');
});

test('dictionary replaces phrases case-insensitively without breaking regex chars', () => {
  const dictionary = [
    { from: 'yapp', to: 'Yapp' },
    { from: 'open ai', to: 'OpenAI' },
    { from: 'c++', to: 'C++' }
  ];
  assert.equal(cleanText('yapp is great', { dictionary }).text, 'Yapp is great');
  assert.equal(cleanText('i use open ai daily', { dictionary }).text, 'I use OpenAI daily');
  assert.equal(cleanText('i like c++ a lot', { dictionary }).text, 'I like C++ a lot');
});

test('snippets insert their text, longest trigger wins', () => {
  const snippets = [
    { trigger: 'email', text: 'SHORT' },
    { trigger: 'my email', text: 'anshu@example.com' }
  ];
  assert.equal(cleanText('send my email now', { snippets }).text, 'Send anshu@example.com now');
  assert.equal(cleanText('send email now', { snippets }).text, 'Send SHORT now');
});

test('raw mode keeps text but collapses whitespace', () => {
  assert.deepEqual(cleanText('um hello   world', { mode: 'raw', fillers: true }), { text: 'um hello world', enter: false, edits: [] });
});

test('capitalize can be turned off', () => {
  assert.equal(cleanText('hello world', { capitalize: false }).text, 'hello world');
});

test('whitespace around punctuation is tidied', () => {
  assert.equal(cleanText('hello , world !').text, 'Hello, world!');
  assert.equal(cleanText('a   b\tc').text, 'A b c');
});

test('smart list formats spoken numbered items', () => {
  assert.equal(cleanText('one buy milk two finish assignment three go to gym').text, '1. Buy milk\n2. Finish assignment\n3. Go to gym');
  assert.equal(cleanText('pehla kaam assignment complete karna dusra gym jana teesra project push karna').text, '1. Kaam assignment complete karna\n2. Gym jana\n3. Project push karna');
  assert.equal(cleanText('buy 2 eggs and 3 milk').text, 'Buy 2 eggs and 3 milk');
});

test('voice edit commands can delete last word', () => {
  const r = cleanText('hello world delete last word');
  assert.equal(r.text, 'Hello');
});

test('smart lists support explicit leads, bullets, checklists and Hinglish markers', () => {
  assert.equal(cleanText('Make a list, one banana, two apple, three guava').text, '1. Banana\n2. Apple\n3. Guava');
  assert.equal(cleanText('Make bullets: one banana, two apple, three guava').text, '- Banana\n- Apple\n- Guava');
  assert.equal(cleanText('Here is a checklist: one buy milk two finish report three call mom').text, '- [ ] Buy milk\n- [ ] Finish report\n- [ ] Call mom');
  assert.equal(cleanText('List banao: pehla ek banana, dusra do apple, teesra teen guava').text, '1. Banana\n2. Apple\n3. Guava');
  assert.equal(cleanText('1. Existing item\n2. Second item').text, '1. Existing item\n2. Second item');
  assert.equal(cleanText('two apples and three oranges are enough').text, 'Two apples and three oranges are enough');
  assert.equal(cleanText('Make a list: milk, eggs, and bread').text, '1. Milk\n2. Eggs\n3. Bread');
  assert.equal(cleanText('List banao: doodh, ande, aur bread').text, '1. Doodh\n2. Ande\n3. Bread');
  assert.equal(cleanText('Bullet list banao: assignment karna, gym jana, code push karna').text, '- Assignment karna\n- Gym jana\n- Code push karna');
  assert.equal(cleanText('Points mein likho: pehla ek report bhejna, doosra call karna, tisra sleep karna').text, '- Report bhejna\n- Call karna\n- Sleep karna');
  assert.equal(cleanText('number 1 buy milk number 2 finish report').text, '1. Buy milk\n2. Finish report');
  assert.equal(cleanText('bullet milk bullet eggs').text, '- Milk\n- Eggs');
  assert.equal(cleanText('bullet point deploy app bullet point notify team').text, '- Deploy app\n- Notify team');
  assert.equal(cleanText('sabse pehle pani piyo, uske baad workout karo, phir breakfast, aakhir mein coding').text, 'Sabse pehle pani piyo, uske baad workout karo, phir breakfast, aakhir mein coding');
  assert.equal(cleanText('pahla chai doosra toast tisra office').text, '1. Chai\n2. Toast\n3. Office');
  assert.equal(cleanText('firstly plan, secondly build, thirdly test').text, '1. Plan\n2. Build\n3. Test');
  assert.equal(cleanText('ek chai do coffee teen juice').text, '1. Chai\n2. Coffee\n3. Juice');
  assert.equal(cleanText('point one install deps point two run tests').text, '1. Install deps\n2. Run tests');
  assert.equal(cleanText('ek list banao: pehla chai, dusra coffee, teesra biscuit').text, '1. Chai\n2. Coffee\n3. Biscuit');
  assert.equal(cleanText('bullet point one deploy app bullet point two test app').text, '- Deploy app\n- Test app');
  assert.equal(cleanText('I have one pen and two books').text, 'I have one pen and two books');
});

test('ordinary negation is preserved while backtracking corrections still apply', () => {
  assert.equal(cleanText('I did not say no to coffee').text, 'I did not say no to coffee');
  assert.equal(cleanText('I do not want coffee').text, 'I do not want coffee');
  assert.equal(cleanText('Coffee at three, no, make it two').text, 'Coffee at two');
  assert.equal(cleanText('Coffee at three, no make it two.', { capitalize: false }).text, 'Coffee at two.');
  assert.equal(cleanText('Coffee at three, no make it two and tea at four, actually five').text, 'Coffee at two and tea at five');
  assert.equal(cleanText('send it to john, no wait, to mary').text, 'Send it to mary');
});

test('dictionary corrections inside list items are kept', () => {
  const text = cleanText('Make bullet points: ek banana, do apple, teen guava', {
    dictionary: [{ from: 'apple', to: 'Apple Inc.' }]
  }).text;
  assert.equal(text, '- Banana\n- Apple Inc.\n- Guava');
});

test('snippets are protected from rewriting and restored exactly with newlines', () => {
  const snippets = [{ trigger: 'my sig', text: 'Best regards,\nAnshu\n  Founder' }];
  const protectedInput = protectSnippets('Please add my sig now and my sig again', snippets);
  assert.equal(protectedInput.text, 'Please add [[YAPP_SNIPPET_1]] now and [[YAPP_SNIPPET_2]] again');
  assert.equal(protectedInput.slots.length, 2);
  const restored = restoreSnippets('Please add [[YAPP_SNIPPET_1]] now and [[YAPP_SNIPPET_2]] again.', protectedInput.slots);
  assert.equal(restored.ok, true);
  assert.equal(restored.text, 'Please add Best regards,\nAnshu\n  Founder now and Best regards,\nAnshu\n  Founder again.');
  assert.equal(restoreSnippets('Missing [[YAPP_SNIPPET_1]]', protectedInput.slots).ok, false);
  const direct = cleanText('Please add my sig now', { snippets, capitalize: false });
  assert.equal(direct.text, 'Please add Best regards,\nAnshu\n  Founder now');
});

test('raw mode keeps the transcript unexpanded and collapses whitespace', () => {
  const snippets = [{ trigger: 'sig', text: '  Line one\nLine two  ' }];
  const out = cleanText('prefix sig suffix', { mode: 'raw', snippets });
  assert.equal(out.text, 'prefix sig suffix');
});
