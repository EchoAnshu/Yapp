'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const WHISPER_CLI = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
const WHISPER_SERVER = process.platform === 'win32' ? 'whisper-server.exe' : 'whisper-server';
const HELPER_EXE = 'yapp-helper.exe';
const MODEL_NAMES_EN = ['ggml-small.en.bin', 'ggml-base.en.bin'];
const MODEL_NAMES_MULTI = ['ggml-small.bin', 'ggml-base.bin', 'ggml-medium.bin', 'ggml-large-v3-turbo.bin', 'ggml-large-v3.bin'];

function firstFile(candidates) {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate) continue;
    try {
      if (fs.statSync(candidate).isFile()) return path.resolve(candidate);
    } catch {
      // keep looking
    }
  }
  return '';
}

function resolveEngine(options) {
  const o = options || {};
  const appRoot = o.appRoot;
  const env = o.env || process.env;
  const home = o.home || os.homedir();
  const offlineDir = o.offlineDir ? path.resolve(o.offlineDir) : '';
  const offlineWhisper = offlineDir ? [path.join(offlineDir, 'whisper', WHISPER_CLI)] : [];
  const offlineServer = offlineDir ? [path.join(offlineDir, 'whisper', WHISPER_SERVER)] : [];
  const cli = firstFile([
    env.YAPP_WHISPER_CLI,
    ...offlineWhisper,
    path.join(appRoot, 'bin', 'whisper', WHISPER_CLI),
    path.join(home, 'whisper', 'bin', WHISPER_CLI),
    path.join(appRoot, 'bin', WHISPER_CLI)
  ]);
  const server = firstFile([
    env.YAPP_WHISPER_SERVER,
    ...offlineServer,
    path.join(appRoot, 'bin', 'whisper', WHISPER_SERVER),
    path.join(home, 'whisper', 'bin', WHISPER_SERVER),
    path.join(appRoot, 'bin', WHISPER_SERVER)
  ]);
  const offlineModels = offlineDir ? [path.join(offlineDir, 'models')] : [];
  const modelCandidates = (names) => [
    ...names.map((name) => path.join(appRoot, 'bin', 'models', name)),
    ...offlineModels.flatMap((dir) => names.map((name) => path.join(dir, name))),
    ...names.map((name) => path.join(home, 'whisper', name)),
    ...names.map((name) => path.join(appRoot, 'bin', name))
  ];
  const envModel = typeof env.YAPP_WHISPER_MODEL === 'string' && !/\.en\.bin$/i.test(env.YAPP_WHISPER_MODEL) ? env.YAPP_WHISPER_MODEL : '';
  const en = firstFile([env.YAPP_WHISPER_MODEL, ...modelCandidates(MODEL_NAMES_EN)]);
  const multi = firstFile([envModel, ...modelCandidates(MODEL_NAMES_MULTI)]);
  return { cliPath: cli, serverPath: server, models: { en, multi } };
}

// English uses the English-only model when present (faster, better); every
// other language needs the multilingual model.
function pickModel(engine, language) {
  const models = (engine && engine.models) || {};
  const en = models.en || '';
  const multi = models.multi || '';
  if (language === 'en') return en || multi;
  if (language === 'auto') return multi || en;
  return multi;
}

function resolveHelper(options) {
  const o = options || {};
  const appRoot = o.appRoot;
  const env = o.env || process.env;
  const candidates = [env.YAPP_HELPER];
  if (o.resourcesPath) candidates.push(path.join(o.resourcesPath, 'bin', HELPER_EXE));
  candidates.push(path.join(appRoot, 'bin', HELPER_EXE));
  return firstFile(candidates);
}

module.exports = {
  resolveEngine,
  resolveHelper,
  pickModel,
  WHISPER_CLI,
  WHISPER_SERVER,
  HELPER_EXE,
  MODEL_NAMES_EN,
  MODEL_NAMES_MULTI
};
