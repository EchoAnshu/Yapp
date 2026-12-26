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

test('raw mode keeps the transcript unexpanded and preserves newlines', () => {
  const snippets = [{ trigger: 'sig', text: '  Line one\nLine two  ' }];
  const out = cleanText('prefix sig suffix', { mode: 'raw', snippets });
  assert.equal(out.text, 'prefix sig suffix');
  assert.equal(
    cleanText('1. Chai\n2. Coffee\n\n- Apple\n- Mango', { mode: 'raw' }).text,
    '1. Chai\n2. Coffee\n\n- Apple\n- Mango'
  );
  assert.equal(cleanText('a   b\n\n\nc\td', { mode: 'raw' }).text, 'a b\n\nc d');
});

test('smart list regression: Hinglish ordinals and removed instruction lead', () => {
  const raw = 'Ek list banao. Pehla chay, dusra kophi, teesra biskit, chautha chini, panchavi adrak.';
  assert.equal(
    cleanText(raw).text,
    '1. Chay\n2. Kophi\n3. Biskit\n4. Chini\n5. Adrak'
  );
  assert.equal(
    cleanText(raw, {
      dictionary: [
        { from: 'chay', to: 'Chai' },
        { from: 'kophi', to: 'Coffee' },
        { from: 'biskit', to: 'Biscuit' }
      ]
    }).text,
    '1. Chai\n2. Coffee\n3. Biscuit\n4. Chini\n5. Adrak'
  );
  const allTen = 'List banao. Pehla one, dusra two, teesra three, chautha four, panchva five, chhatha six, saatva seven, aathva eight, nauva nine, dasva ten.';
  assert.equal(
    cleanText(allTen).text,
    '1. One\n2. Two\n3. Three\n4. Four\n5. Five\n6. Six\n7. Seven\n8. Eight\n9. Nine\n10. Ten'
  );
  assert.equal(
    cleanText('1. List banao, pehla chay, dusra kophi, teesra biskit, chautha chini, panchavi adrak.').text,
    '1. Chay\n2. Kophi\n3. Biskit\n4. Chini\n5. Adrak'
  );
});

test('smart list regression: ordinal markers, inconsistent numbering and prose preservation', () => {
  const raw = 'Test no. 4, version no. 5th, Hello Patelites, Kaissa hai? Make and List, 1. Banana, 2. Apple, 3. Pomegranate, 5th, Mango.';
  assert.equal(
    cleanText(raw).text,
    'Test no. 4, version no. 5th, Hello Patelites, Kaissa hai?\n\n1. Banana\n2. Apple\n3. Pomegranate\n4. Mango'
  );
});

test('smart list regression: multiple lists, alphabetical markers and implicit continuation', () => {
  const raw = 'Test No.1 Make and List. 1. Banana, 2. Chickpeas, 3. Apple, 4. Oats, 5. Honey.Make a bullet list. A. Mango, B. Potato, C. Banana, Apple, Guava.';
  assert.equal(
    cleanText(raw).text,
    'Test No. 1\n\n1. Banana\n2. Chickpeas\n3. Apple\n4. Oats\n5. Honey\n\n- Mango\n- Potato\n- Banana\n- Apple\n- Guava'
  );
});

test('smart list preserves complex single items without blind splitting', () => {
  const spoken = 'Make a list: 1. Buy two apples and three oranges. 2. Research, design and implement the frontend. 3. Milk, preferably low-fat.';
  assert.equal(
    cleanText(spoken).text,
    '1. Buy two apples and three oranges\n2. Research, design and implement the frontend\n3. Milk, preferably low-fat'
  );
  const existing = '1. Buy two apples and three oranges.\n2. Research, design and implement the frontend.\n3. Milk, preferably low-fat.';
  assert.equal(cleanText(existing).text, existing);
});

test('smart list handles 10, 20 and 30 item lists with sequential numbering', () => {
  for (const count of [10, 20, 30]) {
    const raw = 'Make a list: ' + Array.from({ length: count }, (_, i) => (i + 1) + '. Item ' + (i + 1)).join(', ');
    const expected = Array.from({ length: count }, (_, i) => (i + 1) + '. Item ' + (i + 1)).join('\n');
    assert.equal(cleanText(raw).text, expected);
  }
});

test('smart list regression: missing first ordinal and phonetic chaute/panchavi variants', () => {
  assert.equal(
    cleanText('Ek list banao chai dusra kophi teesra bisket chaute chini panchva adrak.').text,
    '1. Chai\n2. Kophi\n3. Bisket\n4. Chini\n5. Adrak'
  );
  assert.equal(
    cleanText('Ek list banao pehla chai dusra kophi teesra bisket chaute chini panchavi adrak.', {
      dictionary: [
        { from: 'kophi', to: 'Coffee' },
        { from: 'bisket', to: 'Biscuit' }
      ]
    }).text,
    '1. Chai\n2. Coffee\n3. Biscuit\n4. Chini\n5. Adrak'
  );
});

test('smart list regression: single newline between items and blank line between independent lists', () => {
  assert.equal(
    cleanText('1. Banana\n\n2. Apples\n\n3. Guava\n\n- Milk\n\n- Jaggery\n\n- Guava').text,
    '1. Banana\n2. Apples\n3. Guava\n\n- Milk\n- Jaggery\n- Guava'
  );
  assert.equal(
    cleanText('1. Banana\n\n2. Apples\n\n1. Milk\n\n2. Jaggery').text,
    '1. Banana\n2. Apples\n\n1. Milk\n2. Jaggery'
  );
  assert.equal(
    cleanText('First paragraph.\n\nSecond paragraph.').text,
    'First paragraph.\n\nSecond paragraph.'
  );
  assert.equal(
    cleanText('1. Banana\n\n2. Apples\n\n3. Guava\n\n\n- Milk\n\n- Jaggery', { mode: 'raw' }).text,
    '1. Banana\n2. Apples\n3. Guava\n\n- Milk\n- Jaggery'
  );
});

test('smart list regression: backtracking corrections inside lists', () => {
  assert.equal(
    cleanText('1. Banana\n2. Apple\n3. Milk. Change the milk and replace it with strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Change the milk and replace it with strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Change milk to strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Replace milk with strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Actually, make it strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('1. Banana\n2. Apple\n3. Milk. Actually, make it strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Replace item number three with strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('1. Banana\n2. Apple\n3. Milk\nReplace item number three with strawberry').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Milk ki jagah strawberry kar do').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
  assert.equal(
    cleanText('Make a list: 1. Banana 2. Apple 3. Milk. Milk hata ke strawberry daal do').text,
    '1. Banana\n2. Apple\n3. Strawberry'
  );
});

test('list backtracking: Hinglish correction after a spoken list line', () => {
  assert.equal(
    cleanText('One laptop, two keyboard, three mouse.\nKeyboard ki jagah headphones kar do.').text,
    '1. Laptop\n2. Headphones\n3. Mouse'
  );
});

test('list backtracking: multiple independent corrections preserve technical symbols', () => {
  assert.equal(
    cleanText('One Python, two Java, three JavaScript.\nReplace Java with C++. Replace Python with Rust.').text,
    '1. Rust\n2. C++\n3. JavaScript'
  );
});
