const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ensureDir, nowIso, randomId, writeJsonAtomic, truncate } = require('./utils');
const { projectDir, updateProject, addLog } = require('./store');
const { PLATFORMS, isPlatform } = require('./platforms');

const STYLE_TAGS = {
  反转短剧: ['反转短剧', '剧情短片', '原创短剧'],
  口播干货: ['口播干货', '效率提升', '个人成长'],
  带货种草: ['好物分享', '种草', '使用体验'],
  品牌故事: ['品牌故事', '品牌短片', '创作者'],
  知识科普: ['知识科普', '涨知识', '原理拆解'],
};

function tagsFor(project, platformId) {
  const styleTags = STYLE_TAGS[project.config.style] || STYLE_TAGS['反转短剧'];
  const topic = String(project.title || '')
    .replace(/[#＃，。！？、\s]/g, '')
    .slice(0, 10);
  const pool = [...styleTags];
  if (topic && topic.length >= 2) pool.unshift(topic);
  pool.push('AI创作', '小海豚');
  const max = platformId === 'xiaohongshu' ? 8 : platformId === 'kuaishou' ? 5 : 4;
  return Array.from(new Set(pool)).slice(0, max).map((t) => `#${t}`);
}

function buildCopy(project, platformId) {
  const script = project.script || {};
  const platform = PLATFORMS[platformId] || PLATFORMS.douyin;
  const title = truncate(script.title || project.title || '未命名视频', platformId === 'xiaohongshu' ? 28 : 30).replace(/…$/, '');
  const tags = tagsFor(project, platformId);
  const hook = String(script.logline || project.idea || '').trim();
  const cta = String(script.cta || (script.scenes && script.scenes.length ? script.scenes[script.scenes.length - 1].narration : '')).trim();
  let body;
  if (platformId === 'xiaohongshu') {
    body = [hook, '', cta, '', tags.join(' ')].filter((x, i) => x || i === 1).join('\n');
  } else {
    body = [hook, cta, tags.join(' ')].filter(Boolean).join('\n');
  }
  return { platform: platformId, platformName: platform.name, title, caption: body, tags };
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function prepareManualPackage(project, platformId, copy) {
  const platform = PLATFORMS[platformId];
  const final = project.media && project.media.final;
  if (!final || !final.file || !fs.existsSync(final.file)) {
    throw Object.assign(new Error('请先渲染成片'), { status: 400 });
  }
  const dir = path.join(projectDir(project.id), 'exports', platformId);
  ensureDir(dir);
  const videoCopy = path.join(dir, 'video.mp4');
  fs.copyFileSync(final.file, videoCopy);
  let coverCopy = null;
  const cover = project.media.assets && project.media.assets.cover && project.media.assets.cover.file;
  if (cover && fs.existsSync(cover)) {
    coverCopy = path.join(dir, 'cover.png');
    fs.copyFileSync(cover, coverCopy);
  }
  fs.writeFileSync(path.join(dir, 'title.txt'), `${copy.title}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, 'caption.txt'), `${copy.caption}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, 'tags.txt'), `${copy.tags.join(' ')}\n`, 'utf8');
  const info = {
    projectId: project.id,
    projectTitle: project.script.title || project.title,
    platform: platformId,
    platformName: platform.name,
    title: copy.title,
    caption: copy.caption,
    tags: copy.tags,
    creatorUrl: platform.creatorUrl,
    hint: platform.hint,
    video: { file: 'video.mp4', duration: final.duration, size: final.size, sha256: sha256(videoCopy) },
    cover: coverCopy ? { file: 'cover.png' } : null,
    createdAt: nowIso(),
  };
  writeJsonAtomic(path.join(dir, 'publish-info.json'), info);
  const guide = [
    `# ${platform.name} 发布包`,
    '',
    `1. 打开创作者中心：${platform.creatorUrl}`,
    `2. 上传 video.mp4（${final.duration} 秒，${final.width}x${final.height}）`,
    coverCopy ? '3. 封面选择 cover.png' : '3. 封面从视频首帧选取',
    `4. 标题：${copy.title}`,
    '5. 正文：',
    '',
    copy.caption,
    '',
    `平台提示：${platform.hint}`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, '发布说明.md'), guide, 'utf8');
  return {
    dir,
    files: {
      video: videoCopy,
      cover: coverCopy,
      guide: path.join(dir, '发布说明.md'),
      info: path.join(dir, 'publish-info.json'),
    },
  };
}

async function publishViaWebhook(project, platformId, settings, copy) {
  const conf = settings.publish && settings.publish[platformId];
  const url = conf && conf.webhookUrl;
  if (!url) throw new Error('未配置 Webhook 地址');
  const final = project.media.final;
  const cover = project.media.assets && project.media.assets.cover && project.media.assets.cover.file;
  const videoBuf = fs.readFileSync(final.file);
  const form = new FormData();
  form.append('platform', platformId);
  form.append('projectId', project.id);
  form.append('title', copy.title);
  form.append('caption', copy.caption);
  form.append('tags', JSON.stringify(copy.tags));
  form.append('duration', String(final.duration));
  form.append('video', new Blob([videoBuf], { type: 'video/mp4' }), 'video.mp4');
  if (cover && fs.existsSync(cover)) {
    form.append('cover', new Blob([fs.readFileSync(cover)], { type: 'image/png' }), 'cover.png');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300000);
  let response;
  try {
    response = await fetch(url, { method: 'POST', body: form, signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    throw new Error(err.name === 'AbortError' ? 'Webhook 请求超时（300 秒）' : `Webhook 请求失败：${err.message}`);
  }
  clearTimeout(timer);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Webhook 返回 ${response.status}：${text.slice(0, 300)}`);
  }
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    parsed = null;
  }
  return { status: response.status, body: parsed || { raw: text.slice(0, 1000) } };
}

async function publishProject(project, platformIds, settings) {
  const ids = (Array.isArray(platformIds) ? platformIds : []).filter(isPlatform);
  if (!ids.length) throw Object.assign(new Error('请至少选择一个发布平台'), { status: 400 });
  const final = project.media && project.media.final;
  if (!final || !final.file || !fs.existsSync(final.file)) {
    throw Object.assign(new Error('请先渲染成片'), { status: 400 });
  }
  const results = [];
  for (const platformId of ids) {
    const copy = buildCopy(project, platformId);
    const conf = (settings.publish && settings.publish[platformId]) || { mode: 'manual', webhookUrl: '' };
    const mode = conf.mode === 'webhook' && conf.webhookUrl ? 'webhook' : 'manual';
    const job = {
      id: randomId('pub_'),
      platform: platformId,
      platformName: PLATFORMS[platformId].name,
      mode,
      status: 'running',
      message: '',
      title: copy.title,
      caption: copy.caption,
      tags: copy.tags,
      packageDir: null,
      response: null,
      at: nowIso(),
    };
    let pkg = null;
    try {
      pkg = prepareManualPackage(project, platformId, copy);
      job.packageDir = pkg.dir;
      if (mode === 'webhook') {
        try {
          const resp = await publishViaWebhook(project, platformId, settings, copy);
          job.status = 'published';
          job.response = resp;
          job.message = `已通过 Webhook 提交发布（HTTP ${resp.status}）`;
        } catch (err) {
          job.status = 'failed';
          job.message = `Webhook 发布失败：${err.message}；已生成手动发布包，可在发布中心查看`;
        }
      } else {
        job.status = 'prepared';
        job.message = `已生成${PLATFORMS[platformId].name}发布包，请在发布中心一键打开创作者中心手动上传`;
      }
    } catch (err) {
      job.status = 'failed';
      job.message = `发布准备失败：${err.message}`;
    }
    results.push(job);
    updateProject(project.id, (p) => {
      p.publishJobs = p.publishJobs || [];
      p.publishJobs.push(job);
      if (p.publishJobs.length > 100) p.publishJobs.splice(0, p.publishJobs.length - 100);
      p.status.publish = job.status === 'failed' ? 'error' : 'done';
      addLog(p, 'publish', `${job.platformName}：${job.message}`);
    });
  }
  return results;
}

module.exports = { buildCopy, tagsFor, prepareManualPackage, publishProject };
