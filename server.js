const fs = require('fs');
const path = require('path');
// 先加载同目录 .env，再加载会在 require 时读取 process.env 的模块
(function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
})();
const http = require('http');
const { URL } = require('url');
const store = require('./lib/store');
const { STYLE_META, generateScript, buildStoryboard, normalizeScript } = require('./lib/scriptwriter');
const { extractDocument } = require('./lib/docparse');
const { platformList, isPlatform } = require('./lib/platforms');
const {
  mediaTools,
  generateCards,
  generateVisuals,
  generateShotVideos,
  ensureVisualsFresh,
  synthesizeVoice,
  renderProject,
  projectFileUrl,
} = require('./lib/media');
const { publishProject } = require('./lib/publishers');
const { clamp, readJson, writeJsonAtomic, ensureDir } = require('./lib/utils');

const PORT = Number(process.env.PORT) || 8899;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const VERSION = '1.0.0';

store.initStore();
// 上次进程退出时中断的任务不会在本进程继续执行：把残留的 running 状态复位，允许直接重跑
{
  const db = store.getDb();
  let recovered = false;
  for (const p of db.projects) {
    if (!p.status) continue;
    for (const key of ['script', 'storyboard', 'assets', 'videos', 'voice', 'render']) {
      if (p.status[key] === 'running') {
        p.status[key] = 'idle';
        recovered = true;
      }
    }
  }
  if (recovered) store.saveDb(db);
}

const busy = new Map();
const progress = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.aiff': 'audio/aiff',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function sendError(res, err) {
  const status = Number(err.status) || 500;
  if (status >= 500) console.error('[error]', err);
  sendJson(res, status, { error: String(err.message || err) });
}

function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(text.trim() ? JSON.parse(text) : {});
      } catch (_) {
        reject(Object.assign(new Error('请求 JSON 解析失败'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function augment(project) {
  if (!project) return project;
  const assets = project.media && project.media.assets;
  const coverFile = assets && assets.cover && assets.cover.file;
  const finalFile = project.media && project.media.final && project.media.final.file;
  return {
    ...project,
    busy: busy.get(project.id) || null,
    progress: progress.get(project.id) || null,
    coverUrl: coverFile && fs.existsSync(coverFile) ? `${projectFileUrl(project.id, 'cards/cover.png')}?t=${Date.now()}` : null,
    finalUrl: finalFile && fs.existsSync(finalFile) ? `${projectFileUrl(project.id, 'final.mp4')}?t=${Date.now()}` : null,
  };
}

function summarize(project) {
  const aug = augment(project);
  return {
    id: aug.id,
    title: aug.title,
    idea: aug.idea,
    config: aug.config,
    status: aug.status,
    scriptTitle: aug.script && aug.script.title,
    sceneCount: aug.script && aug.script.scenes ? aug.script.scenes.length : 0,
    totalDuration: aug.script && aug.script.totalDuration,
    coverUrl: aug.coverUrl,
    final: aug.media && aug.media.final ? {
      duration: aug.media.final.duration,
      size: aug.media.final.size,
      renderedAt: aug.media.final.renderedAt,
    } : null,
    busy: aug.busy,
    progress: aug.progress,
    createdAt: aug.createdAt,
    updatedAt: aug.updatedAt,
  };
}

function setBusy(projectId, stage) {
  const cur = busy.get(projectId);
  if (cur) throw Object.assign(new Error(`项目正在执行「${cur}」，请稍候`), { status: 409 });
  busy.set(projectId, stage);
}

function releaseBusy(projectId) {
  busy.delete(projectId);
}

function sanitizeProjectPatch(patch) {
  const out = {};
  if (patch.title !== undefined) out.title = String(patch.title).trim().slice(0, 80) || '未命名视频';
  if (patch.idea !== undefined) out.idea = String(patch.idea).trim().slice(0, 4000);
  const cfg = patch.config && typeof patch.config === 'object' ? patch.config : {};
  const nextCfg = {};
  if (cfg.style !== undefined) nextCfg.style = STYLE_META[cfg.style] ? cfg.style : '反转短剧';
  if (cfg.duration !== undefined) nextCfg.duration = clamp(Number(cfg.duration) || 45, 15, 180);
  if (cfg.platforms !== undefined) {
    const list = (Array.isArray(cfg.platforms) ? cfg.platforms : []).filter(isPlatform);
    if (list.length) nextCfg.platforms = list;
  }
  if (cfg.voice !== undefined) nextCfg.voice = String(cfg.voice).trim().slice(0, 40) || 'Tingting';
  if (cfg.tone !== undefined) nextCfg.tone = String(cfg.tone).trim().slice(0, 100);
  if (Object.keys(nextCfg).length) out.config = nextCfg;
  return out;
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = decodeURIComponent(rel);
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    return sendJson(res, 403, { error: '禁止访问' });
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return sendJson(res, 404, { error: '页面不存在' });
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': ext === '.html' ? 'no-cache' : 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

function serveProjectFile(req, res, projectId, relPath) {
  const base = store.projectDir(projectId);
  let decoded;
  try {
    decoded = relPath.split('/').map(decodeURIComponent).join(path.sep);
  } catch (_) {
    return sendJson(res, 400, { error: '路径不合法' });
  }
  const filePath = path.resolve(base, decoded);
  if (!filePath.startsWith(base + path.sep)) {
    return sendJson(res, 403, { error: '禁止访问' });
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return sendJson(res, 404, { error: '文件不存在' });
  }
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      let start = m[1] === '' ? null : Number(m[1]);
      let end = m[2] === '' ? null : Number(m[2]);
      if (start === null && end !== null) {
        start = Math.max(0, stat.size - end);
        end = stat.size - 1;
      } else {
        start = start === null ? 0 : start;
        end = end === null ? stat.size - 1 : Math.min(end, stat.size - 1);
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        res.writeHead(416, { 'content-range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, {
        'content-type': type,
        'content-length': end - start + 1,
        'content-range': `bytes ${start}-${end}/${stat.size}`,
        'accept-ranges': 'bytes',
        'cache-control': 'no-store',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }
  res.writeHead(200, {
    'content-type': type,
    'content-length': stat.size,
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
}

async function handleApi(req, res, url, pathname) {
  const method = req.method || 'GET';
  const segments = pathname.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch (_) {
      return s;
    }
  }); // ['api', ...]
  const [, resource, id, action, ...rest] = segments;

  if (resource === 'health' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      service: 'microdolphin',
      version: VERSION,
      now: new Date().toISOString(),
      tools: mediaTools(),
      running: Array.from(busy.entries()).map(([pid, stage]) => ({ projectId: pid, stage })),
    });
  }

  if (resource === 'meta' && method === 'GET') {
    const tools = mediaTools();
    return sendJson(res, 200, {
      version: VERSION,
      styles: Object.entries(STYLE_META).map(([id, meta]) => ({ id, ...meta })),
      platforms: platformList(),
      voices: tools.voices,
      tools,
    });
  }

  if (resource === 'settings') {
    if (method === 'GET') return sendJson(res, 200, store.getPublicSettings());
    if (method === 'PUT' || method === 'PATCH') {
      const body = await readBody(req);
      return sendJson(res, 200, store.updateSettings(body));
    }
    return sendJson(res, 405, { error: '方法不支持' });
  }

  if (resource === 'publish' && id === 'jobs' && method === 'GET') {
    const jobs = [];
    for (const project of store.listProjects()) {
      for (const job of project.publishJobs || []) {
        jobs.push({ ...job, projectId: project.id, projectTitle: (project.script && project.script.title) || project.title });
      }
    }
    jobs.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    return sendJson(res, 200, { jobs: jobs.slice(0, 200) });
  }

  if (resource === 'projects') {
    if (!id) {
      if (method === 'GET') {
        return sendJson(res, 200, { projects: store.listProjects().map(summarize) });
      }
      if (method === 'POST') {
        const body = await readBody(req);
        const platforms = Array.isArray(body.platforms) ? body.platforms : body.config && body.config.platforms;
        const project = store.createProject({
          title: body.title,
          idea: body.idea,
          style: body.style || (body.config && body.config.style),
          duration: body.duration || (body.config && body.config.duration),
          platforms,
          voice: body.voice || (body.config && body.config.voice),
          tone: body.tone || (body.config && body.config.tone),
        });
        return sendJson(res, 201, augment(project));
      }
      return sendJson(res, 405, { error: '方法不支持' });
    }

    const project = store.getProject(id);
    if (!project) return sendJson(res, 404, { error: '项目不存在' });

    if (!action) {
      if (method === 'GET') return sendJson(res, 200, augment(project));
      if (method === 'PATCH') {
        if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
        const body = await readBody(req);
        const patch = sanitizeProjectPatch(body);
        const updated = store.updateProject(id, (p) => {
          if (patch.title !== undefined) p.title = patch.title;
          if (patch.idea !== undefined) p.idea = patch.idea;
          if (patch.config) {
            const styleChanged = patch.config.style && patch.config.style !== p.config.style;
            Object.assign(p.config, patch.config);
            if (styleChanged) {
              p.status.assets = 'idle';
              if (p.media) p.media.assets = null;
            }
          }
          store.addLog(p, 'project', '更新项目设置');
        });
        return sendJson(res, 200, augment(updated));
      }
      if (method === 'DELETE') {
        if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，不能删除' });
        store.deleteProject(id);
        progress.delete(id);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 405, { error: '方法不支持' });
    }

    if (action === 'files' && method === 'GET') {
      const relPath = rest.join('/');
      if (!relPath) return sendJson(res, 400, { error: '缺少文件路径' });
      return serveProjectFile(req, res, id, relPath);
    }

    if (action === 'source' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
      const body = await readBody(req, 45 * 1024 * 1024);
      let text = '';
      let meta = null;
      if (body.base64 || body.dataBase64) {
        const raw = String(body.base64 || body.dataBase64).replace(/^data:[^;]+;base64,/, '');
        const buffer = Buffer.from(raw, 'base64');
        if (!buffer.length) return sendJson(res, 400, { error: '上传的文件为空' });
        const parsed = extractDocument(body.name || body.fileName || '原稿.txt', buffer);
        text = parsed.text;
        meta = {
          format: parsed.format,
          originalName: parsed.originalName,
          chars: parsed.chars,
          uploadedAt: new Date().toISOString(),
        };
      } else {
        text = String(body.text || '').replace(/\r\n?/g, '\n').trim();
        if (text.replace(/\s+/g, '').length < 8) return sendJson(res, 400, { error: '剧本文档至少需要 8 个字' });
        if (text.length > 60000) return sendJson(res, 413, { error: '剧本文档超过 6 万字符上限' });
        meta = {
          format: 'online',
          originalName: '在线编辑器',
          chars: text.length,
          updatedAt: new Date().toISOString(),
        };
      }
      const updated = store.updateProject(id, (p) => {
        const changed = text !== String(p.sourceText || '').trim();
        p.sourceText = text;
        p.sourceMeta = meta;
        if (changed) {
          p.script = null;
          p.status.script = 'idle';
          p.status.storyboard = 'idle';
          p.status.assets = 'idle';
          p.status.videos = 'idle';
          p.status.voice = 'idle';
          p.status.render = 'idle';
          p.status.publish = 'idle';
          if (p.media) {
            p.media.assets = null;
            p.media.final = null;
            p.media.voice = {};
            p.media.videosAt = null;
          }
          store.addLog(p, 'source', `导入新原稿：${meta.originalName} · ${meta.chars} 字（等待解析为剧本）`);
        } else {
          store.addLog(p, 'source', `原稿未变化：${meta.originalName} · ${meta.chars} 字`);
        }
      });
      return sendJson(res, 200, {
        project: augment(updated),
        sourceText: text,
        sourceMeta: meta,
        chars: text.length,
      });
    }

    if (action === 'script') {
      if (method === 'PUT') {
        if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
        const body = await readBody(req);
        const rawScript = body.script || body;
        let next;
        try {
          next = normalizeScript(rawScript, project, project.script);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
        const updated = store.updateProject(id, (p) => {
          p.script = next;
          p.status.script = 'done';
          p.status.storyboard = 'idle';
          p.status.assets = 'idle';
          p.status.videos = 'idle';
          p.status.voice = 'idle';
          p.status.render = 'idle';
          if (p.media) {
            p.media.assets = null;
            p.media.final = null;
            p.media.voice = {};
            p.media.videosAt = null;
          }
          store.addLog(p, 'script', '手动保存剧本');
        });
        return sendJson(res, 200, augment(updated));
      }
      if (method === 'POST') {
        if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
        setBusy(id, 'script');
        store.updateProject(id, (p) => {
          p.status.script = 'running';
          store.addLog(p, 'script', '开始生成剧本');
        });
        try {
          const settings = store.getDb().settings;
          const fresh = store.getProject(id);
          const generated = await generateScript(fresh, settings);
          const updated = store.updateProject(id, (p) => {
            p.script = generated;
            p.status.script = 'done';
            p.status.storyboard = 'idle';
            p.status.assets = 'idle';
            p.status.videos = 'idle';
            p.status.voice = 'idle';
            p.status.render = 'idle';
            if (p.media) {
              p.media.assets = null;
              p.media.final = null;
              p.media.voice = {};
              p.media.videosAt = null;
            }
            const sourceLabels = {
              llm: 'AI 原创',
              'llm-analysis': 'AI 解析剧本',
              'local-document': '本地解析文档',
              'local-template': '本地模板',
              manual: '手动编辑',
            };
            store.addLog(p, 'script', `剧本生成完成（${sourceLabels[generated.source] || generated.source} · ${generated.scenes.length} 镜 · ${generated.totalDuration} 秒 · ${generated.assetBible.characters.length} 人物 / ${generated.assetBible.props.length} 道具 / ${generated.assetBible.environments.length} 场景）`);
          });
          return sendJson(res, 200, { project: augment(updated) });
        } catch (err) {
          try {
            store.updateProject(id, (p) => {
              p.status.script = 'error';
              store.addLog(p, 'script', `剧本生成失败：${err.message}`);
            });
          } catch (_) {
            // ignore
          }
          return sendError(res, Object.assign(err, { status: err.status || 502 }));
        } finally {
          releaseBusy(id);
        }
      }
      return sendJson(res, 405, { error: '方法不支持' });
    }

    if (action === 'storyboard' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
      setBusy(id, 'storyboard');
      try {
        store.updateProject(id, (p) => {
          p.status.storyboard = 'running';
          p.status.assets = 'running';
          store.addLog(p, 'storyboard', '开始生成分镜');
        });
        const fresh = store.getProject(id);
        const board = buildStoryboard(fresh);
        store.updateProject(id, (p) => {
          p.script = board;
          p.status.storyboard = 'done';
          p.status.assets = 'running';
          p.status.voice = 'idle';
          p.status.render = 'idle';
          if (p.media) p.media.final = null;
          store.addLog(p, 'storyboard', `分镜完成：${board.scenes.length} 镜 · 预计 ${board.totalDuration} 秒`);
        });
        const withBoard = store.getProject(id);
        await generateCards(withBoard, store.getDb().settings);
        const updated = store.getProject(id);
        return sendJson(res, 200, { project: augment(updated) });
      } catch (err) {
        try {
          store.updateProject(id, (p) => {
            p.status.storyboard = p.script ? 'done' : 'error';
            p.status.assets = 'error';
            store.addLog(p, 'storyboard', `分镜生成失败：${err.message}`);
          });
        } catch (_) {
          // ignore
        }
        return sendError(res);
      } finally {
        releaseBusy(id);
      }
    }

    if (action === 'visuals' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
      if (!project.script || !project.script.scenes || !project.script.scenes.length) {
        return sendJson(res, 400, { error: '请先生成剧本' });
      }
      let board;
      try {
        board = buildStoryboard(store.getProject(id));
      } catch (err) {
        return sendJson(res, err.status || 400, { error: err.message });
      }
      setBusy(id, 'visuals');
      progress.set(id, { stage: 'visuals', percent: 1, label: '准备视觉资产', at: Date.now() });
      store.updateProject(id, (p) => {
        p.script = board;
        p.status.storyboard = 'running';
        p.status.assets = 'running';
        p.status.videos = 'idle';
        p.status.render = 'idle';
        if (p.media) p.media.final = null;
        store.addLog(p, 'assets', '开始生成人物/道具/场景资产与镜头首帧');
      });
      sendJson(res, 202, { started: true, projectId: id });
      const settings = JSON.parse(JSON.stringify(store.getDb().settings));
      generateVisuals(id, settings, (prog) => progress.set(id, { ...prog, at: Date.now() }))
        .then(() => {
          progress.set(id, { stage: 'done', percent: 100, label: '视觉资产就绪', at: Date.now() });
        })
        .catch((err) => {
          try {
            store.updateProject(id, (p) => {
              p.status.assets = 'error';
              p.status.storyboard = p.script ? 'done' : 'error';
              store.addLog(p, 'assets', `视觉资产生成失败：${String(err.message).split('\n')[0]}`);
            });
          } catch (_) {
            // ignore
          }
          progress.set(id, { stage: 'error', percent: 0, label: String(err.message).split('\n')[0], at: Date.now() });
        })
        .finally(() => releaseBusy(id));
      return;
    }

    if (action === 'videos' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
      if (!project.script || !project.script.scenes || !project.script.scenes.length) {
        return sendJson(res, 400, { error: '请先生成剧本' });
      }
      const body = await readBody(req);
      let board;
      try {
        board = buildStoryboard(store.getProject(id));
      } catch (err) {
        return sendJson(res, err.status || 400, { error: err.message });
      }
      setBusy(id, 'videos');
      progress.set(id, { stage: 'videos', percent: 1, label: '准备分镜视频', at: Date.now() });
      store.updateProject(id, (p) => {
        p.script = board;
        p.status.storyboard = 'done';
        p.status.videos = 'running';
        p.status.render = 'idle';
        if (p.media) p.media.final = null;
        store.addLog(p, 'videos', '开始生成逐镜分镜视频');
      });
      sendJson(res, 202, { started: true, projectId: id });
      const settings = JSON.parse(JSON.stringify(store.getDb().settings));
      generateShotVideos(id, settings, (prog) => progress.set(id, { ...prog, at: Date.now() }), { force: Boolean(body.force) })
        .then(() => {
          progress.set(id, { stage: 'done', percent: 100, label: '分镜视频完成', at: Date.now() });
        })
        .catch((err) => {
          try {
            store.updateProject(id, (p) => {
              p.status.videos = 'error';
              (p.script.scenes || []).forEach((s) => {
                if (s.videoStatus === 'running') s.videoStatus = 'error';
              });
              store.addLog(p, 'videos', `分镜视频生成失败：${String(err.message).split('\n')[0]}`);
            });
          } catch (_) {
            // ignore
          }
          progress.set(id, { stage: 'error', percent: 0, label: String(err.message).split('\n')[0], at: Date.now() });
        })
        .finally(() => releaseBusy(id));
      return;
    }

    if (action === 'audio' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
      setBusy(id, 'voice');
      try {
        const fresh = store.getProject(id);
        if (!fresh.script || !fresh.script.scenes || !fresh.script.scenes.length) {
          return sendJson(res, 400, { error: '请先生成剧本' });
        }
        store.updateProject(id, (p) => {
          p.status.voice = 'running';
          store.addLog(p, 'voice', '开始合成配音');
        });
        await synthesizeVoice(fresh, store.getDb().settings);
        const updated = store.getProject(id);
        return sendJson(res, 200, { project: augment(updated) });
      } catch (err) {
        try {
          store.updateProject(id, (p) => {
            p.status.voice = 'error';
            store.addLog(p, 'voice', `配音失败：${err.message}`);
          });
        } catch (_) {
          // ignore
        }
        return sendError(res);
      } finally {
        releaseBusy(id);
      }
    }

    if (action === 'render' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: `项目正在执行「${busy.get(id)}」，请稍候` });
      if (!project.script || !project.script.scenes || !project.script.scenes.length) {
        return sendJson(res, 400, { error: '请先生成剧本' });
      }
      let board;
      try {
        board = buildStoryboard(store.getProject(id));
      } catch (err) {
        return sendJson(res, err.status || 400, { error: err.message });
      }
      setBusy(id, 'render');
      progress.set(id, { stage: 'queued', percent: 1, label: '排队中' });
      store.updateProject(id, (p) => {
        p.script = board;
        p.status.storyboard = 'done';
        p.status.render = 'running';
        store.addLog(p, 'render', '提交渲染任务');
      });
      sendJson(res, 202, { started: true, projectId: id });
      const settings = JSON.parse(JSON.stringify(store.getDb().settings));
      renderProject(id, settings, (prog) => {
        progress.set(id, { ...prog, at: Date.now() });
      })
        .catch((err) => {
          try {
            store.updateProject(id, (p) => {
              p.status.render = 'error';
              store.addLog(p, 'render', `渲染失败：${String(err.message).split('\n')[0]}`);
            });
          } catch (_) {
            // ignore
          }
          progress.set(id, { stage: 'error', percent: 0, label: String(err.message).split('\n')[0], at: Date.now() });
        })
        .finally(() => {
          releaseBusy(id);
        });
      return;
    }

    if (action === 'auto' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: `项目正在执行「${busy.get(id)}」，请稍候` });
      const body = await readBody(req);
      setBusy(id, 'auto');
      progress.set(id, { stage: 'script', percent: 1, label: '准备一键成片', at: Date.now() });
      sendJson(res, 202, { started: true, projectId: id });
      (async () => {
        const settings = JSON.parse(JSON.stringify(store.getDb().settings));
        const onProgress = (prog) => progress.set(id, { ...prog, at: Date.now() });
        let proj = store.getProject(id);
        const hasScript = proj.script && Array.isArray(proj.script.scenes) && proj.script.scenes.length > 0;
        if (!hasScript || body.regenerateScript === true) {
          onProgress({ stage: 'script', percent: 2, label: '生成/解析剧本与分镜' });
          store.updateProject(id, (p) => {
            p.status.script = 'running';
            store.addLog(p, 'script', body.regenerateScript ? '一键成片：重新生成剧本' : '一键成片：缺少剧本，先生成剧本');
          });
          const generated = await generateScript(proj, settings);
          store.updateProject(id, (p) => {
            p.script = generated;
            p.status.script = 'done';
            p.status.storyboard = 'idle';
            p.status.assets = 'idle';
            p.status.videos = 'idle';
            p.status.voice = 'idle';
            p.status.render = 'idle';
            p.status.publish = 'idle';
            if (p.media) {
              p.media.assets = null;
              p.media.final = null;
              p.media.voice = {};
              p.media.videosAt = null;
            }
            store.addLog(p, 'script', `剧本完成（${generated.scenes.length} 镜 · ${generated.totalDuration} 秒）`);
          });
        }

        proj = store.getProject(id);
        if (!proj.script || !proj.script.scenes || !proj.script.scenes.length) {
          throw new Error('一键成片缺少可用剧本');
        }
        const board = buildStoryboard(proj);
        store.updateProject(id, (p) => {
          p.script = board;
          p.status.storyboard = 'done';
        });

        onProgress({ stage: 'visuals', percent: 10, label: '生成人物/道具/场景资产与首帧' });
        await generateVisuals(id, settings, (prog) => {
          const pct = Math.round(10 + (Number(prog.percent) || 0) * 0.2);
          onProgress({ stage: 'visuals', percent: clamp(pct, 10, 30), label: prog.label || '生成视觉资产' });
        });

        onProgress({ stage: 'videos', percent: 31, label: '生成逐镜分镜视频' });
        await generateShotVideos(
          id,
          settings,
          (prog) => {
            const pct = Math.round(30 + (Number(prog.percent) || 0) * 0.5);
            onProgress({ stage: 'videos', percent: clamp(pct, 30, 80), label: prog.label || '生成分镜视频' });
          },
          { force: Boolean(body.force) }
        );

        onProgress({ stage: 'render', percent: 81, label: '合并分镜与配音' });
        await renderProject(id, settings, (prog) => {
          const pct = Math.round(80 + (Number(prog.percent) || 0) * 0.19);
          onProgress({ stage: 'render', percent: clamp(pct, 80, 99), label: prog.label || '合并成片' });
        });

        let publishError = null;
        if (body.publish) {
          onProgress({ stage: 'publish', percent: 99, label: '自动发布到平台' });
          try {
            const current = store.getProject(id);
            const platforms = Array.isArray(body.platforms) && body.platforms.length
              ? body.platforms
              : current.config.platforms;
            await publishProject(current, platforms, settings);
          } catch (err) {
            publishError = err;
            store.updateProject(id, (p) => {
              p.status.publish = 'error';
              store.addLog(p, 'publish', `自动发布失败：${String(err.message).split('\n')[0]}`);
            });
          }
        }
        onProgress({
          stage: 'done',
          percent: 100,
          label: publishError ? `成片完成，发布失败：${String(publishError.message).split('\n')[0]}` : '一键成片完成',
        });
      })().catch((err) => {
        try {
          store.updateProject(id, (p) => {
            if (p.status.script === 'running') p.status.script = 'error';
            if (p.status.storyboard === 'running') p.status.storyboard = 'error';
            if (p.status.assets === 'running') p.status.assets = 'error';
            if (p.status.videos === 'running') p.status.videos = 'error';
            if (p.status.voice === 'running') p.status.voice = 'error';
            if (p.status.render === 'running') p.status.render = 'error';
            store.addLog(p, 'render', `一键成片失败：${String(err.message).split('\n')[0]}`);
          });
        } catch (_) {
          // ignore
        }
        onProgress({ stage: 'error', percent: 0, label: String(err.message).split('\n')[0] });
      }).finally(() => releaseBusy(id));
      return;
    }

    if (action === 'publish' && method === 'POST') {
      if (busy.get(id)) return sendJson(res, 409, { error: '项目正在执行任务，请稍候' });
      const body = await readBody(req);
      const platforms = Array.isArray(body.platforms) ? body.platforms : project.config.platforms;
      setBusy(id, 'publish');
      try {
        const fresh = store.getProject(id);
        const results = await publishProject(fresh, platforms, store.getDb().settings);
        const updated = store.getProject(id);
        return sendJson(res, 200, { jobs: results, project: augment(updated) });
      } catch (err) {
        return sendError(res);
      } finally {
        releaseBusy(id);
      }
    }

    return sendJson(res, 404, { error: '接口不存在' });
  }

  return sendJson(res, 404, { error: '接口不存在' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url, pathname);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: '方法不支持' });
    }
    serveStatic(req, res, pathname);
  } catch (err) {
    if (!res.headersSent) sendError(res, err);
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`小海豚已启动：http://${HOST}:${PORT}`);
  console.log(`数据目录：${store.DATA_DIR}`);
  const tools = mediaTools();
  console.log(`媒体工具：ffmpeg=${tools.ffmpeg} ffprobe=${tools.ffprobe} python=${tools.python || '未找到'} pillow=${tools.pillowVersion || '无'} say=${tools.say}`);
});

module.exports = server;
