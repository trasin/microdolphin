#!/usr/bin/env node
/**
 * 六阶段工作流冒烟测试：上传文档 → 本地解析（资产库 + 分镜提示词）
 * → 一键生成资产/逐镜视频/合并成片 → 发布包。
 * 使用隔离 DATA_DIR 与随机端口，不依赖外部 LLM / 图片 / 视频 API。
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (_) {
      // server still starting
    }
    await sleep(200);
  }
  throw new Error(`服务启动超时：${url}`);
}

const SAMPLE = `《退回的速写本》
人物：林夏，26岁插画师，敏感但要强；陈默，她的同事。
道具：一本旧速写本、一把钥匙。
场景：深夜的出租屋、清晨的街道。

第一场 夜 内 出租屋
林夏盯着电脑屏幕，第三次修改稿被退回。
林夏：这一次，我不想再改了。
陈默推门进来，把一本旧速写本放在桌上。
陈默：你三年前画的，公司一直留着。

第二场 日 外 街道
清晨的街道很安静。
林夏翻开速写本，里面夹着一把钥匙。
林夏：原来，我一直在为别人的标准改稿。
她抬头看向远处的光。`;

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'huoyi-workflow-'));
  const serverLog = [];
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (c) => serverLog.push(c.toString()));
  child.stderr.on('data', (c) => serverLog.push(c.toString()));

  let passed = false;
  try {
    await waitFor(`${base}/api/health`);

    const req = async (method, p, body) => {
      let res;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          res = await fetch(`${base}${p}`, {
            method,
            headers: body ? { 'content-type': 'application/json' } : {},
            body: body ? JSON.stringify(body) : undefined,
          });
          break;
        } catch (err) {
          if (method !== 'GET' || attempt === 4) throw new Error(`${method} ${p} fetch failed: ${err.message} ${err.cause ? err.cause.message : ''}`);
          await sleep(400);
        }
      }
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (_) {
        data = { raw: text };
      }
      if (!res.ok) throw new Error(`${method} ${p} → ${res.status}: ${data.error || text.slice(0, 300)}`);
      return data;
    };

    const project = await req('POST', '/api/projects', {
      title: '退还的稿子',
      idea: '验收六阶段工作流',
      style: '反转短剧',
      duration: 30,
      platforms: ['douyin', 'kuaishou', 'xiaohongshu'],
    });
    const id = project.id;
    console.log(`[workflow] project ${id}`);

    // 1. 上传剧本文档（base64，模拟前端 FileReader）
    const uploaded = await req('POST', `/api/projects/${id}/source`, {
      name: '退回的速写本.txt',
      base64: Buffer.from(SAMPLE, 'utf8').toString('base64'),
    });
    assert(uploaded.project.sourceText.includes('第一场 夜 内 出租屋'), 'source text stored');
    assert(uploaded.sourceMeta.format === 'txt', 'upload format');
    console.log(`[workflow] upload ok · ${uploaded.sourceMeta.originalName} · ${uploaded.chars} chars`);

    // 2. 无 LLM 配置时走本地解析：资产库 + 分镜提示词
    const scriptRes = await req('POST', `/api/projects/${id}/script`);
    const script = scriptRes.project.script;
    assert(script && script.source === 'local-document', `expected local-document, got ${script && script.source}`);
    assert.strictEqual(script.title, '退回的速写本');
    const names = script.assetBible.characters.map((c) => c.name);
    assert(names.includes('林夏') && names.includes('陈默'), `characters: ${names.join(',')}`);
    const props = script.assetBible.props.map((x) => x.name);
    assert(props.includes('旧速写本') && props.includes('钥匙'), `props: ${props.join(',')}`);
    assert(!props.some((x) => /[。！？，]/.test(x)), 'prop names have no trailing punctuation');
    assert(!props.includes('笔'), 'generic 笔 is not added when an explicit prop list exists');
    const envs = script.assetBible.environments.map((x) => x.name);
    assert(envs.includes('出租屋') && envs.includes('街道'), `envs: ${envs.join(',')}`);
    assert(script.assetBible.plotBeats.length >= 2, 'plot beats');
    assert(script.scenes.length >= 4, 'scenes >= 4');
    assert(!script.scenes[0].narration.includes('《退回的速写本》'), 'title line removed from narration');
    assert(script.scenes[0].characterIds.length > 0, 'scene 1 has characters bound');
    assert(script.scenes[0].environmentName === '出租屋', `scene 1 env: ${script.scenes[0].environmentName}`);
    assert(script.scenes.some((s) => s.duration > 0), 'durations aligned');
    for (const [i, scene] of script.scenes.entries()) {
      assert(scene.imagePrompt && scene.videoPrompt, `scene ${i + 1} prompts`);
      assert(scene.imagePrompt.includes('9:16') && scene.videoPrompt.includes('9:16'), `scene ${i + 1} vertical prompt`);
      assert(scene.videoPrompt.includes('同一人物'), `scene ${i + 1} consistency hint`);
    }
    console.log(`[workflow] script · ${script.scenes.length} shots · ${script.totalDuration}s · ${names.join('/')} · ${props.join('/')} · ${envs.join('/')}`);

    // 3. 一键成片：资产/首帧 → 逐镜视频 → 合并 → 发布
    const startRes = await req('POST', `/api/projects/${id}/auto`, {
      regenerateScript: false,
      publish: true,
      platforms: ['douyin', 'kuaishou', 'xiaohongshu'],
    });
    assert(startRes.started, 'auto started');
    let state = null;
    let lastKey = '';
    const startedAt = Date.now();
    for (let i = 0; i < 360; i += 1) {
      await sleep(1000);
      state = await req('GET', `/api/projects/${id}`);
      const prog = state.progress || {};
      const key = `${prog.stage}:${prog.percent}:${prog.label}`;
      if (key !== lastKey) {
        lastKey = key;
        console.log(`[workflow]   ${prog.stage || '-'} ${prog.percent || 0}% · ${prog.label || ''}`);
      }
      if (prog.stage === 'error') throw new Error(`auto failed: ${prog.label}`);
      if (prog.stage === 'done') {
        // progress 先写入 done，finally 里的 releaseBusy 可能晚一个事件循环，等 busy 清空。
        for (let j = 0; j < 30 && state.busy; j += 1) {
          await sleep(300);
          state = await req('GET', `/api/projects/${id}`);
        }
        break;
      }
      if (Date.now() - startedAt > 420000) throw new Error('auto timeout (420s)');
    }
    assert(state && !state.busy && state.progress && state.progress.stage === 'done',
      `auto completed (busy=${state && state.busy}, stage=${state && state.progress && state.progress.stage}, label=${state && state.progress && state.progress.label})`);
    assert.strictEqual(state.status.script, 'done');
    assert.strictEqual(state.status.storyboard, 'done');
    assert.strictEqual(state.status.assets, 'done');
    assert.strictEqual(state.status.videos, 'done');
    assert.strictEqual(state.status.render, 'done');
    assert.strictEqual(state.status.publish, 'done');

    const cards = (state.media.assets && state.media.assets.cards) || [];
    assert.strictEqual(cards.length, state.script.scenes.length, 'cards per scene');
    const shotVideos = state.script.scenes.map((s) => s.video);
    assert(shotVideos.every((v) => v && v.file && fs.existsSync(v.file)), 'each shot has a video file');
    assert(shotVideos.every((v) => v.file !== state.media.final.file), 'shots are separate clips');
    const final = state.media.final;
    assert(final && fs.existsSync(final.file), 'final.mp4 exists');
    assert(final.width === 1080 && final.height === 1920, 'final 1080x1920');
    assert(final.duration > 5, 'final duration');
    console.log(`[workflow] auto done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s · ${shotVideos.length} shot clips · final ${final.duration}s ${(final.size / 1048576).toFixed(2)}MB`);

    for (const platform of ['douyin', 'kuaishou', 'xiaohongshu']) {
      const dir = path.join(dataDir, 'projects', id, 'exports', platform);
      for (const f of ['video.mp4', 'cover.png', 'title.txt', 'caption.txt', 'tags.txt', 'publish-info.json', '发布说明.md']) {
        assert(fs.existsSync(path.join(dir, f)), `${platform}/${f} exists`);
      }
    }
    const jobsRes = await req('GET', '/api/publish/jobs');
    const jobs = (jobsRes.jobs || []).filter((j) => j.projectId === id);
    assert(jobs.length >= 3, `publish jobs: ${jobs.length}`);
    console.log(`[workflow] publish packages ok · ${jobs.map((j) => `${j.platformName || j.platform}:${j.status}`).join(' / ')}`);

    const html = await (await fetch(`${base}/`)).text();
    assert(html.includes('小海豚') && html.includes('/app.js'), 'index shell served');
    const js = await (await fetch(`${base}/app.js`)).text();
    assert(js.includes('原稿工作区') && js.includes('分镜视频'), 'UI has six workflow sections');
    assert(js.includes('source-file') && js.includes('auto-film'), 'upload + auto controls present');
    console.log('[workflow] PASS');
    passed = true;
  } finally {
    if (!passed) console.error('[workflow] --- server log ---\n' + serverLog.join('').slice(-4000));
    child.kill('SIGTERM');
    await sleep(300);
    if (!child.killed) child.kill('SIGKILL');
    if (process.env.KEEP_DATA) console.log(`[workflow] data kept at ${dataDir}`);
    else fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[workflow] FAIL:', err.message);
  process.exit(1);
});
