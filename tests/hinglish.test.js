'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toLatin } = require('../src/hinglish');

test('transliterates common Hindi words into Hinglish', () => {
  assert.equal(toLatin('नमस्ते, आप कैसे हैं?'), 'namaste, aap kaise hain?');
  assert.equal(toLatin('मुझे आज घर जाना है।'), 'mujhe aaj ghar jana hai.');
  assert.equal(toLatin('मेरा नाम अन्शु है'), 'mera naam anshu hai');
  assert.equal(toLatin('क्या बात है'), 'kya baat hai');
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
  assert.equal(toLatin('मैं ठीक हूँ'), 'main theek hoon');
  assert.equal(toLatin('हैं'), 'hain');
  assert.equal(toLatin('दुःख'), 'dukh');
});

test('drops the middle schwa the way Hinglish is typed', () => {
  assert.equal(toLatin('इसको'), 'isko');
  assert.equal(toLatin('उसको'), 'usko');
  assert.equal(toLatin('करना'), 'karna');
  assert.equal(toLatin('कमरा'), 'kamra');
  assert.equal(toLatin('सकते'), 'sakte');
  assert.equal(toLatin('ज़िंदगी'), 'zindagi');
});

test('uses everyday Hinglish spellings', () => {
  assert.equal(toLatin('नहीं'), 'nahi');
  assert.equal(toLatin('में'), 'mein');
  assert.equal(toLatin('क्यों'), 'kyun');
  assert.equal(toLatin('हाँ'), 'haan');
  assert.equal(toLatin('यह'), 'ye');
  assert.equal(toLatin('वो'), 'wo');
  assert.equal(toLatin('वाला'), 'wala');
  assert.equal(toLatin('हम'), 'hum');
  assert.equal(toLatin('हमें'), 'humein');
  assert.equal(toLatin('मैंने'), 'maine');
  assert.equal(toLatin('कुछ'), 'kuch');
  assert.equal(toLatin('तुम्हें'), 'tumhe');
  assert.equal(toLatin('उन्होंने'), 'unhone');
  assert.equal(toLatin('करें'), 'karein');
  assert.equal(toLatin('किताबें'), 'kitabein');
});

test('keeps common loanwords in English spelling', () => {
  assert.equal(toLatin('मीटिंग'), 'meeting');
  assert.equal(toLatin('कैंसिल'), 'cancel');
  assert.equal(toLatin('कन्फर्म'), 'confirm');
  assert.equal(toLatin('टिकट'), 'ticket');
  assert.equal(toLatin('ट्रेन'), 'train');
  assert.equal(toLatin('फोन'), 'phone');
  assert.equal(toLatin('लैपटॉप'), 'laptop');
  assert.equal(toLatin('कॉलेज'), 'college');
  assert.equal(toLatin('स्कूल'), 'school');
  assert.equal(toLatin('इंग्लिश'), 'English');
});

test('joins i and a vowels into y forms', () => {
  assert.equal(toLatin('किए'), 'kiye');
  assert.equal(toLatin('दिए'), 'diye');
  assert.equal(toLatin('गए'), 'gaye');
  assert.equal(toLatin('नए'), 'naye');
  assert.equal(toLatin('आएंगे'), 'aayenge');
  assert.equal(toLatin('जाएंगे'), 'jayenge');
});

test('leaves Latin text untouched and keeps mixed text readable', () => {
  assert.equal(toLatin('Meeting kal 4 baje hai.'), 'Meeting kal 4 baje hai.');
  assert.equal(toLatin('Slack par message bhej do'), 'Slack par message bhej do');
  assert.equal(toLatin('कल meeting है'), 'kal meeting hai');
});

test('handles digits, danda and empty input', () => {
  assert.equal(toLatin('१२३'), '123');
  assert.equal(toLatin('ठीक है॥'), 'theek hai.');
  assert.equal(toLatin(''), '');
  assert.equal(toLatin(null), '');
  assert.equal(toLatin('   '), ' ');
});

test('collapses double spaces produced by dropped marks', () => {
  assert.equal(toLatin('क  अ'), 'k a');
});
