const fs = require('fs');
const path = require('path');
const { nowIso, randomId, ensureDir, readJson, writeJsonAtomic, clamp } = require('./utils');
const { PLATFORMS, isPlatform } = require('./platforms');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const DEFAULT_SETTINGS = {
  llm: {
    baseUrl: '',
    model: '',
    apiKey: '',
  },
  image: {
    baseUrl: '',
    model: '',
    apiKey: '',
    size: '1024x1536',
  },
  video: {
    baseUrl: '',
    model: '',
    apiKey: '',
    size: '720x1280',
  },
  media: {
    voice: 'Tingting',
    rate: 185,
    bgm: true,
    brand: '小海豚',
  },
  publish: Object.fromEntries(
    Object.keys(PLATFORMS).map((id) => [id, { mode: 'manual', webhookUrl: '' }]),
  ),
};

function defaultDb() {
  return { version: 1, settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), projects: [] };
}

function initStore() {
  ensureDir(DATA_DIR);
  ensureDir(path.join(DATA_DIR, 'projects'));
  if (!fs.existsSync(DB_PATH)) writeJsonAtomic(DB_PATH, defaultDb());
  const db = readJson(DB_PATH, defaultDb());
  let changed = false;
  if (!db.settings) {
    db.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    changed = true;
  }
  db.settings.llm = { ...DEFAULT_SETTINGS.llm, ...(db.settings.llm || {}) };
  db.settings.image = { ...DEFAULT_SETTINGS.image, ...(db.settings.image || {}) };
  db.settings.video = { ...DEFAULT_SETTINGS.video, ...(db.settings.video || {}) };
  db.settings.media = { ...DEFAULT_SETTINGS.media, ...(db.settings.media || {}) };
  db.settings.publish = db.settings.publish || {};
  for (const id of Object.keys(PLATFORMS)) {
    db.settings.publish[id] = {
      ...DEFAULT_SETTINGS.publish[id],
      ...(db.settings.publish[id] || {}),
    };
  }
  if (!Array.isArray(db.projects)) {
    db.projects = [];
    changed = true;
  }
  if (changed) saveDb(db);
  return db;
}

function getDb() {
  return initStore();
}

function saveDb(db) {
  ensureDir(DATA_DIR);
  writeJsonAtomic(DB_PATH, db);
}

function projectDir(id) {
  return path.join(DATA_DIR, 'projects', id);
}

function newStatus() {
  return {
    script: 'idle',
    storyboard: 'idle',
    assets: 'idle',
    videos: 'idle',
    voice: 'idle',
    render: 'idle',
    publish: 'idle',
  };
}

function createProject(input = {}) {
  const db = getDb();
  const now = nowIso();
  const title = String(input.title || '').trim() || '未命名视频';
  const idea = String(input.idea || '').trim();
  const duration = clamp(Number(input.duration) || 45, 15, 180);
  const style = String(input.style || '反转短剧');
  const platforms = (Array.isArray(input.platforms) ? input.platforms : ['douyin', 'kuaishou', 'xiaohongshu'])
    .filter(isPlatform);
  const project = {
    id: randomId('p_'),
    title,
    idea,
    sourceText: String(input.sourceText || '').slice(0, 60000),
    sourceMeta: input.sourceMeta || null,
    createdAt: now,
    updatedAt: now,
    config: {
      style,
      duration,
      platforms: platforms.length ? platforms : ['douyin'],
      voice: String(input.voice || db.settings.media.voice || 'Tingting'),
      aspect: '9:16',
      tone: String(input.tone || '').trim(),
    },
    status: newStatus(),
    script: null,
    media: { assets: {}, final: null, voice: {} },
    publishJobs: [],
    logs: [],
  };
  addLog(project, 'project', `创建项目「${title}」`);
  ensureDir(projectDir(project.id));
  db.projects.unshift(project);
  saveDb(db);
  return project;
}

function listProjects() {
  return getDb().projects;
}

function getProject(id) {
  return getDb().projects.find((p) => p.id === id) || null;
}

function updateProject(id, mutator) {
  const db = getDb();
  const project = db.projects.find((p) => p.id === id);
  if (!project) {
    const err = new Error('项目不存在');
    err.status = 404;
    throw err;
  }
  const result = mutator(project, db);
  project.updatedAt = nowIso();
  saveDb(db);
  return result === undefined ? project : result;
}

function deleteProject(id) {
  const db = getDb();
  const index = db.projects.findIndex((p) => p.id === id);
  if (index === -1) {
    const err = new Error('项目不存在');
    err.status = 404;
    throw err;
  }
  db.projects.splice(index, 1);
  saveDb(db);
  const dir = projectDir(id);
  if (dir.startsWith(path.join(DATA_DIR, 'projects') + path.sep)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function addLog(project, stage, message) {
  project.logs = project.logs || [];
  project.logs.push({ at: nowIso(), stage, message: String(message).slice(0, 1000) });
  if (project.logs.length > 200) project.logs.splice(0, project.logs.length - 200);
}

function publicSettings(settings) {
  return {
    llm: {
      baseUrl: settings.llm.baseUrl || '',
      model: settings.llm.model || '',
      apiKeySet: Boolean(settings.llm.apiKey),
      apiKeyHint: settings.llm.apiKey ? `••••${settings.llm.apiKey.slice(-4)}` : '',
    },
    image: {
      baseUrl: settings.image.baseUrl || '',
      model: settings.image.model || '',
      size: settings.image.size || '1024x1536',
      apiKeySet: Boolean(settings.image.apiKey),
      apiKeyHint: settings.image.apiKey ? `••••${settings.image.apiKey.slice(-4)}` : '',
    },
    video: {
      baseUrl: settings.video.baseUrl || '',
      model: settings.video.model || '',
      size: settings.video.size || '720x1280',
      apiKeySet: Boolean(settings.video.apiKey),
      apiKeyHint: settings.video.apiKey ? `••••${settings.video.apiKey.slice(-4)}` : '',
    },
    media: { ...settings.media },
    publish: JSON.parse(JSON.stringify(settings.publish)),
  };
}

function getPublicSettings() {
  return publicSettings(getDb().settings);
}

function updateSettings(patch = {}) {
  const db = getDb();
  const cur = db.settings;
  if (patch.llm && typeof patch.llm === 'object') {
    if (patch.llm.baseUrl !== undefined) cur.llm.baseUrl = String(patch.llm.baseUrl).trim();
    if (patch.llm.model !== undefined) cur.llm.model = String(patch.llm.model).trim();
    if (patch.llm.clearApiKey) cur.llm.apiKey = '';
    else if (patch.llm.apiKey !== undefined && String(patch.llm.apiKey).trim()) {
      cur.llm.apiKey = String(patch.llm.apiKey).trim();
    }
  }
  for (const key of ['image', 'video']) {
    const next = patch[key];
    if (!next || typeof next !== 'object') continue;
    if (next.baseUrl !== undefined) cur[key].baseUrl = String(next.baseUrl).trim().replace(/\/+$/, '');
    if (next.model !== undefined) cur[key].model = String(next.model).trim();
    if (next.size !== undefined) cur[key].size = String(next.size).trim().slice(0, 24) || cur[key].size;
    if (next.clearApiKey) cur[key].apiKey = '';
    else if (next.apiKey !== undefined && String(next.apiKey).trim()) cur[key].apiKey = String(next.apiKey).trim();
  }
  if (patch.media && typeof patch.media === 'object') {
    if (patch.media.voice !== undefined) {
      const voice = String(patch.media.voice).trim();
      if (!voice || voice.startsWith('-')) throw Object.assign(new Error('配音音色不合法'), { status: 400 });
      cur.media.voice = voice;
    }
    if (patch.media.rate !== undefined) cur.media.rate = clamp(Number(patch.media.rate) || 185, 120, 260);
    if (patch.media.bgm !== undefined) cur.media.bgm = Boolean(patch.media.bgm);
    if (patch.media.brand !== undefined) cur.media.brand = String(patch.media.brand).trim().slice(0, 24) || '小海豚';
  }
  if (patch.publish && typeof patch.publish === 'object') {
    for (const id of Object.keys(PLATFORMS)) {
      const next = patch.publish[id];
      if (!next || typeof next !== 'object') continue;
      const mode = next.mode === 'webhook' ? 'webhook' : 'manual';
      const webhookUrl = String(next.webhookUrl || '').trim();
      if (webhookUrl && !/^https?:\/\//i.test(webhookUrl)) {
        throw Object.assign(new Error(`${PLATFORMS[id].name} 的 Webhook 地址需要以 http(s):// 开头`), { status: 400 });
      }
      cur.publish[id] = { mode, webhookUrl };
    }
  }
  saveDb(db);
  return publicSettings(cur);
}

module.exports = {
  DATA_DIR,
  DB_PATH,
  initStore,
  getDb,
  saveDb,
  projectDir,
  createProject,
  listProjects,
  getProject,
  updateProject,
  deleteProject,
  addLog,
  getPublicSettings,
  updateSettings,
  publicSettings,
};
