const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  ensureDir,
  readJson,
  writeJsonAtomic,
  run,
  spawnSyncOk,
  clamp,
  round1,
  estimateDuration,
  ffprobeJson,
  ffprobeDuration,
} = require('./utils');
const { projectDir, updateProject, addLog } = require('./store');
const { STYLE_META } = require('./scriptwriter');
const { hasImageProvider, hasVideoProvider, generateImage, generateVideo } = require('./providers');

const ROOT = path.join(__dirname, '..');
const FFMPEG = process.env.FFMPEG_BIN || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_BIN || 'ffprobe';
const FPS = 25;

function pythonCandidates() {
  const list = [];
  if (process.env.PYTHON_BIN) list.push(process.env.PYTHON_BIN);
  list.push('/usr/local/bin/python3');
  list.push('/opt/homebrew/bin/python3');
  list.push('python3');
  return [...new Set(list)];
}

let cachedPython = null;

function findPythonWithPillow() {
  if (cachedPython) return cachedPython;
  for (const bin of pythonCandidates()) {
    const r = spawnSync(bin, ['-c', 'import PIL; print(PIL.__version__)'], { encoding: 'utf8' });
    if (r.status === 0) {
      cachedPython = { bin, version: (r.stdout || '').trim() };
      return cachedPython;
    }
  }
  return null;
}

function mediaTools() {
  const ffmpegOk = spawnSyncOk(FFMPEG, ['-version']);
  const ffprobeOk = spawnSyncOk(FFPROBE, ['-version']);
  const py = findPythonWithPillow();
  const sayOk = process.platform === 'darwin' && spawnSyncOk('say', ['-v', '?']);
  let voices = [];
  if (sayOk) {
    const r = spawnSync('say', ['-v', '?'], { encoding: 'utf8' });
    voices = Array.from(new Set(
      String(r.stdout || '')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /zh_CN|zh_CN|zh-CN|zh_CN/.test(line))
        .map((line) => line.split(/\s+/)[0]),
    ));
    if (!voices.length) {
      voices = ['Tingting', 'Meijia'];
    }
  }
  if (!voices.length) voices = ['Tingting'];
  return {
    ffmpeg: ffmpegOk,
    ffprobe: ffprobeOk,
    ffmpegBin: FFMPEG,
    python: py ? py.bin : null,
    pillowVersion: py ? py.version : null,
    say: sayOk,
    voices,
    ok: ffmpegOk && ffprobeOk && Boolean(py),
  };
}

function projectFileUrl(projectId, rel) {
  return `/api/projects/${encodeURIComponent(projectId)}/files/${rel.split(path.sep).map(encodeURIComponent).join('/')}`;
}

function styleAccent(style) {
  return (STYLE_META[style] && STYLE_META[style].accent) || '#fb7185';
}

async function generateCards(project, settings) {
  if (!project.script || !Array.isArray(project.script.scenes) || !project.script.scenes.length) {
    throw Object.assign(new Error('请先生成剧本'), { status: 400 });
  }
  const py = findPythonWithPillow();
  if (!py) throw Object.assign(new Error('未找到带 Pillow 的 Python，无法生成分镜卡'), { status: 500 });
  const dir = path.join(projectDir(project.id), 'cards');
  ensureDir(dir);
  const manifest = {
    outDir: dir,
    brand: (settings && settings.media && settings.media.brand) || '小海豚',
    title: project.script.title || project.title,
    logline: project.script.logline || '',
    style: project.config.style,
    accent: styleAccent(project.config.style),
    totalDuration: round1(project.script.scenes.reduce((n, s) => n + (Number(s.duration) || estimateDuration(s.narration)), 0)),
    scenes: project.script.scenes.map((s) => ({
      title: s.title,
      narration: s.narration,
      visual: s.visual,
      shot: s.shot,
      duration: s.duration,
    })),
    cover: true,
  };
  writeJsonAtomic(path.join(dir, 'manifest.json'), manifest);
  const scriptPath = path.join(__dirname, 'render_cards.py');
  const { stdout } = await run(py.bin, [scriptPath, path.join(dir, 'manifest.json')], { timeout: 120000 });
  let result;
  try {
    result = JSON.parse(stdout.trim().split('\n').pop());
  } catch (_) {
    result = { ok: true };
  }
  if (!result.ok) throw new Error('分镜卡渲染失败');
  const assets = {
    cover: { file: path.join(dir, 'cover.png'), url: projectFileUrl(project.id, 'cards/cover.png') },
    cards: manifest.scenes.map((_, i) => ({
      file: path.join(dir, `scene-${String(i + 1).padStart(2, '0')}.png`),
      url: projectFileUrl(project.id, `cards/scene-${String(i + 1).padStart(2, '0')}.png`),
    })),
    generatedAt: new Date().toISOString(),
  };
  updateProject(project.id, (p) => {
    p.media = p.media || {};
    p.media.assets = assets;
    p.status.assets = 'done';
    addLog(p, 'cards', `生成封面 + ${assets.cards.length} 张分镜卡`);
  });
  return assets;
}

function ensureAssetsFresh(project) {
  const assets = project.media && project.media.assets;
  if (!assets || !assets.cover || !fs.existsSync(assets.cover.file)) return false;
  if (!Array.isArray(assets.cards) || assets.cards.length !== project.script.scenes.length) return false;
  return assets.cards.every((c) => fs.existsSync(c.file));
}

function visualsDirs(projectId) {
  const base = path.join(projectDir(projectId), 'visuals');
  return {
    base,
    assets: path.join(base, 'assets'),
    keyframes: path.join(base, 'keyframes'),
    videos: path.join(projectDir(projectId), 'videos'),
  };
}

function safeSceneKey(scene, index) {
  const raw = String(scene.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return raw || `scene-${String(index + 1).padStart(2, '0')}`;
}

function keyframeFresh(scene, imageOn) {
  const k = scene && scene.keyframe;
  if (!k || !k.file || !fs.existsSync(k.file)) return false;
  if (k.prompt !== (scene.imagePrompt || '')) return false;
  if (imageOn && k.source !== 'ai') return false;
  return true;
}

function ensureVisualsFresh(project) {
  if (!ensureAssetsFresh(project)) return false;
  return project.script.scenes.every((scene) => keyframeFresh(scene, false));
}

async function generateVisuals(projectId, settings, onProgress = () => {}) {
  let project = require('./store').getProject(projectId);
  if (!project || !project.script || !project.script.scenes || !project.script.scenes.length) {
    throw Object.assign(new Error('请先生成剧本'), { status: 400 });
  }
  if (!ensureAssetsFresh(project)) {
    onProgress({ stage: 'cards', percent: 4, label: '生成封面与分镜卡' });
    await generateCards(project, settings);
    project = require('./store').getProject(projectId);
  }
  const dirs = visualsDirs(projectId);
  ensureDir(dirs.assets);
  ensureDir(dirs.keyframes);
  const imageOn = hasImageProvider(settings);
  const bible = (project.script && project.script.assetBible) || {};
  const tasks = [];
  for (const [kind, key] of [['character', 'characters'], ['prop', 'props'], ['environment', 'environments']]) {
    for (const item of bible[key] || []) {
      const fresh = item.image && item.image.source === 'ai' && item.image.prompt === item.prompt
        && item.image.file && fs.existsSync(item.image.file);
      if (!imageOn || fresh) continue;
      tasks.push({ type: 'asset', kind, key, id: item.id, name: item.name, prompt: item.prompt });
    }
  }
  const scenes = project.script.scenes;
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    if (!imageOn) continue;
    const fresh = keyframeFresh(scene, imageOn);
    if (fresh) continue;
    tasks.push({
      type: 'keyframe',
      index: i,
      id: scene.id,
      prompt: scene.imagePrompt,
      name: scene.title,
      out: path.join(dirs.keyframes, `${safeSceneKey(scene, i)}.png`),
    });
  }
  let done = 0;
  for (const task of tasks) {
    done += 1;
    const percent = 8 + Math.round((done / Math.max(1, tasks.length)) * 82);
    if (task.type === 'asset') {
      onProgress({ stage: 'assets', percent, label: `生成${task.kind === 'character' ? '人物' : task.kind === 'prop' ? '道具' : '场景'}参考图：${task.name}` });
      const out = path.join(dirs.assets, `${String(task.id).replace(/[^a-zA-Z0-9_-]/g, '')}.png`);
      await generateImage(settings, task.prompt, out);
      updateProject(projectId, (p) => {
        const list = (p.script.assetBible && p.script.assetBible[task.key]) || [];
        const hit = list.find((x) => x.id === task.id);
        if (hit) {
          hit.image = {
            file: out,
            url: projectFileUrl(projectId, `visuals/assets/${path.basename(out)}`),
            prompt: task.prompt,
            source: 'ai',
            generatedAt: new Date().toISOString(),
          };
        }
      });
    } else {
      onProgress({ stage: 'keyframes', percent, label: `生成首帧：${task.name || `镜头 ${task.index + 1}`}` });
      await generateImage(settings, task.prompt, task.out);
      updateProject(projectId, (p) => {
        const scene = p.script.scenes[task.index];
        if (!scene) return;
        scene.keyframe = {
          file: task.out,
          url: projectFileUrl(projectId, `visuals/keyframes/${path.basename(task.out)}`),
          prompt: task.prompt,
          source: 'ai',
          generatedAt: new Date().toISOString(),
        };
      });
    }
  }
  // 未配置生图 API 时，以分镜卡作为每镜首帧；已生成的 AI 首帧在提示词未变时保留。
  project = require('./store').getProject(projectId);
  const cards = (project.media && project.media.assets && project.media.assets.cards) || [];
  let changed = false;
  updateProject(projectId, (p) => {
    p.script.scenes.forEach((scene, i) => {
      if (keyframeFresh(scene, imageOn)) return;
      const card = cards[i];
      if (!card || !fs.existsSync(card.file)) return;
      scene.keyframe = {
        file: card.file,
        url: card.url || projectFileUrl(projectId, `cards/scene-${String(i + 1).padStart(2, '0')}.png`),
        prompt: scene.imagePrompt || '',
        source: 'card',
        generatedAt: new Date().toISOString(),
      };
      changed = true;
    });
    p.media = p.media || {};
    p.media.assets = p.media.assets || {};
    p.media.assets.visualsAt = new Date().toISOString();
    p.media.assets.assetImageCount = p.script.scenes.length ? (p.script.assetBible ? ['characters', 'props', 'environments'].reduce((n, k) => n + (((p.script.assetBible[k] || []).filter((x) => x.image && fs.existsSync(x.image.file)).length)), 0) : 0) : 0;
    p.status.assets = 'done';
    p.status.storyboard = 'done';
    addLog(p, 'assets', `视觉资产就绪：${p.media.assets.assetImageCount} 张资产参考图 · ${p.script.scenes.length} 张镜头首帧（${hasImageProvider(settings) ? '生图 API' : '分镜卡回退'}）`);
  });
  return getVisualsSummary(projectId);
}

function getVisualsSummary(projectId) {
  const p = require('./store').getProject(projectId);
  const assets = p && p.media && p.media.assets;
  return {
    cover: assets && assets.cover ? assets.cover.url : null,
    cards: (assets && assets.cards) || [],
    assetImageCount: (assets && assets.assetImageCount) || 0,
    keyframes: ((p && p.script && p.script.scenes) || []).map((s) => s.keyframe || null),
  };
}

function voiceInfoFor(project, scene, index) {
  const map = (project.media && project.media.voice) || {};
  const entry = map[scene.id] || Object.values(map)[index] || null;
  let file = entry && entry.file && fs.existsSync(entry.file) ? entry.file : '';
  if (!file && scene.voiceFile && fs.existsSync(scene.voiceFile)) file = scene.voiceFile;
  return { entry, file, duration: Number(entry && entry.duration) || Number(scene.voiceDuration) || 0 };
}

function clipDuration(scene, voiceDur) {
  return round1(clamp(Math.max(Number(scene.duration) || estimateDuration(scene.narration), Number(voiceDur || 0) + 0.35), 2.5, 120));
}

function videoIsCurrent(scene, voiceDur, targetDuration, force) {
  if (force) return false;
  const v = scene.video;
  if (!v || !v.file || !fs.existsSync(v.file)) return false;
  if (v.prompt !== (scene.videoPrompt || '')) return false;
  if (v.withAudio && Math.abs((Number(v.duration) || 0) - targetDuration) > 0.15) return false;
  return true;
}

async function generateShotVideos(projectId, settings, onProgress = () => {}, opts = {}) {
  const force = Boolean(opts.force);
  let project = require('./store').getProject(projectId);
  if (!project || !project.script || !project.script.scenes || !project.script.scenes.length) {
    throw Object.assign(new Error('请先生成剧本'), { status: 400 });
  }
  onProgress({ stage: 'voice', percent: 3, label: '合成配音' });
  await synthesizeVoice(project, settings);
  project = require('./store').getProject(projectId);
  if (!ensureVisualsFresh(project)) {
    await generateVisuals(projectId, settings, (p) => onProgress({ ...p, percent: 5 + Math.round((p.percent || 0) * 0.12) }));
    project = require('./store').getProject(projectId);
  }
  const dirs = visualsDirs(projectId);
  ensureDir(dirs.videos);
  ensureDir(path.join(projectDir(projectId), 'work'));
  const useApi = hasVideoProvider(settings);
  const count = project.script.scenes.length;
  updateProject(projectId, (p) => {
    p.status.videos = 'running';
    addLog(p, 'videos', `开始生成 ${count} 个分镜视频（${useApi ? `视频 API：${settings.video.model}` : '本地动效'}${force ? ' · 强制重生成' : ''}）`);
  });
  const summary = [];
  for (let i = 0; i < count; i += 1) {
    project = require('./store').getProject(projectId);
    const scene = project.script.scenes[i];
    const voice = voiceInfoFor(project, scene, i);
    if (!voice.file) throw new Error(`缺少第 ${i + 1} 镜配音`);
    const dur = clipDuration(scene, voice.duration);
    const basePercent = 18 + Math.round((i / count) * 78);
    onProgress({ stage: 'videos', percent: basePercent, label: `生成镜头视频 ${i + 1}/${count}` });
    if (videoIsCurrent(scene, voice.duration, dur, force)) {
      updateProject(projectId, (p) => {
        const cur = p.script.scenes[i];
        cur.duration = dur;
        cur.videoStatus = 'done';
      });
      summary.push({ index: i, reused: true, provider: scene.video.provider });
      continue;
    }
    updateProject(projectId, (p) => {
      p.script.scenes[i].videoStatus = 'running';
      p.script.scenes[i].duration = dur;
    });
    let video;
    if (useApi) {
      const rawFile = path.join(dirs.videos, `${safeSceneKey(scene, i)}-raw.mp4`);
      const result = await generateVideo(settings, scene.videoPrompt, rawFile, {
        duration: dur,
        onPoll: (status) => onProgress({ stage: 'videos', percent: basePercent, label: `镜头 ${i + 1}/${count} 生成中（${status || 'processing'}）` }),
      });
      const actual = round1(await ffprobeDuration(rawFile));
      video = {
        file: rawFile,
        url: projectFileUrl(projectId, `videos/${path.basename(rawFile)}`),
        prompt: scene.videoPrompt,
        provider: result.provider,
        duration: actual || dur,
        withAudio: false,
        jobId: result.jobId || null,
        generatedAt: new Date().toISOString(),
      };
    } else {
      const out = path.join(dirs.videos, `${safeSceneKey(scene, i)}-clip.mp4`);
      const keyframe = scene.keyframe && fs.existsSync(scene.keyframe.file)
        ? scene.keyframe.file
        : ((project.media.assets.cards[i] || {}).file);
      if (!keyframe || !fs.existsSync(keyframe)) throw new Error(`缺少第 ${i + 1} 镜首帧`);
      await renderSceneClip({ image: keyframe, audio: voice.file, out, duration: dur });
      const actual = round1(await ffprobeDuration(out));
      video = {
        file: out,
        url: projectFileUrl(projectId, `videos/${path.basename(out)}`),
        prompt: scene.videoPrompt,
        provider: scene.keyframe && scene.keyframe.source === 'ai' ? 'image-motion' : 'card-motion',
        duration: actual || dur,
        withAudio: true,
        generatedAt: new Date().toISOString(),
      };
    }
    updateProject(projectId, (p) => {
      const cur = p.script.scenes[i];
      cur.duration = dur;
      cur.video = video;
      cur.videoStatus = 'done';
      p.media = p.media || {};
      p.media.videosAt = new Date().toISOString();
      addLog(p, 'videos', `镜头 ${i + 1}/${count} 完成：${video.provider} · ${video.duration} 秒`);
    });
    summary.push({ index: i, provider: video.provider, duration: video.duration, reused: false });
  }
  updateProject(projectId, (p) => {
    p.status.videos = 'done';
    addLog(p, 'videos', `分镜视频全部就绪（${count}/${count}）`);
  });
  onProgress({ stage: 'done', percent: 100, label: '分镜视频完成' });
  return { count, useApi, summary };
}

async function synthesizeVoice(project, settings) {
  const scenes = (project.script && project.script.scenes) || [];
  if (!scenes.length) throw Object.assign(new Error('请先生成剧本'), { status: 400 });
  if (!mediaTools().say) {
    throw Object.assign(new Error('当前系统不支持 macOS say 语音合成，可在 settings.media 中手动处理配音'), { status: 500 });
  }
  const voice = String(project.config.voice || settings.media.voice || 'Tingting');
  const rate = clamp(Number(settings.media.rate) || 185, 120, 260);
  const dir = path.join(projectDir(project.id), 'audio');
  ensureDir(dir);
  const metaPath = path.join(dir, 'meta.json');
  const meta = readJson(metaPath, {});
  const voiceInfo = {};
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const key = scene.id || `scene-${i + 1}`;
    const fileName = `scene-${String(i + 1).padStart(2, '0')}.wav`;
    const wavPath = path.join(dir, fileName);
    const cached = meta[key];
    if (cached && cached.file && fs.existsSync(cached.file) && cached.text === scene.narration && cached.voice === voice && cached.rate === rate) {
      scene.voiceFile = cached.file;
      scene.voiceDuration = cached.duration;
      voiceInfo[key] = cached;
      continue;
    }
    const aiffPath = path.join(dir, `scene-${String(i + 1).padStart(2, '0')}.aiff`);
    try {
      await run('say', ['-v', voice, '-r', String(rate), '-o', aiffPath, scene.narration], { timeout: 90000 });
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', aiffPath, '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le', wavPath], { timeout: 60000 });
    } finally {
      if (fs.existsSync(aiffPath)) fs.rmSync(aiffPath, { force: true });
    }
    const duration = round1(await ffprobeDuration(wavPath));
    if (!(duration > 0)) throw new Error(`配音 ${i + 1} 生成失败`);
    const entry = { file: wavPath, rel: `audio/${fileName}`, duration, text: scene.narration, voice, rate };
    meta[key] = entry;
    scene.voiceFile = wavPath;
    scene.voiceDuration = duration;
    voiceInfo[key] = entry;
  }
  writeJsonAtomic(metaPath, meta);
  updateProject(project.id, (p) => {
    p.media = p.media || {};
    p.media.voice = voiceInfo;
    p.status.voice = 'done';
    addLog(p, 'voice', `生成 ${scenes.length} 段配音（音色 ${voice}，语速 ${rate}）`);
  });
  return voiceInfo;
}

function writeConcatList(file, files) {
  const body = files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(file, `${body}\n`, 'utf8');
}

async function renderSceneClip({ image, audio, out, duration }) {
  const frames = Math.max(1, Math.round(duration * FPS));
  const samples = Math.max(1, Math.round(duration * 44100));
  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-loop', '1', '-framerate', String(FPS), '-i', image,
    '-i', audio,
    '-filter_complex',
    `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,zoompan=z='min(zoom+0.00085,1.09)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=${FPS},format=yuv420p[v];[1:a]aresample=44100,apad=whole_len=${samples}[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(duration),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart', out,
  ];
  try {
    await run(FFMPEG, args, { timeout: 600000 });
  } catch (err) {
    // Fallback: slow pan/static card without zoompan for builds missing the filter.
    const fallback = [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-loop', '1', '-framerate', String(FPS), '-t', String(duration), '-i', image,
      '-i', audio,
      '-filter_complex',
      `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,format=yuv420p[v];[1:a]aresample=44100,apad=whole_len=${samples}[a]`,
      '-map', '[v]', '-map', '[a]', '-t', String(duration),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart', out,
    ];
    await run(FFMPEG, fallback, { timeout: 600000 });
  }
}

// 把 AI/外部生成的分镜视频统一成成片规格，并叠加本项目的 TTS 口播（忽略源视频自带音轨）。
async function renderVideoClip({ video, audio, out, duration }) {
  const samples = Math.max(1, Math.round(duration * 44100));
  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-stream_loop', '-1', '-i', video,
    '-i', audio,
    '-filter_complex',
    `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=${FPS},trim=duration=${duration},setpts=PTS-STARTPTS,format=yuv420p[v];[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_len=${samples},atrim=0:${duration},asetpts=PTS-STARTPTS[a]`,
    '-map', '[v]', '-map', '[a]', '-t', String(duration),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart', out,
  ];
  await run(FFMPEG, args, { timeout: 900000 });
}

async function renderProject(projectId, settings, onProgress = () => {}) {
  let project = require('./store').getProject(projectId);
  if (!project) throw Object.assign(new Error('项目不存在'), { status: 404 });
  if (!project.script || !project.script.scenes || !project.script.scenes.length) {
    throw Object.assign(new Error('请先生成剧本'), { status: 400 });
  }
  const tools = mediaTools();
  if (!tools.ffmpeg || !tools.ffprobe) throw Object.assign(new Error('未找到 ffmpeg / ffprobe'), { status: 500 });
  const workDir = path.join(projectDir(project.id), 'work');
  ensureDir(workDir);

  updateProject(project.id, (p) => addLog(p, 'render', '开始渲染：准备声音与画面'));
  onProgress({ stage: 'voice', percent: 4, label: '合成配音' });
  await synthesizeVoice(project, settings);
  project = require('./store').getProject(project.id);
  if (!ensureVisualsFresh(project)) {
    onProgress({ stage: 'cards', percent: 10, label: '准备镜头首帧' });
    await generateVisuals(projectId, settings, (p) => onProgress({ ...p, percent: 10 + Math.round((p.percent || 0) * 0.1) }));
    project = require('./store').getProject(project.id);
  }

  const scenes = project.script.scenes;
  const cards = project.media.assets.cards;
  const total = scenes.length;
  const clipPaths = [];
  const durations = [];

  for (let i = 0; i < total; i += 1) {
    const scene = scenes[i];
    const card = cards[i];
    const voice = voiceInfoFor(project, scene, i);
    if (!voice.file) throw new Error(`缺少第 ${i + 1} 镜配音`);
    const dur = clipDuration(scene, voice.duration);
    durations.push(dur);
    const clipPath = path.join(workDir, `clip-${String(i + 1).padStart(2, '0')}.mp4`);
    onProgress({ stage: 'render', percent: 20 + Math.round((i / total) * 60), label: `渲染镜头 ${i + 1}/${total}` });
    const existing = scene.video;
    const existingOk = existing && existing.file && fs.existsSync(existing.file) && existing.prompt === (scene.videoPrompt || '');
    if (existingOk && existing.withAudio && Math.abs((Number(existing.duration) || 0) - dur) <= 0.15) {
      addLogTo(project.id, 'render', `镜头 ${i + 1}/${total} 使用已生成分镜视频（${existing.provider}）`);
      clipPaths.push(existing.file);
      continue;
    }
    if (existingOk && !existing.withAudio) {
      addLogTo(project.id, 'render', `镜头 ${i + 1}/${total} 合成 AI 分镜视频与口播（${existing.provider}）`);
      await renderVideoClip({ video: existing.file, audio: voice.file, out: clipPath, duration: dur });
      clipPaths.push(clipPath);
      continue;
    }
    const keyframe = scene.keyframe && fs.existsSync(scene.keyframe.file)
      ? scene.keyframe.file
      : (card && fs.existsSync(card.file) ? card.file : '');
    if (!keyframe) throw new Error(`缺少第 ${i + 1} 镜首帧/分镜卡`);
    addLogTo(project.id, 'render', `渲染镜头 ${i + 1}/${total}（${dur} 秒）`);
    await renderSceneClip({ image: keyframe, audio: voice.file, out: clipPath, duration: dur });
    clipPaths.push(clipPath);
  }

  onProgress({ stage: 'concat', percent: 82, label: '拼接镜头' });
  const concatList = path.join(workDir, 'concat.txt');
  writeConcatList(concatList, clipPaths);
  const concatPath = path.join(workDir, 'concat.mp4');
  await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', '-movflags', '+faststart', concatPath], { timeout: 120000 });

  const totalDur = round1(durations.reduce((a, b) => a + b, 0));
  let finalTemp = concatPath;
  if (settings.media && settings.media.bgm) {
    onProgress({ stage: 'mix', percent: 88, label: '合成背景音乐' });
    try {
      const bgmPath = path.join(workDir, 'bgm.wav');
      const pyBin = tools.python;
      await run(pyBin, [path.join(__dirname, 'render_bgm.py'), String(totalDur + 0.6), bgmPath], { timeout: 180000 });
      const mixedPath = path.join(workDir, 'final-mix.mp4');
      await run(FFMPEG, [
        '-y', '-hide_banner', '-loglevel', 'error', '-i', concatPath, '-i', bgmPath,
        '-filter_complex', '[1:a]volume=0.55[b];[0:a][b]amix=inputs=2:duration=first:dropout_transition=2[a]',
        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart', mixedPath,
      ], { timeout: 180000 });
      finalTemp = mixedPath;
    } catch (err) {
      addLogTo(project.id, 'render', `背景音乐合成失败，已跳过：${String(err.message).split('\n')[0]}`);
    }
  }

  onProgress({ stage: 'finish', percent: 95, label: '写入成片' });
  const finalPath = path.join(projectDir(project.id), 'final.mp4');
  fs.copyFileSync(finalTemp, finalPath);
  const probe = await ffprobeJson(finalPath);
  const videoStream = (probe.streams || []).find((s) => s.codec_type === 'video') || {};
  const duration = round1(Number(probe.format && probe.format.duration) || totalDur);
  const size = fs.statSync(finalPath).size;
  const final = {
    file: finalPath,
    rel: 'final.mp4',
    url: projectFileUrl(project.id, 'final.mp4'),
    duration,
    width: Number(videoStream.width) || 1080,
    height: Number(videoStream.height) || 1920,
    size,
    bgm: Boolean(settings.media && settings.media.bgm),
    renderedAt: new Date().toISOString(),
  };
  updateProject(project.id, (p) => {
    p.script.scenes.forEach((s, i) => {
      if (durations[i]) s.duration = durations[i];
      const cur = s.video;
      if (!cur || !cur.file || !fs.existsSync(cur.file) || cur.prompt !== (s.videoPrompt || '')) {
        s.video = {
          file: clipPaths[i],
          url: null,
          prompt: s.videoPrompt || '',
          provider: s.keyframe && s.keyframe.source === 'ai' ? 'image-motion' : 'card-motion',
          duration: durations[i],
          withAudio: true,
          generatedAt: new Date().toISOString(),
        };
      }
      s.videoStatus = 'done';
    });
    if (p.script) p.script.totalDuration = totalDur;
    p.media = p.media || {};
    p.media.final = final;
    p.status.render = 'done';
    p.status.assets = 'done';
    p.status.voice = 'done';
    p.status.videos = 'done';
    addLog(p, 'render', `成片完成：${final.duration} 秒 · ${(final.size / 1024 / 1024).toFixed(2)} MB`);
  });
  onProgress({ stage: 'done', percent: 100, label: '成片完成' });
  return final;
}

function addLogTo(projectId, stage, message) {
  try {
    updateProject(projectId, (p) => addLog(p, stage, message));
  } catch (_) {
    // project may have been deleted while rendering
  }
}

module.exports = {
  mediaTools,
  generateCards,
  generateVisuals,
  getVisualsSummary,
  ensureVisualsFresh,
  generateShotVideos,
  renderVideoClip,
  synthesizeVoice,
  renderProject,
  projectFileUrl,
  styleAccent,
};
