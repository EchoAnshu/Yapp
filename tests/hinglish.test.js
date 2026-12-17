'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toLatin } = require('../src/hinglish');

test('transliterates common Hindi words into Hinglish', () => {
  assert.equal(toLatin('नमस्ते, आप कैसे हैं?'), 'namaste, aap kaise hain?');
  assert.equal(toLatin('मुझे आज घर जाना है।'), 'mujhe aaj ghar jana hai.');
  assert.equal(toLatin('मेरा नाम अन्शु है'), 'mera nam anshu hai');
  assert.equal(toLatin('क्या बात है'), 'kya bat hai');
  assert.equal(toLatin('कमल और कर्म'), 'kamal aur karm');
});

test('handles conjuncts, matras and final schwa deletion', () => {
  assert.equal(toLatin('क्या'), 'kya');
  assert.equal(toLatin('कर्म'), 'karm');
  assert.equal(toLatin('घर'), 'ghar');
  assert.equal(toLatin('कल'), 'kal');
  assert.equal(toLatin('हिंदी'), 'hindi');
  assert.equal(toLatin('संभव'), 'sambhav');
});

test('handles anusvara, chandrabindu and visarga', () => {
  assert.equal(toLatin('मैं ठीक हूँ'), 'main thik hun');
  assert.equal(toLatin('हैं'), 'hain');
  assert.equal(toLatin('दुःख'), 'dukh');
});

test('leaves Latin text untouched and keeps mixed text readable', () => {
  assert.equal(toLatin('Meeting kal 4 baje hai.'), 'Meeting kal 4 baje hai.');
  assert.equal(toLatin('Slack par message bhej do'), 'Slack par message bhej do');
  assert.equal(toLatin('कल meeting है'), 'kal meeting hai');
});

test('handles digits, danda and empty input', () => {
  assert.equal(toLatin('१२३'), '123');
  assert.equal(toLatin('ठीक है॥'), 'thik hai.');
  assert.equal(toLatin(''), '');
  assert.equal(toLatin(null), '');
  assert.equal(toLatin('   '), ' ');
});

test('collapses double spaces produced by dropped marks', () => {
  assert.equal(toLatin('क  अ'), 'k a');
});
