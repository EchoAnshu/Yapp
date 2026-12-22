'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HelperClient } = require('../src/helper');

function withFakeProc(client) {
  const writes = [];
  client.proc = { stdin: { destroyed: false, write: (line) => { writes.push(line); return true; } } };
  return writes;
}

test('reads events split across chunks', () => {
  const client = new HelperClient('');
  const seen = [];
  for (const ev of ['ready', 'down', 'up', 'cancel', 'recstarted', 'recstopped', 'pasted', 'copied', 'level']) {
    client.on(ev, (value) => seen.push([ev, value]));
  }
  client.onData('REA');
  client.onData('DY 1\nDO');
  client.onData('WN\nLEVEL 420\nUP\nCANCEL\nRECSTARTED\nRECSTOPPED\nPASTED\nCOPIED\n');
  assert.equal(client.ready, true);
  assert.equal(client.hookOk, true);
  assert.deepEqual(seen, [
    ['ready', true],
    ['down', undefined],
    ['level', 420],
    ['up', undefined],
    ['cancel', undefined],
    ['recstarted', undefined],
    ['recstopped', undefined],
    ['pasted', undefined],
    ['copied', undefined]
  ]);
});

test('READY 0 reports the hook as unavailable', () => {
  const client = new HelperClient('');
  let hookOk = null;
  client.on('ready', (ok) => { hookOk = ok; });
  client.onData('READY 0\n');
  assert.equal(client.ready, true);
  assert.equal(hookOk, false);
  assert.equal(client.hookOk, false);
});

test('error kinds are separated', () => {
  const client = new HelperClient('');
  const got = [];
  client.on('recerror', (m) => got.push(['recerror', m]));
  client.on('pasteerr', (m) => got.push(['pasteerr', m]));
  client.on('copyerr', (m) => got.push(['copyerr', m]));
  client.on('error', (m) => got.push(['error', m]));
  client.on('log', (m) => got.push(['log', m]));
  client.onData('RECERROR no mic\nPASTEERR clipboard busy\nCOPYERR clipboard busy\nERROR hook 5\n');
  assert.deepEqual(got, [
    ['recerror', 'no mic'],
    ['pasteerr', 'clipboard busy'],
    ['log', 'PASTEERR clipboard busy'],
    ['copyerr', 'clipboard busy'],
    ['log', 'COPYERR clipboard busy'],
    ['error', 'hook 5'],
    ['log', 'ERROR hook 5']
  ]);
});

test('microphone list is decoded from base64', () => {
  const client = new HelperClient('');
  const lists = [];
  client.on('mics', (list) => lists.push(list));
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  client.onData('MICS_BEGIN\nMIC 0 ' + b64('Microphone Array (Intel® Smart)') + '\nMIC 1 ' + b64('USB Mic') + '\nMICS_END\n');
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0], [
    { index: 0, name: 'Microphone Array (Intel® Smart)' },
    { index: 1, name: 'USB Mic' }
  ]);
});

test('foreground app info is decoded from base64', () => {
  const client = new HelperClient('');
  const seen = [];
  client.on('foreground', (info) => seen.push(info));
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  client.onData('FOREGROUND ' + b64('whatsapp.exe\tWhatsApp\tWhatsApp — Ravi') + '\n');
  assert.deepEqual(client.foreground, { exe: 'whatsapp.exe', name: 'WhatsApp', title: 'WhatsApp — Ravi' });
  assert.deepEqual(seen, [client.foreground]);
  client.onData('FOREGROUND ' + b64('\t\t') + '\n');
  assert.deepEqual(seen.length, 1);
});

test('selection events are decoded and empty selections are reported', () => {
  const client = new HelperClient('');
  const seen = [];
  client.on('selection', (text) => seen.push(text));
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  client.onData('SELECTION ' + b64('hello\r\nworld') + '\nSELECTION_EMPTY\n');
  assert.deepEqual(seen, ['hello\r\nworld', '']);
  const writes = withFakeProc(client);
  assert.equal(client.copySelection(), true);
  assert.deepEqual(writes, ['GETSELECTION\n']);
});

test('oversized garbage buffer is dropped', () => {
  const client = new HelperClient('');
  const errors = [];
  client.on('error', (message) => errors.push(message));
  client.onData('x'.repeat(1024 * 1024 + 10));
  assert.equal(errors.length, 1);
  assert.equal(client.buffer, '');
});

test('commands are encoded on stdin', () => {
  const client = new HelperClient('');
  const writes = withFakeProc(client);
  assert.equal(client.setKeys([162, 164]), true);
  client.setKeys([]);
  client.listMics();
  client.warm(2);
  client.warm();
  client.recStart('C:\\Temp\\a b.wav', 3);
  client.recStart('C:\\Temp\\x.wav', -1);
  client.recStop();
  client.cancelArm(true);
  client.cancelArm(false);
  client.paste('héllo ✓');
  client.copy('clip');
  client.enter();
  client.tab();
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  assert.deepEqual(writes, [
    'SETKEY 162,164\n',
    'SETKEY \n',
    'MICS\n',
    'WARM 2\n',
    'WARM -1\n',
    'RECSTART ' + b64('C:\\Temp\\a b.wav') + ' 3\n',
    'RECSTART ' + b64('C:\\Temp\\x.wav') + ' -1\n',
    'RECSTOP\n',
    'CANCELARM 1\n',
    'CANCELARM 0\n',
    'PASTE ' + b64('héllo ✓') + '\n',
    'COPY ' + b64('clip') + '\n',
    'ENTER\n',
    'TAB\n'
  ]);
});

test('send without a process is a safe no-op', () => {
  const client = new HelperClient('');
  assert.equal(client.send('MICS'), false);
  assert.equal(client.recStop(), false);
  client.start();
  assert.equal(client.alive, false);
});

test('unknown lines are logged, not thrown', () => {
  const client = new HelperClient('');
  const logs = [];
  client.on('log', (line) => logs.push(line));
  client.onData('WARMED -1\nWHAT IS THIS\n');
  assert.deepEqual(logs, ['WARMED -1', 'WHAT IS THIS']);
});

test('restart kills the old helper and schedules a fresh start', async () => {
  const client = new HelperClient('');
  let killed = 0;
  client.proc = { kill: () => { killed += 1; }, stdin: { destroyed: false, write: () => true } };
  client.onData('READY 1\nFOREGROUND ' + Buffer.from('code.exe\tCode\tmain.js').toString('base64') + '\n');
  assert.ok(client.foreground);
  client.restart(5);
  assert.equal(killed, 1);
  assert.equal(client.proc, null);
  assert.equal(client.ready, false);
  assert.equal(client.hookOk, false);
  assert.equal(client.alive, false);
  assert.equal(client.foreground, null);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(client.restartTimer, null);
});
