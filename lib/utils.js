const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function nowIso() {
  return new Date().toISOString();
}

function randomId(prefix = '') {
  return `${prefix}${crypto.randomBytes(4).toString('hex')}`;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

function writeJsonAtomic(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function estimateDuration(text, cps = 4.2, min = 2.5) {
  const s = String(text || '');
  const cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
  const latinWords = (s.match(/[A-Za-z0-9]+/g) || []).length;
  const pauses = (s.match(/[，。！？；：,.!?;:]/g) || []).length;
  const units = cjk + latinWords * 1.3 + pauses * 0.35;
  return Math.max(min, round1(units / cps + 0.55));
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = options.timeout
      ? setTimeout(() => {
          timedOut = true;
          child.kill('SIGKILL');
        }, options.timeout)
      : null;
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (options.onStdout) options.onStdout(chunk.toString());
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (options.onStderr) options.onStderr(chunk.toString());
    });
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      const tail = stderr.trim().split('\n').slice(-8).join('\n');
      const reason = timedOut ? `超时（${options.timeout}ms）` : `退出码 ${code}${signal ? ` / ${signal}` : ''}`;
      const err = new Error(`${path.basename(command)} 执行失败：${reason}${tail ? `\n${tail}` : ''}`);
      err.stdout = stdout;
      err.stderr = stderr;
      err.code = code;
      reject(err);
    });
  });
}

function spawnSyncOk(command, args) {
  const result = spawnSync(command, args, { stdio: 'ignore' });
  return result.status === 0;
}

async function ffprobeJson(file) {
  const { stdout } = await run(
    process.env.FFPROBE_BIN || 'ffprobe',
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { timeout: 30000 },
  );
  return JSON.parse(stdout);
}

async function ffprobeDuration(file) {
  const info = await ffprobeJson(file);
  return Number(info.format && info.format.duration) || 0;
}

function stripFence(text) {
  const raw = String(text || '').trim();
  const m = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : raw;
}

function truncate(text, max = 40) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

module.exports = {
  nowIso,
  randomId,
  ensureDir,
  readJson,
  writeJsonAtomic,
  clamp,
  round1,
  estimateDuration,
  run,
  spawnSyncOk,
  ffprobeJson,
  ffprobeDuration,
  stripFence,
  truncate,
};
