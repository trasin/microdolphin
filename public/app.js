/* 小海豚 · 前端单页应用（无构建、无外部依赖） */
const app = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const state = {
  view: 'dashboard',
  meta: null,
  settings: null,
  health: null,
  projects: [],
  jobs: [],
  current: null,
  create: null,
  loading: null,
  pollTimer: null,
  refreshTimer: null,
};

const ICONS = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="m21 3-9.5 18-2.2-7.3L3 11.5 21 3z"/><path d="M9.3 13.7 21 3"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>',
  dolphin: '<svg viewBox="0 0 24 24"><path d="M3.2 14.2c2.2-4.1 6.3-6.3 10.8-5.2 1.9.5 3.2 1.4 4.2 2.8l3-2.2-1 4.2c.4 3.3-1.7 6.5-5.3 7.4-4.1 1.1-8.4-1.1-10.3-4.7l-1.4-2.3z"/><path d="M14.6 9.3c.2-2 .9-3.6 2.2-4.9-.1 1.6.3 2.8 1 3.7"/><circle cx="7.2" cy="13" r=".7" fill="currentColor" stroke="none"/><path d="M3 20.2c2.2.7 4.1.7 6 0M15 20.2c1.9.7 3.8.7 6 0"/></svg>',
  film: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 19h16"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5-12-7.5z" fill="currentColor" stroke="none"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8 8 0 0 1 0 12"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>',
  wand: '<svg viewBox="0 0 24 24"><path d="m4 20 12-12M14 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3z"/><path d="m16 14 .7 2 2 .7-2 .7L16 20l-.7-2.6-2-.7 2-.7L16 14z"/></svg>',
};

function esc(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function icon(name, cls = '') {
  return `<span class="ic ${cls}">${ICONS[name] || ''}</span>`;
}

function toast(message, type = 'info') {
  toastRoot.innerHTML = `<div class="toast ${type}">${esc(message)}</div>`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toastRoot.innerHTML = ''; }, type === 'error' ? 6000 : 3200);
}

async function api(path, options = {}) {
  const opts = { ...options, headers: { ...(options.headers || {}) } };
  if (opts.body !== undefined && typeof opts.body !== 'string') {
    opts.body = JSON.stringify(opts.body);
    opts.headers['content-type'] = 'application/json';
  }
  let response;
  try {
    response = await fetch(path, opts);
  } catch (_) {
    throw new Error('无法连接本地服务，请确认 node server.js 仍在运行');
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { error: text };
  }
  if (!response.ok) {
    const err = new Error((data && data.error) || `请求失败（${response.status}）`);
    err.status = response.status;
    throw err;
  }
  return data;
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
}

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function statusText(status) {
  if (!status) return '待开始';
  return ({
    idle: '待开始',
    running: '进行中',
    done: '已完成',
    error: '失败',
    prepared: '待手动发布',
    published: '已提交',
    failed: '失败',
  })[status] || status;
}

function stageClass(v) {
  if (v === 'done' || v === 'published' || v === 'prepared') return 'ok';
  if (v === 'running') return 'run';
  if (v === 'error' || v === 'failed') return 'err';
  return 'idle';
}

function platformMeta(id) {
  return (state.meta && state.meta.platforms || []).find((p) => p.id === id) || { id, name: id, short: '?', color: '#888', creatorUrl: '#' };
}

function stopPoll() {
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = null;
}

function startPoll(projectId) {
  stopPoll();
  state.pollTimer = setInterval(async () => {
    try {
      const p = await api(`/api/projects/${projectId}`);
      if (!state.current || state.current.id !== projectId || state.view !== 'editor') {
        stopPoll();
        return;
      }
      state.current = p;
      render();
      if (!p.busy) {
        stopPoll();
        const failed = ['script', 'storyboard', 'assets', 'videos', 'voice', 'render'].find((k) => p.status[k] === 'error');
        if (failed) toast(`流程在「${failed}」阶段失败，请查看项目日志`, 'error');
        else if (p.status.render === 'done') toast('成片渲染完成，可以在线预览或下载', 'success');
      }
    } catch (err) {
      stopPoll();
      toast(err.message, 'error');
    }
  }, 1500);
}

/* ---------------- shell ---------------- */
function sidebar() {
  const items = [
    { id: 'dashboard', label: '工作台', icon: 'home' },
    { id: 'publishCenter', label: '发布中心', icon: 'send' },
    { id: 'settings', label: '设置', icon: 'settings' },
  ];
  const active = state.view === 'editor' ? 'dashboard' : state.view;
  const tools = state.health && state.health.tools;
  return `
  <aside class="sidebar">
    <div class="brand" data-action="nav" data-view="dashboard" role="button" tabindex="0">
      <div class="brand-mark">${icon('dolphin')}</div>
      <div>
        <div class="brand-name">小海豚</div>
        <div class="brand-sub">AI VIDEO STUDIO</div>
      </div>
    </div>
    <nav class="nav">
      ${items.map((it) => `
        <button type="button" class="nav-item ${active === it.id ? 'active' : ''}" data-action="nav" data-view="${it.id}">
          ${icon(it.icon)}<span>${it.label}</span>
        </button>`).join('')}
    </nav>
    <div class="side-note">
      <div class="side-note-title">本地创作，数据自持</div>
      <p>剧本、画面、成片与发布包全部保存在本机项目目录。</p>
      <div class="tool-chips">
        <span class="chip ${tools && tools.ffmpeg ? 'ok' : 'err'}">FFmpeg</span>
        <span class="chip ${tools && tools.pillowVersion ? 'ok' : 'err'}">Pillow</span>
        <span class="chip ${tools && tools.say ? 'ok' : 'err'}">TTS</span>
        <span class="chip ${state.settings && state.settings.image && state.settings.image.apiKeySet ? 'ok' : ''}">生图 API</span>
        <span class="chip ${state.settings && state.settings.video && state.settings.video.apiKeySet ? 'ok' : ''}">视频 API</span>
      </div>
    </div>
    <div class="side-foot">v${esc(state.meta ? state.meta.version : '1.0.0')} · 本地服务</div>
  </aside>`;
}

/* ---------------- dashboard ---------------- */
function dashboard() {
  const projects = state.projects || [];
  const doneCount = projects.filter((p) => p.status && p.status.render === 'done').length;
  const publishedCount = projects.reduce((n, p) => n + (p.status && (p.status.publish === 'done') ? 1 : 0), 0);
  const totalScenes = projects.reduce((n, p) => n + (p.sceneCount || 0), 0);
  const cards = projects.map((p) => {
    const platformBadges = (p.config.platforms || []).map((id) => {
      const m = platformMeta(id);
      return `<span class="plat-dot" style="--c:${esc(m.color)}" title="${esc(m.name)}">${esc(m.short)}</span>`;
    }).join('');
    const busy = p.busy === 'render' && p.progress
      ? `<div class="mini-progress"><div style="width:${Number(p.progress.percent) || 0}%"></div></div><div class="mini-progress-text">${esc(p.progress.label || '渲染中')} · ${Number(p.progress.percent) || 0}%</div>`
      : '';
    return `
    <article class="project-card">
      <div class="cover-wrap" data-action="open" data-id="${esc(p.id)}">
        ${p.coverUrl
          ? `<img src="${esc(p.coverUrl)}" alt="${esc(p.title)} 封面" loading="lazy">`
          : `<div class="cover-placeholder"><span>${esc((p.scriptTitle || p.title || '新').slice(0, 1))}</span></div>`}
        <div class="cover-top">
          <span class="tag">${esc(p.config.style)}</span>
          ${p.totalDuration ? `<span class="tag ghost">${esc(p.totalDuration)}s</span>` : ''}
        </div>
        <div class="cover-play">${icon('play')}</div>
      </div>
      <div class="project-body">
        <h3 class="project-title">${esc(p.scriptTitle || p.title)}</h3>
        <p class="project-idea">${esc(p.idea || '还没有填写创作想法')}</p>
        <div class="project-meta">
          <div class="plat-badges">${platformBadges}</div>
          <span class="updated">${fmtDate(p.updatedAt)}</span>
        </div>
        <div class="pipeline-mini">
          <span class="mini-step ${stageClass(p.status.script)}">剧本</span>
          <span class="mini-step ${stageClass(p.status.storyboard)}">分镜</span>
          <span class="mini-step ${stageClass(p.status.assets)}">画面</span>
          <span class="mini-step ${stageClass(p.status.render === 'running' ? 'running' : p.status.render)}">${p.status.render === 'running' ? '渲染中' : (p.final ? '成片' : '剪辑')}</span>
        </div>
        ${busy}
        <div class="project-actions">
          <button type="button" class="btn primary small" data-action="open" data-id="${esc(p.id)}">${p.script ? '继续创作' : '开始创作'}</button>
          <button type="button" class="icon-btn danger" title="删除项目" data-action="delete-project" data-id="${esc(p.id)}">${icon('trash')}</button>
        </div>
      </div>
    </article>`;
  }).join('');

  return `
  <main class="main">
    <header class="topbar">
      <div>
        <div class="eyebrow">WORKBENCH</div>
        <h1>视频工作台</h1>
      </div>
      <button type="button" class="btn primary" data-action="open-create">${icon('plus')}新建视频</button>
    </header>

    <section class="hero">
      <div class="hero-copy">
        <div class="hero-pill">${icon('spark')} 六阶段 AI 视频流水线 · 本地私享版</div>
        <h2>剧本或一句想法，<br><em>六步做成能发布的视频。</em></h2>
        <p>上传或在线写剧本 → 拆人物 / 道具 / 场景 → 分镜提示词 → 逐镜视频 → 合并成片 → 多平台发布。全流程可编辑、可回看、可重跑。</p>
        <div class="hero-actions">
          <button type="button" class="btn primary big" data-action="open-create">${icon('wand')}开始一支新视频</button>
          <button type="button" class="btn ghost big" data-action="nav" data-view="settings">配置模型与发布</button>
        </div>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="orbit o1"></div>
        <div class="orbit o2"></div>
        <div class="hero-phone">
          <div class="phone-bar"></div>
          <div class="phone-scene">
            <div class="phone-tag">镜头 01 / 06</div>
            <div class="phone-title">把混乱<br>变成流程</div>
            <div class="phone-line"></div>
            <div class="phone-line short"></div>
          </div>
          <div class="phone-caption">字幕 · 配音 · 转场 · 配乐</div>
        </div>
        <div class="float-card f1">${icon('film')} 剧本解析</div>
        <div class="float-card f2">${icon('spark')} 资产与分镜</div>
        <div class="float-card f3">${icon('send')} 多平台发布包</div>
      </div>
    </section>

    <section class="stats">
      <div class="stat"><div class="stat-num">${projects.length}</div><div class="stat-label">项目总数</div></div>
      <div class="stat"><div class="stat-num">${doneCount}</div><div class="stat-label">已出成片</div></div>
      <div class="stat"><div class="stat-num">${totalScenes}</div><div class="stat-label">累计镜头</div></div>
      <div class="stat"><div class="stat-num">${publishedCount}</div><div class="stat-label">已发起发布</div></div>
    </section>

    <section class="section-head">
      <div>
        <h2>我的项目</h2>
        <p>${projects.length ? '继续未完成的草稿，或打开成片去发布。' : '还没有项目，从上面的「新建视频」开始。'}</p>
      </div>
    </section>
    ${projects.length ? `<section class="projects-grid">${cards}</section>` : `
    <section class="empty-panel">
      <div class="empty-icon">${icon('film')}</div>
      <h3>第一支视频，从一句想法开始</h3>
      <p>比如：「用一个反转故事讲清楚为什么越忙越乱，最后引导收藏」。选一个风格，剩下的交给流水线。</p>
      <button type="button" class="btn primary" data-action="open-create">${icon('plus')}新建视频</button>
    </section>`}
    ${state.create ? createModal() : ''}
  </main>`;
}

function createModal() {
  const c = state.create;
  const styles = (state.meta && state.meta.styles) || [];
  const platforms = (state.meta && state.meta.platforms) || [];
  return `
  <div class="modal-mask" data-action="close-modal">
    <div class="modal" role="dialog" aria-label="新建视频">
      <div class="modal-head">
        <div>
          <div class="eyebrow">NEW PROJECT</div>
          <h2>新建一支视频</h2>
          <p>先定方向，剧本、分镜和成片都可以之后反复修改。</p>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal">✕</button>
      </div>
      <div class="form-grid">
        <label class="field span-2">
          <span>视频标题</span>
          <input type="text" maxlength="60" placeholder="例如：越忙越乱，其实是顺序错了" data-create-field="title" value="${esc(c.title)}">
        </label>
        <label class="field span-2">
          <span>你的想法 / 想讲的内容</span>
          <textarea rows="4" maxlength="2000" placeholder="写给谁看、想讲什么、希望观众最后做什么……不用写得很完整，有一句话就行。" data-create-field="idea">${esc(c.idea)}</textarea>
        </label>
        <div class="field span-2">
          <span>创作风格</span>
          <div class="style-grid">
            ${styles.map((s) => `
              <button type="button" class="style-option ${c.style === s.id ? 'selected' : ''}" data-action="create-style" data-style="${esc(s.id)}" style="--accent:${esc(s.accent)}">
                <strong>${esc(s.label)}</strong>
                <span>${esc(s.desc)}</span>
              </button>`).join('')}
          </div>
        </div>
        <label class="field">
          <span>目标时长（秒）</span>
          <input type="number" min="15" max="180" step="5" data-create-field="duration" value="${esc(c.duration)}">
        </label>
        <label class="field">
          <span>语气偏好（可选）</span>
          <input type="text" maxlength="60" placeholder="例如：克制、有温度、口语化" data-create-field="tone" value="${esc(c.tone)}">
        </label>
        <div class="field span-2">
          <span>目标发布平台</span>
          <div class="platform-checks">
            ${platforms.map((p) => `
              <label class="check-card" style="--c:${esc(p.color)}">
                <input type="checkbox" data-create-platform="${esc(p.id)}" ${c.platforms.includes(p.id) ? 'checked' : ''}>
                <span class="check-dot">${esc(p.short)}</span>
                <span><strong>${esc(p.name)}</strong><small>${esc(p.hint)}</small></span>
              </label>`).join('')}
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <span class="hint">创建后先进入剧本工作区，不会立刻消耗任何模型额度。</span>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-action="close-modal">取消</button>
          <button type="button" class="btn primary" data-action="create-project" ${state.loading === 'create' ? 'disabled' : ''}>${state.loading === 'create' ? '创建中…' : '创建并开始'}</button>
        </div>
      </div>
    </div>
  </div>`;
}

/* ---------------- publish center ---------------- */
function publishCenter() {
  const jobs = state.jobs || [];
  return `
  <main class="main">
    <header class="topbar">
      <div>
        <div class="eyebrow">PUBLISH CENTER</div>
        <h1>发布中心</h1>
      </div>
      <button type="button" class="btn ghost" data-action="refresh-jobs">${icon('refresh')}刷新记录</button>
    </header>
    <section class="notice">
      <strong>两种发布方式</strong>
      <span>「手动发布包」会把成片、封面、标题、正文、话题和发布说明整理到独立文件夹，一键打开创作者中心粘贴上传；「Webhook 自动提交」会把成片与文案以 multipart 表单提交到你配置的自动化服务（如 n8n、自建 social-auto-upload 适配层）。</span>
    </section>
    ${jobs.length ? `<section class="job-list">${jobs.map((j) => {
      const m = platformMeta(j.platform);
      const base = `/api/projects/${encodeURIComponent(j.projectId)}/files/exports/${encodeURIComponent(j.platform)}`;
      return `
      <article class="job-card">
        <div class="job-main">
          <div class="job-head">
            <span class="check-dot" style="--c:${esc(m.color)}">${esc(m.short)}</span>
            <strong>${esc(j.platformName || m.name)}</strong>
            <span class="badge ${stageClass(j.status)}">${statusText(j.status)}</span>
            <span class="job-time">${fmtDate(j.at)}</span>
          </div>
          <div class="job-title">${esc(j.title || '')}</div>
          <p class="job-msg">${esc(j.message || '')}</p>
          <div class="job-links">
            <a class="link-btn" href="${esc(m.creatorUrl)}" target="_blank" rel="noopener">${icon('external')}打开创作者中心</a>
            ${j.packageDir ? `
              <a class="link-btn" href="${base}/video.mp4" download>${icon('download')}成片</a>
              <a class="link-btn" href="${base}/cover.png" target="_blank" rel="noopener">封面</a>
              <a class="link-btn" href="${base}/title.txt" target="_blank" rel="noopener">标题</a>
              <button type="button" class="link-btn" data-action="copy-job" data-job="${esc(j.id)}">${icon('copy')}复制正文</button>` : ''}
            <button type="button" class="link-btn" data-action="open" data-id="${esc(j.projectId)}">回到项目</button>
          </div>
        </div>
      </article>`;
    }).join('')}</section>` : `
    <section class="empty-panel">
      <div class="empty-icon">${icon('send')}</div>
      <h3>还没有发布记录</h3>
      <p>先在项目里完成成片，然后到「发布」环节生成发布包或提交到 Webhook，记录会出现在这里。</p>
      <button type="button" class="btn primary" data-action="nav" data-view="dashboard">去工作台</button>
    </section>`}
  </main>`;
}

/* ---------------- settings ---------------- */
function settingsView() {
  const s = state.settings || { llm: {}, media: {}, publish: {} };
  const tools = state.meta && state.meta.tools;
  const platforms = (state.meta && state.meta.platforms) || [];
  const voices = (state.meta && state.meta.voices) || [];
  const voiceList = Array.from(new Set([s.media.voice || 'Tingting', ...voices]));
  return `
  <main class="main narrow">
    <header class="topbar">
      <div>
        <div class="eyebrow">SETTINGS</div>
        <h1>设置</h1>
      </div>
      <button type="button" class="btn primary" data-action="save-settings">保存设置</button>
    </header>

    <section class="panel">
      <div class="panel-head">
        <div><h2>AI 剧本模型</h2><p>接入任意 OpenAI 兼容的 /chat/completions 接口；不填则使用内置本地模板生成剧本。</p></div>
        <span class="badge ${s.llm.apiKeySet ? 'ok' : 'idle'}">${s.llm.apiKeySet ? '已配置 Key' : '本地模板模式'}</span>
      </div>
      <div class="form-grid">
        <label class="field">
          <span>API Base URL</span>
          <input id="set-llm-baseUrl" type="text" placeholder="https://api.deepseek.com/v1" value="${esc(s.llm.baseUrl || '')}">
          <small>填到 /v1 即可，请求时自动拼接 /chat/completions。</small>
        </label>
        <label class="field">
          <span>模型名称</span>
          <input id="set-llm-model" type="text" placeholder="deepseek-chat / gpt-4o-mini / qwen-plus" value="${esc(s.llm.model || '')}">
        </label>
        <label class="field span-2">
          <span>API Key</span>
          <div class="inline-input">
            <input id="set-llm-apiKey" type="password" autocomplete="off" placeholder="${s.llm.apiKeySet ? `已保存 ${esc(s.llm.apiKeyHint)}，留空则保持不变` : 'sk-...'}" value="">
            ${s.llm.apiKeySet ? `<button type="button" class="btn ghost small" data-action="clear-llm-key">清除 Key</button>` : ''}
          </div>
          <small>Key 只写入本机 data/db.json，不会回传到页面；调用时直接从本地服务发往你填写的 Base URL。</small>
        </label>
      </div>
    </section>

    <section class="panel" id="sec-image-settings">
      <div class="panel-head">
        <div><h2>生图模型（视觉资产与镜头首帧）</h2><p>接入 OpenAI 兼容的 <code>POST /images/generations</code> 接口，用来生成人物、道具、场景参考图以及每个镜头的首帧。不填则使用本地分镜卡首帧。</p></div>
        <span class="badge ${s.image && s.image.apiKeySet ? 'ok' : 'idle'}">${s.image && s.image.apiKeySet ? '已配置生图 API' : '本地分镜卡回退'}</span>
      </div>
      <div class="form-grid">
        <label class="field">
          <span>生图 API Base URL</span>
          <input id="set-image-baseUrl" type="text" placeholder="https://api.openai.com/v1" value="${esc((s.image && s.image.baseUrl) || '')}">
          <small>填到 /v1；也兼容返回 b64_json 或 url 的 OpenAI 风格服务。</small>
        </label>
        <label class="field">
          <span>生图模型名称</span>
          <input id="set-image-model" type="text" placeholder="gpt-image-1 / dall-e-3 / flux" value="${esc((s.image && s.image.model) || '')}">
        </label>
        <label class="field">
          <span>画面尺寸</span>
          <input id="set-image-size" type="text" placeholder="1024x1536" value="${esc((s.image && s.image.size) || '1024x1536')}">
        </label>
        <label class="field">
          <span>生图 API Key</span>
          <div class="inline-input">
            <input id="set-image-apiKey" type="password" autocomplete="off" placeholder="${s.image && s.image.apiKeySet ? `已保存 ${esc(s.image.apiKeyHint)}，留空则保持不变` : 'sk-...'}" value="">
            ${s.image && s.image.apiKeySet ? `<button type="button" class="btn ghost small" data-action="clear-image-key">清除 Key</button>` : ''}
          </div>
          <small>Key 只保存在本机 data/db.json；留空不会覆盖已有 Key。</small>
        </label>
      </div>
    </section>

    <section class="panel" id="sec-video-settings">
      <div class="panel-head">
        <div><h2>视频模型（逐镜分镜视频）</h2><p>接入支持 <code>POST /videos</code> 的视频生成接口（可返回 url 或 id，支持轮询 GET /videos/ID 与 /content）。不填则使用本地首帧动效生成每个分镜视频。</p></div>
        <span class="badge ${s.video && s.video.apiKeySet ? 'ok' : 'idle'}">${s.video && s.video.apiKeySet ? '已配置视频 API' : '本地首帧动效回退'}</span>
      </div>
      <div class="form-grid">
        <label class="field">
          <span>视频 API Base URL</span>
          <input id="set-video-baseUrl" type="text" placeholder="https://api.example.com/v1" value="${esc((s.video && s.video.baseUrl) || '')}">
          <small>提交 JSON 失败遇到 400/415/422 时会自动改用 multipart 表单再试。</small>
        </label>
        <label class="field">
          <span>视频模型名称</span>
          <input id="set-video-model" type="text" placeholder="veo / sora / kling / wan" value="${esc((s.video && s.video.model) || '')}">
        </label>
        <label class="field">
          <span>视频尺寸</span>
          <input id="set-video-size" type="text" placeholder="720x1280" value="${esc((s.video && s.video.size) || '720x1280')}">
        </label>
        <label class="field">
          <span>视频 API Key</span>
          <div class="inline-input">
            <input id="set-video-apiKey" type="password" autocomplete="off" placeholder="${s.video && s.video.apiKeySet ? `已保存 ${esc(s.video.apiKeyHint)}，留空则保持不变` : 'sk-...'}" value="">
            ${s.video && s.video.apiKeySet ? `<button type="button" class="btn ghost small" data-action="clear-video-key">清除 Key</button>` : ''}
          </div>
          <small>Key 只保存在本机 data/db.json；不配置视频 API 也能用本地动效跑完整条流水线。</small>
        </label>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div><h2>配音与品牌</h2><p>使用 macOS 内置 say 合成中文配音，卡片与片尾使用你的品牌签名。</p></div>
      </div>
      <div class="form-grid three">
        <label class="field">
          <span>品牌名（片尾 / 封面）</span>
          <input id="set-brand" type="text" maxlength="24" value="${esc(s.media.brand || '小海豚')}">
        </label>
        <label class="field">
          <span>配音音色</span>
          <select id="set-voice">
            ${voiceList.map((v) => `<option value="${esc(v)}" ${v === (s.media.voice || 'Tingting') ? 'selected' : ''}>${esc(v)}${esc(v === 'Tingting' ? '（普通话女声）' : '')}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>语速（词/分钟) <b id="rate-val">${esc(s.media.rate || 185)}</b></span>
          <input id="set-rate" type="range" min="130" max="240" step="5" value="${esc(s.media.rate || 185)}">
        </label>
      </div>
      <label class="switch-row">
        <input id="set-bgm" type="checkbox" ${s.media.bgm ? 'checked' : ''}>
        <span>为成片叠加柔和的合成背景音乐（自动淡入淡出，无版权素材依赖）</span>
      </label>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div><h2>发布通道</h2><p>每个平台可独立选择「手动发布包」或「Webhook 自动提交」。</p></div>
      </div>
      <div class="pub-settings">
        ${platforms.map((p) => {
          const conf = (s.publish && s.publish[p.id]) || { mode: 'manual', webhookUrl: '' };
          return `
          <div class="pub-setting-row" style="--c:${esc(p.color)}">
            <div class="pub-setting-name"><span class="check-dot" style="--c:${esc(p.color)}">${esc(p.short)}</span><div><strong>${esc(p.name)}</strong><small>${esc(p.hint)}</small></div></div>
            <select id="set-pub-mode-${esc(p.id)}">
              <option value="manual" ${conf.mode !== 'webhook' ? 'selected' : ''}>手动发布包</option>
              <option value="webhook" ${conf.mode === 'webhook' ? 'selected' : ''}>Webhook 自动提交</option>
            </select>
            <input id="set-pub-webhook-${esc(p.id)}" type="url" placeholder="Webhook 地址（选择自动提交时填写）" value="${esc(conf.webhookUrl || '')}">
          </div>`;
        }).join('')}
      </div>
      <div class="webhook-contract">
        <strong>Webhook 约定</strong>
        <span>以 <code>POST multipart/form-data</code> 发送字段：<code>platform、projectId、title、caption、tags(JSON)、duration</code>，文件字段 <code>video</code> 与 <code>cover</code>。服务返回任意 2xx 即视为提交成功。</span>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><div><h2>本机媒体工具</h2><p>这些工具只在本地运行，不联网。</p></div></div>
      <div class="tool-grid">
        <div class="tool-card ${tools && tools.ffmpeg ? 'ok' : 'bad'}"><strong>FFmpeg</strong><span>${tools && tools.ffmpeg ? '可用 · 负责逐镜渲染与拼接' : '未检测到'}</span></div>
        <div class="tool-card ${tools && tools.ffprobe ? 'ok' : 'bad'}"><strong>FFprobe</strong><span>${tools && tools.ffprobe ? '可用 · 读取时长与画面尺寸' : '未检测到'}</span></div>
        <div class="tool-card ${tools && tools.pillowVersion ? 'ok' : 'bad'}"><strong>Python + Pillow</strong><span>${tools && tools.pillowVersion ? `可用 · Pillow ${esc(tools.pillowVersion)}` : '未检测到'}</span></div>
        <div class="tool-card ${tools && tools.say ? 'ok' : 'bad'}"><strong>macOS say 配音</strong><span>${tools && tools.say ? `可用 · 中文音色 ${tools.voices.length} 个` : '不可用'}</span></div>
      </div>
      <p class="fineprint">浏览器端在线配音为系统语音，适合口播与样片；如需更自然的 TTS，可在后续把渲染出的 audio/*.wav 替换为外部配音后重新点击渲染。</p>
    </section>
    <div class="settings-foot"><button type="button" class="btn primary" data-action="save-settings">保存设置</button></div>
  </main>`;
}

/* ---------------- editor helpers ---------------- */
function sourceFormatName(meta) {
  if (!meta) return '未上传原稿';
  const names = {
    txt: '纯文本', md: 'Markdown', markdown: 'Markdown', srt: '字幕脚本', json: 'JSON 剧本',
    docx: 'Word 文档', pdf: 'PDF', doc: 'Word 文档', rtf: 'RTF', odt: 'OpenDocument', online: '在线编辑',
  };
  return `${names[meta.format] || meta.format || '文本'} · ${meta.originalName || '原稿'}`;
}

function sourcePanel(p, busy) {
  const meta = p.sourceMeta;
  const chars = (p.sourceText || '').length;
  return `
  <section class="panel" id="sec-source">
    <div class="panel-head">
      <div class="panel-title-row">
        <span class="step-tag">01</span>
        <div><h2>原稿工作区</h2><p>上传剧本文档，或直接在线撰写/粘贴剧本。生成时会先解析人物、道具、场景和剧情，再拆成逐镜脚本。</p></div>
      </div>
      <div class="panel-actions">
        <span class="badge ${p.sourceText ? 'ok' : 'idle'}">${p.sourceText ? `${sourceFormatName(meta)} · ${esc(chars)} 字` : '还没有原稿'}</span>
        <label class="btn ghost small upload-label ${busy ? 'disabled' : ''}">${icon('download')}上传文档
          <input type="file" id="source-file" accept=".txt,.md,.markdown,.srt,.json,.docx,.pdf,.rtf,.odt" ${busy ? 'disabled' : ''} hidden>
        </label>
        <button type="button" class="btn ghost small" data-action="save-source" ${busy ? 'disabled' : ''}>${icon('edit')}保存原稿</button>
      </div>
    </div>
    <textarea id="source-text" class="source-text" rows="7" maxlength="60000" ${busy ? 'disabled' : ''} data-source-text placeholder="在此直接写/粘贴剧本：

人物：林夏，26 岁插画师，敏感但要强；陈默，她的同事。
道具：一本旧速写本、一把钥匙。
场景：深夜的出租屋、清晨的街道。

第一场 夜 内 出租屋
林夏盯着被退回的稿件，手里的笔停住……">${esc(p.sourceText || '')}</textarea>
    <div class="source-foot">
      <span>支持 txt / md / docx / pdf / srt / json 等，文档上限 25MB；也可直接在线编辑，最多 6 万字。</span>
      <button type="button" class="btn primary small" data-action="gen-script" ${busy ? 'disabled' : ''}>${icon('spark')}解析 / 生成剧本</button>
    </div>
  </section>`;
}

function assetGroupHtml(label, iconName, items) {
  const list = items || [];
  return `
  <div class="asset-group">
    <h4>${icon(iconName)}${esc(label)}资产 <span>${list.length}</span></h4>
    <div class="asset-items">
      ${list.length ? list.map((item) => `
        <div class="asset-item">
          ${item.image && item.image.url
            ? `<img src="${esc(item.image.url)}" alt="${esc(item.name)}" loading="lazy">`
            : `<div class="asset-thumb-empty">${icon(iconName)}</div>`}
          <div class="asset-item-body">
            <strong>${esc(item.name || '未命名')}</strong>
            <small>${esc(item.role || item.atmosphere || item.kind || '')}</small>
            <p>${esc(item.description || item.appearance || '')}</p>
          </div>
        </div>`).join('') : '<div class="asset-empty">本次解析没有识别到该类资产，可手动补充或换一份更明确的剧本。</div>'}
    </div>
  </div>`;
}

function analysisPanel(script) {
  const bible = script.assetBible || {};
  const beats = bible.plotBeats || [];
  const sceneIndex = new Map((script.scenes || []).map((s, i) => [s.id, i + 1]));
  return `
  <div class="analysis-block">
    <div class="analysis-head">
      <h3>剧情与资产解析</h3>
      <span>人物 ${(bible.characters || []).length} · 道具 ${(bible.props || []).length} · 场景 ${(bible.environments || []).length} · 剧情节点 ${beats.length}</span>
    </div>
    ${beats.length ? `<div class="beat-list">
      ${beats.map((b, i) => `
        <div class="beat-card">
          <b>${String(i + 1).padStart(2, '0')}</b>
          <div><strong>${esc(b.title || '剧情节点')}</strong><p>${esc(b.summary || '')}</p></div>
          <div class="beat-shots">${(b.shotIds || []).map((id) => `<span>镜 ${sceneIndex.get(id) || '?'}</span>`).join('')}</div>
        </div>`).join('')}
    </div>` : ''}
    <div class="asset-library">
      ${assetGroupHtml('人物', 'edit', bible.characters)}
      ${assetGroupHtml('道具', 'copy', bible.props)}
      ${assetGroupHtml('场景', 'film', bible.environments)}
    </div>
  </div>`;
}

function providerLabel(provider) {
  if (!provider) return '';
  if (provider === 'card-motion') return '本地分镜动效';
  if (provider === 'image-motion') return '首帧动效';
  return provider.startsWith('api:') ? provider.slice(4) : provider;
}

function visualsPanel(p) {
  const script = p.script;
  if (!script) return '';
  const cards = (p.media && p.media.assets && p.media.assets.cards) || [];
  const scenes = script.scenes || [];
  const keyframeCount = scenes.filter((s) => s.keyframe && (s.keyframe.url || s.keyframe.file)).length;
  const videoCount = scenes.filter((s) => s.video && s.video.url).length;
  const busy = p.busy;
  return `
  <section class="panel" id="sec-visuals">
    <div class="panel-head">
      <div class="panel-title-row">
        <span class="step-tag">04</span>
        <div><h2>资产与分镜视频</h2><p>先产出人物 / 道具 / 场景参考图与每镜首帧，再按分镜提示词逐镜生成视频。未配置模型时自动使用本地分镜卡与首帧动效，保证流程可以跑通。</p></div>
      </div>
      <div class="panel-actions">
        <span class="badge ${keyframeCount === scenes.length && scenes.length ? 'ok' : 'idle'}">${keyframeCount}/${scenes.length} 首帧</span>
        <span class="badge ${videoCount === scenes.length && scenes.length ? 'ok' : 'idle'}">${videoCount}/${scenes.length} 分镜视频</span>
        <button type="button" class="btn ghost small" data-action="gen-visuals" ${busy ? 'disabled' : ''}>${icon('spark')}生成资产与首帧</button>
        <button type="button" class="btn primary small" data-action="gen-videos" ${busy ? 'disabled' : ''}>${icon('film')}生成逐镜视频</button>
      </div>
    </div>
    ${analysisPanel(script)}
    <div class="shot-video-grid">
      ${scenes.map((s, i) => {
        const key = s.keyframe && s.keyframe.url ? s.keyframe.url : (cards[i] && cards[i].url ? cards[i].url : '');
        const video = s.video && s.video.url ? s.video : null;
        const st = s.videoStatus || 'idle';
        return `
        <article class="shot-card">
          <div class="shot-media">
            ${video
              ? `<video controls playsinline preload="metadata" src="${esc(video.url)}" poster="${esc(key)}"></video>`
              : key
                ? `<img src="${esc(key)}" alt="镜头 ${i + 1} 首帧" loading="lazy"><div class="shot-media-mask">${icon('play')}待生成/更新分镜视频</div>`
                : `<div class="video-placeholder small"><div class="video-placeholder-text">${icon('film')}<span>尚未生成首帧</span></div></div>`}
            <span class="shot-no">${String(i + 1).padStart(2, '0')}</span>
          </div>
          <div class="shot-body">
            <div class="shot-head">
              <strong>${esc(s.title || `镜头 ${i + 1}`)}</strong>
              <span class="badge ${stageClass(st)}">${st === 'done' ? '已生成' : st === 'running' ? '生成中' : st === 'error' ? '失败' : '待生成'}</span>
            </div>
            <div class="shot-meta"><span>${esc(s.duration || 0)}s</span>${video ? `<span>${esc(providerLabel(video.provider))}</span><span>${esc(video.duration || '')}s</span>` : `<span>${esc(s.shot || '')}</span>`}</div>
            <details class="prompt-details">
              <summary>分镜提示词</summary>
              <p><b>首帧：</b>${esc(s.imagePrompt || '保存剧本后自动生成')}</p>
              <p><b>视频：</b>${esc(s.videoPrompt || '保存剧本后自动生成')}</p>
            </details>
          </div>
        </article>`;
      }).join('')}
    </div>
  </section>`;
}

/* ---------------- editor ---------------- */
function stepper(p) {
  const steps = [
    { n: 1, label: '原稿', done: Boolean(p.sourceText), active: !p.script && !p.sourceText, href: '#sec-source' },
    { n: 2, label: '剧本', done: Boolean(p.script), active: Boolean(p.sourceText) && !p.script, href: '#sec-script' },
    { n: 3, label: '资产', done: p.status.assets === 'done', active: Boolean(p.script) && p.status.assets !== 'done', href: '#sec-storyboard' },
    { n: 4, label: '分镜视频', done: p.status.videos === 'done', active: Boolean(p.script) && p.status.assets === 'done' && p.status.videos !== 'done', href: '#sec-visuals' },
    { n: 5, label: '成片', done: p.status.render === 'done' && Boolean(p.media && p.media.final), active: p.busy === 'render' || p.busy === 'auto', href: '#sec-render' },
    { n: 6, label: '发布', done: p.status.publish === 'done', href: '#sec-publish' },
  ];
  return `<div class="stepper">${steps.map((s, i) => `
    <a class="step ${s.done ? 'done' : ''} ${s.active ? 'active' : ''}" href="${s.href}">
      <span class="step-num">${s.done ? icon('check') : s.n}</span><span>${s.label}</span>
    </a>${i < steps.length - 1 ? '<span class="step-line"></span>' : ''}`).join('')}</div>`;
}

function sceneEditRow(scene, i) {
  const card = state.current.media && state.current.media.assets && state.current.media.assets.cards && state.current.media.assets.cards[i];
  const voice = state.current.media && state.current.media.voice && (state.current.media.voice[scene.id] || Object.values(state.current.media.voice)[i]);
  const voiceUrl = voice && voice.rel ? `/api/projects/${encodeURIComponent(state.current.id)}/files/${voice.rel}` : null;
  return `
  <div class="scene-edit">
    <div class="scene-edit-head">
      <div class="scene-index">镜头 ${String(i + 1).padStart(2, '0')}</div>
      <input class="scene-title-input" type="text" maxlength="40" placeholder="镜头小标题" data-scene="${i}" data-field="title" value="${esc(scene.title || '')}">
      <label class="dur-input">时长 <input type="number" min="2.5" max="30" step="0.5" data-scene="${i}" data-field="duration" value="${esc(scene.duration || 5)}"> 秒</label>
      <button type="button" class="icon-btn danger" title="删除镜头" data-action="remove-scene" data-index="${i}">${icon('trash')}</button>
    </div>
    ${card ? `
    <div class="scene-card-preview">
      <img src="${esc(card.url)}" alt="镜头 ${i + 1} 画面卡" loading="lazy">
      ${voiceUrl ? `<audio controls preload="none" src="${esc(voiceUrl)}"></audio>` : ''}
    </div>` : ''}
    <div class="scene-edit-grid">
      <label class="field">
        <span>本镜口播</span>
        <textarea rows="3" maxlength="220" placeholder="这一镜说什么" data-scene="${i}" data-field="narration">${esc(scene.narration || '')}</textarea>
      </label>
      <label class="field">
        <span>画面描述</span>
        <textarea rows="3" maxlength="300" placeholder="主体、动作、场景、光线" data-scene="${i}" data-field="visual">${esc(scene.visual || '')}</textarea>
      </label>
      <label class="field shot-field">
        <span>景别与运镜</span>
        <input type="text" maxlength="60" placeholder="例如：正面中景 + 缓慢推近" data-scene="${i}" data-field="shot" value="${esc(scene.shot || '')}">
      </label>
    </div>
  </div>`;
}

function editor(p) {
  const script = p.script;
  const busy = p.busy;
  const renderBusy = busy === 'render';
  const prog = p.progress;
  const selectedPlatforms = p.config.platforms || [];
  const assets = p.media && p.media.assets;
  const cards = assets && assets.cards ? assets.cards : [];
  const voiceKeys = p.media && p.media.voice ? Object.keys(p.media.voice) : [];
  const final = p.media && p.media.final;
  const jobs = (p.publishJobs || []).slice().reverse();
  const logs = (p.logs || []).slice().reverse().slice(0, 24);
  const sourceLabels = {
    llm: 'AI 原创剧本', 'llm-analysis': 'AI 解析原稿', 'local-document': '本地解析原稿', 'local-template': '本地模板生成', manual: '手动编辑',
  };
  const sourceBadge = script ? `<span class="badge ${String(script.source || '').startsWith('llm') ? 'llm' : 'idle'}">${esc(sourceLabels[script.source] || '本地生成')}</span>` : '';
  const busyLabels = {
    script: '生成剧本中', render: '渲染中', storyboard: '生成分镜中', publish: '发布中',
    visuals: '生成资产与首帧中', videos: '生成分镜视频中', auto: '一键成片中', voice: '合成配音中',
  };

  return `
  <main class="main editor">
    <div class="editor-top">
      <button type="button" class="btn ghost small" data-action="back">${icon('back')}工作台</button>
      <div class="editor-heading">
        <div class="eyebrow">${esc(p.config.style)} · ${esc(p.config.duration)} 秒 · 9:16</div>
        <h1>${esc(p.title)}</h1>
      </div>
      <div class="editor-status">
        <label class="auto-pub" title="一键生成资产/分镜视频/成片，并按已选平台自动发布（Webhook 或生成发布包）"><input type="checkbox" id="auto-publish" ${selectedPlatforms.length ? 'checked' : ''}> 完成后自动发布</label>
        <button type="button" class="btn primary small" data-action="auto-film" ${busy ? 'disabled' : ''}>${busy === 'auto' ? '<span class="spinner"></span>一键成片中…' : icon('wand') + '一键成片'}</button>
        ${busy ? `<span class="badge run"><span class="spinner"></span>${esc(busyLabels[busy] || '执行中')}</span>` : ''}
        ${final ? `<span class="badge ok">已有成片 ${esc(final.duration)}s</span>` : ''}
      </div>
    </div>

    ${busy && prog ? `
    <div class="render-banner">
      <div class="render-banner-head"><span>${esc(prog.label || '处理中')}</span><b>${Number(prog.percent) || 0}%</b></div>
      <div class="progress"><div style="width:${Number(prog.percent) || 0}%"></div></div>
    </div>` : ''}

    ${stepper(p)}
    ${sourcePanel(p, busy)}

    <section class="panel" id="sec-script">
      <div class="panel-head">
        <div class="panel-title-row">
          <span class="step-tag">02</span>
          <div><h2>剧本与分镜脚本</h2><p>脚本按剧情节点拆成人物、道具、场景与逐镜提示词；这里可继续修改口播、画面、景别与时长。</p></div>
        </div>
        <div class="panel-actions">
          ${sourceBadge}
          <button type="button" class="btn ${script ? 'ghost' : 'primary'}" data-action="gen-script" ${busy ? 'disabled' : ''}>${script ? icon('refresh') : icon('spark')}${script ? '重新生成剧本' : 'AI 生成剧本'}</button>
          ${script ? `<button type="button" class="btn ghost" data-action="save-script" ${busy ? 'disabled' : ''}>保存剧本</button>` : ''}
        </div>
      </div>
      ${!script ? `
        <div class="empty-inline">
          <div class="empty-icon">${icon('edit')}</div>
          <h3>还没有剧本</h3>
          <p>点「AI 生成剧本」，系统会按「${esc(p.config.style)}」风格写出一版可编辑的分镜脚本。${state.settings && state.settings.llm && state.settings.llm.apiKeySet ? '当前已配置大模型，将优先调用模型生成。' : '当前是本地模板模式，不联网也能生成；在「设置」里填入 OpenAI 兼容接口即可切换为大模型创作。'}</p>
        </div>` : `
        <div class="script-meta-grid">
          <label class="field span-2">
            <span>作品标题</span>
            <input type="text" maxlength="80" data-meta-field="title" value="${esc(script.title || p.title)}">
          </label>
          <label class="field">
            <span>一句话梗概</span>
            <textarea rows="2" maxlength="240" data-meta-field="logline">${esc(script.logline || '')}</textarea>
          </label>
          <label class="field">
            <span>前 3 秒钩子</span>
            <textarea rows="2" maxlength="240" data-meta-field="hook">${esc(script.hook || '')}</textarea>
          </label>
          <label class="field">
            <span>结尾行动引导</span>
            <textarea rows="2" maxlength="240" data-meta-field="cta">${esc(script.cta || '')}</textarea>
          </label>
          <div class="script-summary">
            <div><span>镜头数</span><strong>${script.scenes.length}</strong></div>
            <div><span>预计时长</span><strong>${script.totalDuration || 0}s</strong></div>
            <div><span>风格</span><strong>${esc(script.style || p.config.style)}</strong></div>
          </div>
        </div>
        ${analysisPanel(script)}
        <div class="scenes">
          ${script.scenes.map((s, i) => sceneEditRow(s, i)).join('')}
        </div>
        <div class="section-actions">
          <button type="button" class="btn ghost small" data-action="add-scene" ${busy ? 'disabled' : ''}>${icon('plus')}添加镜头</button>
          <div class="spacer"></div>
          <button type="button" class="btn primary" data-action="gen-storyboard" ${busy ? 'disabled' : ''}>${icon('film')}生成分镜与画面卡</button>
        </div>`}
    </section>

    <section class="panel" id="sec-storyboard">
      <div class="panel-head">
        <div class="panel-title-row">
          <span class="step-tag">03</span>
          <div><h2>分镜与画面</h2><p>每个镜头生成一张 9:16 视觉卡，含画面描述、运镜和逐句字幕节奏。</p></div>
        </div>
        <div class="panel-actions">
          ${script ? `<span class="badge ${cards.length ? 'ok' : 'idle'}">${cards.length ? `${cards.length} 张分镜卡` : '尚未生成'}</span>` : ''}
          ${cards.length ? `<button type="button" class="btn ghost" data-action="gen-audio" ${busy ? 'disabled' : ''}>${icon('sound')}${voiceKeys.length ? '重新生成配音' : '生成配音'}</button>` : ''}
        </div>
      </div>
      ${!cards.length ? `
        <div class="empty-inline">
          <div class="empty-icon">${icon('film')}</div>
          <h3>${script ? '分镜卡还没生成' : '先写剧本，再来生成分镜'}</h3>
          <p>${script ? '点右上方的「生成分镜与画面卡」，每个镜头会得到一张可预览的画面卡。' : '剧本定稿后，点击「生成分镜与画面卡」即可。'}</p>
          ${script ? `<button type="button" class="btn primary" data-action="gen-storyboard" ${busy ? 'disabled' : ''}>${icon('film')}生成分镜与画面卡</button>` : ''}
        </div>` : `
        <div class="card-grid">
          ${assets.cover ? `<figure class="story-card cover-card"><img src="${esc(assets.cover.url)}" alt="封面" loading="lazy"><figcaption>封面</figcaption></figure>` : ''}
          ${script.scenes.map((s, i) => {
            const c = cards[i];
            const v = p.media.voice && (p.media.voice[s.id] || Object.values(p.media.voice)[i]);
            return `<figure class="story-card">
              ${c ? `<img src="${esc(c.url)}" alt="镜头 ${i + 1}" loading="lazy">` : '<div class="cover-placeholder small"><span>—</span></div>'}
              <figcaption>
                <div class="story-cap-head"><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(s.title || '')}</span><em>${esc(s.duration || 0)}s</em></div>
                <p>${esc(s.shot || '')}</p>
                ${v && v.rel ? `<audio controls preload="none" src="/api/projects/${encodeURIComponent(p.id)}/files/${v.rel}"></audio>` : ''}
              </figcaption>
            </figure>`;
          }).join('')}
        </div>`}
    </section>

    ${visualsPanel(p)}

    <section class="panel" id="sec-render">
      <div class="panel-head">
        <div class="panel-title-row">
          <span class="step-tag">05</span>
          <div><h2>配音与自动剪辑</h2><p>一键完成逐镜配音、画面动效、字幕节奏卡片、镜头拼接与背景音乐。</p></div>
        </div>
        <div class="panel-actions">
          <button type="button" class="btn primary" data-action="render" ${busy || !script ? 'disabled' : ''}>${renderBusy ? '<span class="spinner"></span>渲染中…' : icon('wand') + (final ? '重新渲染成片' : '一键渲染成片')}</button>
        </div>
      </div>
      <div class="render-layout">
        <div class="video-box">
          ${final && p.finalUrl
            ? `<video controls playsinline src="${esc(p.finalUrl)}" poster="${esc(p.coverUrl || '')}"></video>`
            : `<div class="video-placeholder">
                 ${p.coverUrl ? `<img src="${esc(p.coverUrl)}" alt="封面预览">` : ''}
                 <div class="video-placeholder-text">${icon('play')}<span>${script ? '点击「一键渲染成片」' : '完成剧本后在这里看成片'}</span></div>
               </div>`}
        </div>
        <div class="render-info">
          ${final ? `
          <div class="info-list">
            <div><span>成片时长</span><b>${esc(final.duration)} 秒</b></div>
            <div><span>分辨率</span><b>${esc(final.width)} × ${esc(final.height)}</b></div>
            <div><span>文件大小</span><b>${esc(fmtSize(final.size))}</b></div>
            <div><span>背景音乐</span><b>${final.bgm ? '已叠加' : '未叠加'}</b></div>
            <div><span>渲染时间</span><b>${fmtDate(final.renderedAt)}</b></div>
          </div>
          <div class="render-links">
            <a class="btn ghost small" href="${esc(p.finalUrl)}" target="_blank" rel="noopener">${icon('play')}在线播放</a>
            <a class="btn ghost small" href="${esc(p.finalUrl)}" download="video.mp4">${icon('download')}下载 MP4</a>
          </div>` : `
          <div class="info-empty">
            <h3>成片会出现在这里</h3>
            <p>渲染由本机 FFmpeg 完成，通常需要几十秒到几分钟。渲染过程会实时显示进度，完成后可直接在线预览并下载。</p>
            <ul class="check-list">
              <li>${icon('check')}逐镜头 1080 × 1920 竖屏画面</li>
              <li>${icon('check')}中文配音自动对齐镜头时长</li>
              <li>${icon('check')}可选的柔和合成背景音乐</li>
              <li>${icon('check')}失败自动降级为静态分镜卡，保证可出片</li>
            </ul>
          </div>`}
          ${jobs.length ? '' : ''}
        </div>
      </div>
      <details class="log-box" ${!final ? 'open' : ''}>
        <summary>项目日志（最近 ${logs.length} 条）</summary>
        <ul>${logs.map((l) => `<li><span>${fmtDate(l.at)}</span><em>${esc(l.stage)}</em><p>${esc(l.message)}</p></li>`).join('') || '<li>暂无日志</li>'}</ul>
      </details>
    </section>

    <section class="panel" id="sec-publish">
      <div class="panel-head">
        <div class="panel-title-row">
          <span class="step-tag">06</span>
          <div><h2>多平台发布</h2><p>按平台自动生成标题、正文和话题标签；每个平台输出独立发布包，也可通过 Webhook 自动提交。</p></div>
        </div>
      </div>
      <div class="publish-grid">
        ${(state.meta.platforms || []).map((pl) => {
          const conf = (state.settings && state.settings.publish && state.settings.publish[pl.id]) || { mode: 'manual' };
          const checked = selectedPlatforms.includes(pl.id);
          return `
          <label class="publish-card ${checked ? 'selected' : ''}">
            <input type="checkbox" name="pub-platform" value="${esc(pl.id)}" ${checked ? 'checked' : ''}>
            <span class="check-dot big" style="--c:${esc(pl.color)}">${esc(pl.short)}</span>
            <span class="publish-text"><strong>${esc(pl.name)}</strong><small>${conf.mode === 'webhook' ? 'Webhook 自动提交' : '手动发布包'}</small></span>
          </label>`;
        }).join('')}
      </div>
      <div class="publish-bar">
        <span class="hint">${final ? '成片已就绪。生成后可在下方打开创作者中心上传，或查看 Webhook 结果。' : '需要先完成成片渲染，才能生成发布包。'}</span>
        <button type="button" class="btn primary" data-action="publish" ${busy || !final ? 'disabled' : ''}>${busy === 'publish' ? '<span class="spinner"></span>发布中…' : icon('send') + '生成发布包 / 提交发布'}</button>
      </div>
      ${jobs.length ? `<div class="job-list inline-jobs">${jobs.map((j) => {
        const m = platformMeta(j.platform);
        const base = `/api/projects/${encodeURIComponent(p.id)}/files/exports/${encodeURIComponent(j.platform)}`;
        return `<article class="job-card">
          <div class="job-main">
            <div class="job-head">
              <span class="check-dot" style="--c:${esc(m.color)}">${esc(m.short)}</span>
              <strong>${esc(j.platformName || m.name)}</strong>
              <span class="badge ${stageClass(j.status)}">${statusText(j.status)}</span>
              <span class="job-time">${fmtDate(j.at)}</span>
            </div>
            <div class="job-title">${esc(j.title || '')}</div>
            <p class="job-msg">${esc(j.message || '')}</p>
            <div class="job-links">
              <a class="link-btn" href="${esc(m.creatorUrl)}" target="_blank" rel="noopener">${icon('external')}打开创作者中心</a>
              ${j.packageDir ? `
                <a class="link-btn" href="${base}/video.mp4" download>${icon('download')}成片</a>
                <a class="link-btn" href="${base}/cover.png" target="_blank" rel="noopener">封面</a>
                <a class="link-btn" href="${base}/发布说明.md" target="_blank" rel="noopener">发布说明</a>
                <button type="button" class="link-btn" data-action="copy-job" data-job="${esc(j.id)}">${icon('copy')}复制正文</button>` : ''}
            </div>
          </div>
        </article>`;
      }).join('')}</div>` : ''}
    </section>
  </main>`;
}

/* ---------------- render ---------------- */
function render() {
  let main = '';
  if (state.view === 'dashboard') main = dashboard();
  else if (state.view === 'publishCenter') main = publishCenter();
  else if (state.view === 'settings') main = settingsView();
  else if (state.view === 'editor' && state.current) main = editor(state.current);
  if (!main) {
    main = '<main class="main"><div class="empty-panel"><div class="empty-icon">' + icon('film') + '</div><h3>正在加载…</h3></div></main>';
  }
  app.innerHTML = `<div class="app-shell">${sidebar()}${main}</div>`;
  const rate = document.getElementById('set-rate');
  const rateVal = document.getElementById('rate-val');
  if (rate && rateVal) rate.addEventListener('input', () => { rateVal.textContent = rate.value; });
}

/* ---------------- data loaders ---------------- */
async function loadSettings() {
  state.settings = await api('/api/settings');
}

async function loadProjects() {
  const data = await api('/api/projects');
  state.projects = data.projects || [];
}

async function loadJobs() {
  const data = await api('/api/publish/jobs');
  state.jobs = data.jobs || [];
}

async function loadProject(id) {
  const p = await api(`/api/projects/${encodeURIComponent(id)}`);
  state.current = p;
  if (p.busy) startPoll(id);
  else stopPoll();
  return p;
}

async function navigate(view) {
  state.view = view;
  state.create = null;
  stopPoll();
  try {
    if (view === 'dashboard') await loadProjects();
    else if (view === 'publishCenter') await loadJobs();
    else if (view === 'settings') await loadSettings();
  } catch (err) {
    toast(err.message, 'error');
  }
  render();
  window.scrollTo(0, 0);
}

async function openProject(id) {
  try {
    state.loading = 'open';
    await loadProject(id);
    state.view = 'editor';
    state.create = null;
    render();
    window.scrollTo(0, 0);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.loading = null;
  }
}

function openCreate() {
  const sel = ['douyin', 'kuaishou', 'xiaohongshu'];
  state.create = { title: '', idea: '', style: '反转短剧', duration: 45, tone: '', platforms: sel };
  render();
}

/* ---------------- script helpers ---------------- */
function scriptPayloadFromEditor() {
  const s = state.current.script;
  return {
    title: String(s.title || state.current.title || '未命名视频').slice(0, 80),
    logline: s.logline || '',
    hook: s.hook || '',
    cta: s.cta || '',
    scenes: s.scenes.map((sc) => ({
      id: sc.id,
      title: String(sc.title || '').slice(0, 40),
      narration: String(sc.narration || '').trim(),
      visual: String(sc.visual || '').trim(),
      shot: String(sc.shot || '').trim().slice(0, 60),
      duration: Number(sc.duration) || 5,
    })),
  };
}

async function saveScript(silent = false) {
  const p = state.current;
  if (!p || !p.script) return p;
  if (!p.script.scenes.length) throw new Error('至少保留一个镜头');
  if (p.script.scenes.some((s) => !String(s.narration || '').trim())) throw new Error('每个镜头都需要填写口播');
  const data = await api(`/api/projects/${encodeURIComponent(p.id)}/script`, {
    method: 'PUT',
    body: { script: scriptPayloadFromEditor() },
  });
  state.current = data;
  if (!silent) toast('剧本已保存', 'success');
  return data;
}

async function saveSource(silent = false) {
  const p = state.current;
  if (!p) return p;
  const el = document.getElementById('source-text');
  if (!el) return p;
  const text = el.value.replace(/\r\n?/g, '\n').trim();
  if (text === String(p.sourceText || '').trim()) return p;
  if (text.replace(/\s+/g, '').length < 8) throw new Error('原稿至少需要 8 个字');
  const data = await api(`/api/projects/${encodeURIComponent(p.id)}/source`, {
    method: 'POST',
    body: { text },
  });
  state.current = data.project;
  if (!silent) toast('原稿已保存', 'success');
  return data.project;
}

async function uploadSourceFile(file) {
  const p = state.current;
  if (!p || !file) return;
  if (file.size > 25 * 1024 * 1024) {
    toast('文档超过 25MB 上限', 'error');
    return;
  }
  try {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
      };
      reader.onerror = () => reject(new Error('读取本地文档失败'));
      reader.readAsDataURL(file);
    });
    if (!base64) throw new Error('文件内容为空');
    const data = await api(`/api/projects/${encodeURIComponent(p.id)}/source`, {
      method: 'POST',
      body: { name: file.name, base64 },
    });
    state.current = data.project;
    render();
    toast(`已导入原稿：${data.sourceMeta.originalName || file.name}（${data.chars} 字），点击「解析 / 生成剧本」继续`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ---------------- event handlers ---------------- */
const actions = {
  async nav(el) {
    await navigate(el.dataset.view);
  },
  async open(el) {
    await openProject(el.dataset.id);
  },
  async back() {
    await navigate('dashboard');
  },
  'open-create'() {
    openCreate();
  },
  'close-modal'() {
    state.create = null;
    render();
  },
  'create-style'(el) {
    state.create.style = el.dataset.style;
    render();
  },
  async 'create-project'() {
    const c = state.create;
    const title = (c.title || '').trim() || '未命名视频';
    if (!c.platforms.length) {
      toast('至少选择一个发布平台', 'error');
      return;
    }
    state.loading = 'create';
    render();
    try {
      const p = await api('/api/projects', {
        method: 'POST',
        body: {
          title,
          idea: c.idea,
          style: c.style,
          duration: Number(c.duration) || 45,
          platforms: c.platforms,
          tone: c.tone,
          voice: state.settings && state.settings.media ? state.settings.media.voice : 'Tingting',
        },
      });
      state.create = null;
      state.projects.unshift(p);
      await openProject(p.id);
      toast('项目已创建，先点「AI 生成剧本」开始', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      state.loading = null;
      render();
    }
  },
  async 'delete-project'(el) {
    const id = el.dataset.id;
    if (!confirm('删除后项目目录、成片和发布包都会一并移除，确定删除吗？')) return;
    try {
      await api(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast('项目已删除');
      await loadProjects();
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'gen-script'() {
    const p = state.current;
    if (!p) return;
    if (p.script && !confirm('重新生成会覆盖当前剧本内容，是否继续？')) return;
    try {
      const sourceEl = document.getElementById('source-text');
      if (sourceEl) await saveSource(true);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    state.loading = 'script';
    const current = state.current || p;
    const snapshot = current.script;
    current.busy = 'script';
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(current.id)}/script`, { method: 'POST' });
      state.current = data.project;
      const labels = {
        llm: 'AI 原创剧本', 'llm-analysis': 'AI 解析原稿', 'local-document': '本地解析原稿', 'local-template': '本地模板',
      };
      const sc = data.project.script;
      toast(`剧本已生成（${labels[sc.source] || '本地生成'}，${sc.scenes.length} 镜 · ${(sc.assetBible && sc.assetBible.characters.length) || 0} 人物 / ${(sc.assetBible && sc.assetBible.props.length) || 0} 道具 / ${(sc.assetBible && sc.assetBible.environments.length) || 0} 场景）`, 'success');
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(current.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      else if (snapshot) current.script = snapshot;
      toast(err.message, 'error');
    } finally {
      state.loading = null;
      if (state.current) state.current.busy = null;
      render();
    }
  },
  async 'save-source'() {
    try {
      await saveSource(false);
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'save-script'() {
    try {
      await saveScript();
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'gen-visuals'() {
    const p = state.current;
    if (!p || !p.script) {
      toast('请先生成剧本', 'error');
      return;
    }
    if (p.busy) return;
    try {
      await saveScript(true);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    const cur = state.current;
    cur.busy = 'visuals';
    cur.progress = { stage: 'visuals', percent: 8, label: '提取人物/道具/场景，生成资产参考图与首帧' };
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(cur.id)}/visuals`, { method: 'POST' });
      toast(data.message || '资产与首帧已开始生成', 'success');
      startPoll(cur.id);
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(cur.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      toast(err.message, 'error');
      render();
    }
  },
  async 'gen-videos'() {
    const p = state.current;
    if (!p || !p.script) {
      toast('请先生成剧本', 'error');
      return;
    }
    if (p.busy) return;
    try {
      await saveScript(true);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    const cur = state.current;
    cur.busy = 'videos';
    cur.progress = { stage: 'videos', percent: 8, label: '按分镜提示词逐镜生成视频' };
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(cur.id)}/videos`, { method: 'POST' });
      toast(data.message || '分镜视频已开始生成', 'success');
      startPoll(cur.id);
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(cur.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      toast(err.message, 'error');
      render();
    }
  },
  async 'auto-film'() {
    const p = state.current;
    if (!p || p.busy) return;
    const publishWanted = Boolean(document.getElementById('auto-publish') && document.getElementById('auto-publish').checked);
    const platforms = (state.current.config.platforms || []).slice();
    const beforeSource = String(state.current.sourceText || '').trim();
    let sourceChanged = false;
    try {
      const sourceEl = document.getElementById('source-text');
      if (sourceEl) {
        sourceChanged = sourceEl.value.trim() !== beforeSource;
        await saveSource(true);
      }
      if (state.current.script) await saveScript(true);
    } catch (err) {
      toast(err.message, 'error');
      render();
      return;
    }
    const cur = state.current;
    cur.busy = 'auto';
    cur.progress = { stage: 'auto', percent: 4, label: cur.script ? '一键成片：整理资产与分镜' : '一键成片：解析原稿并生成剧本' };
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(cur.id)}/auto`, {
        method: 'POST',
        body: {
          regenerateScript: sourceChanged,
          publish: publishWanted && platforms.length > 0,
          platforms,
        },
      });
      toast(data.message || '一键成片已开始', 'success');
      startPoll(cur.id);
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(cur.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      toast(err.message, 'error');
      render();
    }
  },
  'add-scene'() {
    const s = state.current.script;
    if (!s) return;
    s.scenes.push({
      id: `s_${Math.random().toString(16).slice(2, 10)}`,
      title: `镜头 ${s.scenes.length + 1}`,
      narration: '',
      visual: '',
      shot: '固定机位',
      duration: 5,
    });
    render();
    toast('已添加一个空镜头，补充口播后记得保存');
  },
  'remove-scene'(el) {
    const idx = Number(el.dataset.index);
    const s = state.current.script;
    if (!s || s.scenes.length <= 1) {
      toast('至少保留一个镜头', 'error');
      return;
    }
    s.scenes.splice(idx, 1);
    render();
  },
  async 'gen-storyboard'() {
    const p = state.current;
    if (!p || !p.script) {
      toast('请先生成剧本', 'error');
      return;
    }
    try {
      await saveScript(true);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    const cur = state.current;
    cur.busy = 'storyboard';
    cur.progress = { stage: 'storyboard', percent: 30, label: '正在生成分镜卡' };
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(cur.id)}/storyboard`, { method: 'POST' });
      state.current = data.project;
      toast('分镜与画面卡已生成', 'success');
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(cur.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      toast(err.message, 'error');
    } finally {
      if (state.current) {
        state.current.busy = null;
        state.current.progress = null;
      }
      render();
    }
  },
  async 'gen-audio'() {
    const p = state.current;
    if (!p || !p.script) {
      toast('请先生成剧本', 'error');
      return;
    }
    p.busy = 'voice';
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(p.id)}/audio`, { method: 'POST' });
      state.current = data.project;
      toast('配音已生成，可在分镜卡下方试听', 'success');
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(p.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      toast(err.message, 'error');
    } finally {
      if (state.current) state.current.busy = null;
      render();
    }
  },
  async render() {
    const p = state.current;
    if (!p || !p.script) {
      toast('请先生成剧本', 'error');
      return;
    }
    try {
      p.busy = 'render';
      p.status.render = 'running';
      p.progress = { stage: 'queued', percent: 1, label: '排队中' };
      render();
      await api(`/api/projects/${encodeURIComponent(p.id)}/render`, { method: 'POST' });
      startPoll(p.id);
      toast('渲染任务已开始，可留在本页查看进度');
    } catch (err) {
      p.busy = null;
      toast(err.message, 'error');
      render();
    }
  },
  async publish() {
    const p = state.current;
    if (!p) return;
    const checked = Array.from(document.querySelectorAll('input[name="pub-platform"]:checked')).map((el) => el.value);
    if (!checked.length) {
      toast('请至少勾选一个发布平台', 'error');
      return;
    }
    p.busy = 'publish';
    render();
    try {
      const data = await api(`/api/projects/${encodeURIComponent(p.id)}/publish`, { method: 'POST', body: { platforms: checked } });
      state.current = data.project;
      const failed = data.jobs.filter((j) => j.status === 'failed').length;
      const published = data.jobs.filter((j) => j.status === 'published').length;
      const prepared = data.jobs.filter((j) => j.status === 'prepared').length;
      const parts = [];
      if (published) parts.push(`${published} 个已提交`);
      if (prepared) parts.push(`${prepared} 个发布包已生成`);
      if (failed) parts.push(`${failed} 个失败`);
      toast(`发布任务完成：${parts.join('，')}`, failed ? 'error' : 'success');
    } catch (err) {
      const fresh = await api(`/api/projects/${encodeURIComponent(p.id)}`).catch(() => null);
      if (fresh) state.current = fresh;
      toast(err.message, 'error');
    } finally {
      if (state.current) state.current.busy = null;
      render();
    }
  },
  async 'copy-job'(el) {
    const job = (state.current ? state.current.publishJobs : state.jobs) || [];
    let j = job.find((x) => x.id === el.dataset.job);
    if (!j && state.jobs) j = state.jobs.find((x) => x.id === el.dataset.job);
    if (!j) return;
    const text = `${j.title}\n\n${j.caption || ''}`;
    try {
      await navigator.clipboard.writeText(text);
      toast('标题和正文已复制');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast('标题和正文已复制');
    }
  },
  async 'refresh-jobs'() {
    try {
      await loadJobs();
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'save-settings'() {
    const get = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const patch = {
      llm: {
        baseUrl: get('set-llm-baseUrl').trim(),
        model: get('set-llm-model').trim(),
      },
      image: {
        baseUrl: get('set-image-baseUrl').trim(),
        model: get('set-image-model').trim(),
        size: get('set-image-size').trim() || '1024x1536',
      },
      video: {
        baseUrl: get('set-video-baseUrl').trim(),
        model: get('set-video-model').trim(),
        size: get('set-video-size').trim() || '720x1280',
      },
      media: {
        brand: get('set-brand').trim() || '小海豚',
        voice: get('set-voice'),
        rate: Number(get('set-rate')) || 185,
        bgm: Boolean(document.getElementById('set-bgm') && document.getElementById('set-bgm').checked),
      },
      publish: {},
    };
    const key = get('set-llm-apiKey').trim();
    if (key) patch.llm.apiKey = key;
    const imageKey = get('set-image-apiKey').trim();
    if (imageKey) patch.image.apiKey = imageKey;
    const videoKey = get('set-video-apiKey').trim();
    if (videoKey) patch.video.apiKey = videoKey;
    for (const p of (state.meta.platforms || [])) {
      patch.publish[p.id] = {
        mode: get(`set-pub-mode-${p.id}`) || 'manual',
        webhookUrl: get(`set-pub-webhook-${p.id}`).trim(),
      };
    }
    try {
      state.settings = await api('/api/settings', { method: 'PUT', body: patch });
      toast('设置已保存', 'success');
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'clear-llm-key'() {
    if (!confirm('清除已保存的 API Key？')) return;
    try {
      state.settings = await api('/api/settings', { method: 'PUT', body: { llm: { clearApiKey: true } } });
      toast('API Key 已清除');
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'clear-image-key'() {
    if (!confirm('清除已保存的生图 API Key？')) return;
    try {
      state.settings = await api('/api/settings', { method: 'PUT', body: { image: { clearApiKey: true } } });
      toast('生图 API Key 已清除');
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
  async 'clear-video-key'() {
    if (!confirm('清除已保存的视频 API Key？')) return;
    try {
      state.settings = await api('/api/settings', { method: 'PUT', body: { video: { clearApiKey: true } } });
      toast('视频 API Key 已清除');
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  },
};

app.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'close-modal' && el.classList.contains('modal-mask') && event.target !== el) return;
  const fn = actions[action];
  if (!fn) return;
  if (el.disabled) return;
  event.preventDefault();
  try {
    await fn(el, event);
  } catch (err) {
    console.error(err);
    toast(err.message || String(err), 'error');
  }
});

app.addEventListener('input', (event) => {
  const el = event.target;
  if (!el.dataset) return;
  if (el.dataset.scene !== undefined && el.dataset.field && state.current && state.current.script) {
    const scene = state.current.script.scenes[Number(el.dataset.scene)];
    if (!scene) return;
    scene[el.dataset.field] = el.dataset.field === 'duration' ? Number(el.value) || 0 : el.value;
  } else if (el.dataset.metaField && state.current && state.current.script) {
    state.current.script[el.dataset.metaField] = el.value;
  } else if (el.dataset.createField && state.create) {
    const key = el.dataset.createField;
    state.create[key] = key === 'duration' ? Number(el.value) || 45 : el.value;
  }
});

app.addEventListener('change', async (event) => {
  const el = event.target;
  if (!el.dataset) return;
  if (el.id === 'source-file' && el.files && el.files[0]) {
    const file = el.files[0];
    el.value = '';
    await uploadSourceFile(file);
    return;
  }
  if (el.dataset.createPlatform && state.create) {
    const id = el.dataset.createPlatform;
    if (el.checked) {
      if (!state.create.platforms.includes(id)) state.create.platforms.push(id);
    } else {
      state.create.platforms = state.create.platforms.filter((x) => x !== id);
    }
  }
});

/* ---------------- boot ---------------- */
async function boot() {
  try {
    const [meta, settings] = await Promise.all([api('/api/meta'), api('/api/settings')]);
    state.meta = meta;
    state.settings = settings;
    state.health = { ok: true, tools: meta.tools };
    await loadProjects();
    render();
  } catch (err) {
    app.innerHTML = `<div class="boot-error"><h1>小海豚</h1><p>${esc(err.message)}</p><p>请确认已在本机执行 <code>node server.js</code>，然后刷新本页。</p></div>`;
  }
  state.refreshTimer = setInterval(async () => {
    if (state.view !== 'dashboard' || state.create) return;
    const active = document.activeElement;
    if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return;
    if (document.querySelector('.modal-mask')) return;
    try {
      await loadProjects();
      render();
    } catch (_) {
      // keep previous render
    }
  }, 8000);
}

boot();
