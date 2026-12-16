#!/usr/bin/env node
/**
 * 端到端冒烟测试：隔离 DATA_DIR + 随机端口启动服务，
 * 跑通 创建项目 → 剧本 → 分镜卡 → 渲染成片 → 发布包。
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

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xyq-smoke-'));
  const serverLog = [];
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (c) => serverLog.push(c.toString()));
  child.stderr.on('data', (c) => serverLog.push(c.toString()));
  let exitCode = 0;
  try {
    await waitFor(`${base}/api/health`, 15000);

    const req = async (method, p, body) => {
      const res = await fetch(`${base}${p}`, {
        method,
        headers: body ? { 'content-type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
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

    const health = await req('GET', '/api/health');
    assert(health.ok, 'health.ok');
    console.log(`[smoke] health ok · version ${health.version} · tools ffmpeg=${health.tools.ffmpeg} ffprobe=${health.tools.ffprobe} pillow=${health.tools.pillowVersion} say=${health.tools.say}`);

    const meta = await req('GET', '/api/meta');
    assert(meta.styles.length >= 5, 'styles >= 5');
    assert(meta.platforms.some((p) => p.id === 'douyin'), 'douyin platform');
    assert(meta.platforms.some((p) => p.id === 'kuaishou'), 'kuaishou platform');
    assert(meta.platforms.some((p) => p.id === 'xiaohongshu'), 'xiaohongshu platform');
    console.log(`[smoke] meta · ${meta.styles.length} styles · ${meta.platforms.length} platforms · voices ${meta.voices.join(',')}`);

    const project = await req('POST', '/api/projects', {
      title: '冒烟测试：越忙越乱',
      idea: '测试从剧本到发布的全流程',
      style: '口播干货',
      duration: 30,
      platforms: ['douyin', 'kuaishou', 'xiaohongshu'],
    });
    assert(project.id, 'project id');
    console.log(`[smoke] project created · ${project.id}`);

    const scriptRes = await req('POST', `/api/projects/${project.id}/script`);
    const script = scriptRes.project.script;
    assert(script.scenes.length >= 3, 'script scenes >= 3');
    assert(script.source === 'local-template', 'local template without llm');
    assert(script.scenes.every((s) => s.narration && s.visual), 'scenes complete');
    console.log(`[smoke] script · source=${script.source} · ${script.scenes.length} scenes · ${script.totalDuration}s`);

    const boardRes = await req('POST', `/api/projects/${project.id}/storyboard`);
    const board = boardRes.project.script;
    const assets = boardRes.project.media.assets;
    assert(board.scenes.every((s) => s.imagePrompt && s.videoPrompt), 'prompt fields');
    assert(assets && assets.cover && assets.cards.length === script.scenes.length, 'cards generated');
    assert(fs.existsSync(assets.cover.file), 'cover file exists');
    const imgRes = await fetch(`${base}${assets.cover.url}`);
    assert(imgRes.ok && (imgRes.headers.get('content-type') || '').startsWith('image/png'), 'cover served as png');
    console.log(`[smoke] storyboard · ${assets.cards.length} cards + cover · cover ${fs.statSync(assets.cover.file).size} bytes`);

    await req('POST', `/api/projects/${project.id}/render`);
    console.log('[smoke] render started, polling...');
    let projectAfter = null;
    const startedAt = Date.now();
    let lastLabel = '';
    for (let i = 0; i < 240; i += 1) {
      await sleep(1500);
      projectAfter = await req('GET', `/api/projects/${project.id}`);
      if (projectAfter.progress && projectAfter.progress.label !== lastLabel) {
        lastLabel = projectAfter.progress.label;
        console.log(`[smoke]   ${lastLabel} (${projectAfter.progress.percent}%)`);
      }
      if (!projectAfter.busy && projectAfter.status.render !== 'running') break;
      if (Date.now() - startedAt > 360000) throw new Error('render timeout (360s)');
    }
    assert(projectAfter && projectAfter.status.render === 'done', `render status expected done, got ${projectAfter && projectAfter.status.render}`);
    const final = projectAfter.media.final;
    assert(final && fs.existsSync(final.file), 'final.mp4 exists');
    assert(final.duration > 5, 'final duration > 5');
    assert(final.width === 1080 && final.height === 1920, '1080x1920');
    const vidHead = await fetch(`${base}${final.url}`, { headers: { range: 'bytes=0-99' } });
    assert(vidHead.status === 206 && (vidHead.headers.get('content-type') || '').startsWith('video/mp4'), 'video range serving');
    console.log(`[smoke] render done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s · ${final.duration}s · ${final.width}x${final.height} · ${(final.size / 1048576).toFixed(2)}MB`);

    const pub = await req('POST', `/api/projects/${project.id}/publish`, { platforms: ['douyin', 'kuaishou', 'xiaohongshu'] });
    assert(pub.jobs.length === 3, '3 publish jobs');
    assert(pub.jobs.every((j) => j.status === 'prepared'), 'all prepared');
    for (const platform of ['douyin', 'kuaishou', 'xiaohongshu']) {
      const pkg = path.join(dataDir, 'projects', project.id, 'exports', platform);
      for (const f of ['video.mp4', 'cover.png', 'title.txt', 'caption.txt', 'tags.txt', 'publish-info.json', '发布说明.md']) {
        assert(fs.existsSync(path.join(pkg, f)), `${platform}/${f} exists`);
      }
      const cap = fs.readFileSync(path.join(pkg, 'caption.txt'), 'utf8');
      assert(cap.trim().length > 0, `${platform} caption non-empty`);
      assert(fs.readFileSync(path.join(pkg, 'tags.txt'), 'utf8').includes('#'), `${platform} tags`);
    }
    console.log(`[smoke] publish · ${pub.jobs.map((j) => `${j.platformName}:${j.status}`).join(' · ')}`);

    const jobs = await req('GET', '/api/publish/jobs');
    assert(jobs.jobs.length >= 3, 'publish jobs listed');
    const html = await fetch(`${base}/`);
    const htmlText = await html.text();
    assert(html.ok && htmlText.includes('小海豚'), 'index.html served');
    const css = await fetch(`${base}/styles.css`);
    assert(css.ok, 'styles served');
    console.log('[smoke] publish center listing & static UI ok');

    const settings = await req('PUT', '/api/settings', { media: { bgm: false, brand: '测试品牌' } });
    assert(settings.media.bgm === false && settings.media.brand === '测试品牌', 'settings update');

    console.log('SMOKE OK');
  } catch (err) {
    exitCode = 1;
    console.error('SMOKE FAILED:', err.stack || err.message);
    console.error('--- server log tail ---');
    console.error(serverLog.join('').split('\n').slice(-60).join('\n'));
    console.error(`temp data kept for inspection: ${dataDir}`);
  } finally {
    child.kill('SIGTERM');
    await sleep(300);
    if (!child.killed) child.kill('SIGKILL');
    if (exitCode === 0) {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  }
  process.exit(exitCode);
}

async function waitFor(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (_) {
      // retry
    }
    await sleep(200);
  }
  throw new Error(`server not ready: ${url}`);
}

main();
