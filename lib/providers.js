const fs = require('fs');
const path = require('path');
const { ensureDir } = require('./utils');

function cleanBase(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function hasImageProvider(settings) {
  const c = settings && settings.image;
  return Boolean(c && cleanBase(c.baseUrl) && String(c.model || '').trim() && String(c.apiKey || '').trim());
}

function hasVideoProvider(settings) {
  const c = settings && settings.video;
  return Boolean(c && cleanBase(c.baseUrl) && String(c.model || '').trim() && String(c.apiKey || '').trim());
}

function parseError(text, status, fallback) {
  let msg = String(text || '').slice(0, 500);
  try {
    const j = JSON.parse(text);
    msg = (j.error && (j.error.message || j.error)) || j.message || msg;
  } catch (_) {
    // keep raw text
  }
  return new Error(`${fallback}（HTTP ${status}）：${String(msg).slice(0, 400)}`);
}

async function fetchTimed(url, options = {}, timeoutMs = 120000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch (_) {
    return '';
  }
}

async function downloadTo(url, outFile, authBase = '', apiKey = '') {
  let absolute = url;
  if (!/^https?:\/\//i.test(absolute)) {
    absolute = new URL(absolute, `${authBase}/`).toString();
  }
  const headers = {};
  if (apiKey && originOf(absolute) === originOf(authBase)) headers.authorization = `Bearer ${apiKey}`;
  const res = await fetchTimed(absolute, { headers }, 180000);
  if (!res.ok) throw parseError(await res.text(), res.status, '下载生成结果失败');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) throw new Error('生成结果文件为空或过小');
  ensureDir(path.dirname(outFile));
  fs.writeFileSync(outFile, buf);
  return buf.length;
}

function pickImageResult(data) {
  if (!data) return null;
  const first = Array.isArray(data.data) ? data.data[0] : Array.isArray(data.images) ? data.images[0] : null;
  const item = first || data;
  const b64 = item.b64_json || item.b64 || item.base64 || data.b64_json;
  const url = item.url || item.image_url || item.output_url || (item.image && item.image.url) || data.url;
  return { b64, url };
}

async function generateImage(settings, prompt, outFile) {
  const conf = (settings && settings.image) || {};
  const base = cleanBase(conf.baseUrl);
  const model = String(conf.model || '').trim();
  const apiKey = String(conf.apiKey || '').trim();
  if (!base || !model || !apiKey) throw new Error('未配置图片生成 API（设置 → 生图 API）');
  const url = /\/images\/generations$/.test(base) ? base : `${base}/images/generations`;
  const payload = {
    model,
    prompt: String(prompt || '').slice(0, 4000),
    n: 1,
    size: String(conf.size || '1024x1536'),
  };
  const res = await fetchTimed(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  }, 180000);
  const text = await res.text();
  if (!res.ok) throw parseError(text, res.status, '图片生成失败');
  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    throw new Error('图片生成返回的不是 JSON');
  }
  const { b64, url: resultUrl } = pickImageResult(data) || {};
  ensureDir(path.dirname(outFile));
  if (b64) {
    fs.writeFileSync(outFile, Buffer.from(String(b64).replace(/^data:image\/\w+;base64,/, ''), 'base64'));
  } else if (resultUrl) {
    await downloadTo(resultUrl, outFile, base, apiKey);
  } else {
    throw new Error('图片生成响应里没有 b64_json 或 url');
  }
  if (!fs.existsSync(outFile) || fs.statSync(outFile).size < 100) throw new Error('图片生成结果为空');
  return outFile;
}

function extractVideoResult(data) {
  if (!data || typeof data !== 'object') return {};
  const nested = data.data && !Array.isArray(data.data) ? data.data : {};
  const out = data.output && !Array.isArray(data.output) ? data.output : {};
  const outArr = Array.isArray(data.output) ? data.output[0] : null;
  const status = String(data.status || data.state || data.task_status || nested.status || out.status || '').toLowerCase();
  const id = data.id || data.task_id || data.request_id || data.video_id || nested.id || out.id || '';
  const url = data.video_url || data.url || data.output_url || data.result_url
    || nested.video_url || nested.url || out.video_url || out.url
    || (outArr && (outArr.url || outArr.video_url))
    || data.remote_url || '';
  const pollUrl = data.poll_url || data.status_url || nested.poll_url || '';
  return { status, id, url, pollUrl };
}

function isDone(status) {
  return ['completed', 'complete', 'succeeded', 'success', 'done', 'finished'].includes(status);
}

function isFailed(status) {
  return ['failed', 'failure', 'error', 'cancelled', 'canceled', 'expired', 'rejected'].includes(status);
}

async function createVideoJob(url, base, apiKey, conf, prompt, duration) {
  const seconds = String(Math.max(2, Math.round(Number(duration) || 8)));
  const jsonBody = {
    model: conf.model,
    prompt: String(prompt || '').slice(0, 8000),
    seconds,
    duration: Number(seconds),
    size: String(conf.size || '720x1280'),
    aspect_ratio: '9:16',
  };
  const first = await fetchTimed(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(jsonBody),
  }, 120000);
  const firstText = await first.text();
  if (first.ok) {
    try {
      return JSON.parse(firstText);
    } catch (_) {
      throw new Error('视频生成返回的不是 JSON');
    }
  }
  // 部分兼容接口只接受 multipart/form-data（如 OpenAI Sora 风格）。仅对参数/媒体类型错误切换一次。
  if (![400, 415, 422].includes(first.status)) {
    throw parseError(firstText, first.status, '视频生成任务提交失败');
  }
  const form = new FormData();
  form.append('model', conf.model);
  form.append('prompt', String(prompt || '').slice(0, 8000));
  form.append('seconds', seconds);
  form.append('size', String(conf.size || '720x1280'));
  const second = await fetchTimed(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}` },
    body: form,
  }, 120000);
  const secondText = await second.text();
  if (!second.ok) {
    throw parseError(secondText, second.status, `视频生成任务提交失败（JSON 方式：${String(firstText).slice(0, 180)}；表单方式）`);
  }
  try {
    return JSON.parse(secondText);
  } catch (_) {
    throw new Error('视频生成返回的不是 JSON');
  }
}

async function generateVideo(settings, prompt, outFile, opts = {}) {
  const conf = (settings && settings.video) || {};
  const base = cleanBase(conf.baseUrl);
  const model = String(conf.model || '').trim();
  const apiKey = String(conf.apiKey || '').trim();
  if (!base || !model || !apiKey) throw new Error('未配置视频生成 API（设置 → 视频 API）');
  if (!/^https?:\/\//i.test(base)) throw new Error('视频 API 地址需要以 http(s):// 开头');
  const createUrl = /\/videos$/.test(base) ? base : `${base}/videos`;
  const apiRoot = createUrl.replace(/\/videos$/, '');
  const created = await createVideoJob(createUrl, base, apiKey, { ...conf, model }, prompt, opts.duration || 8);
  let job = extractVideoResult(created);
  const startAt = Date.now();
  const timeoutMs = Number(process.env.VIDEO_TIMEOUT_MS) || 900000;
  const intervalMs = Number(process.env.VIDEO_POLL_MS) || 3500;
  let contentTried = false;

  while (true) {
    if (isFailed(job.status)) {
      throw new Error(`视频生成失败（状态 ${job.status}）${created && created.error ? `：${String(created.error.message || created.error).slice(0, 200)}` : ''}`);
    }
    if (job.url) {
      await downloadTo(job.url, outFile, base, apiKey);
      break;
    }
    if (isDone(job.status) && job.id && !contentTried) {
      contentTried = true;
      const contentUrl = `${apiRoot}/videos/${encodeURIComponent(job.id)}/content`;
      const res = await fetchTimed(contentUrl, { headers: { authorization: `Bearer ${apiKey}` } }, 180000);
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 100) {
          ensureDir(path.dirname(outFile));
          fs.writeFileSync(outFile, buf);
          break;
        }
      }
    }
    if (!job.id) {
      throw new Error('视频生成接口没有返回任务 id 或视频 url');
    }
    if (Date.now() - startAt > timeoutMs) {
      throw new Error(`视频生成超时（${Math.round(timeoutMs / 1000)} 秒），任务 ${job.id} 仍在处理中`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    const pollUrl = job.pollUrl || `${apiRoot}/videos/${encodeURIComponent(job.id)}`;
    const res = await fetchTimed(pollUrl, { headers: { authorization: `Bearer ${apiKey}` } }, 60000);
    const text = await res.text();
    if (!res.ok) throw parseError(text, res.status, '查询视频生成进度失败');
    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      throw new Error('视频进度接口返回的不是 JSON');
    }
    job = { ...job, ...extractVideoResult(data) };
    if (opts.onPoll) opts.onPoll(job.status || 'processing');
  }

  if (!fs.existsSync(outFile) || fs.statSync(outFile).size < 1000) throw new Error('视频生成结果为空');
  return { file: outFile, bytes: fs.statSync(outFile).size, provider: `api:${model}`, jobId: job.id || null };
}

module.exports = {
  hasImageProvider,
  hasVideoProvider,
  generateImage,
  generateVideo,
  extractVideoResult,
};
