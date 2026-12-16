const { clamp, estimateDuration, round1, stripFence, nowIso } = require('./utils');
const {
  localDocumentAnalysis,
  normalizeScript: normalizeAnalyzedScript,
} = require('./analyzer');

const STYLE_META = {
  反转短剧: {
    label: '反转短剧',
    desc: '强钩子 + 冲突升级 + 认知反转',
    prompt: '有剧情张力、口语化、有反转的竖屏短视频',
    accent: '#fb7185',
  },
  口播干货: {
    label: '口播干货',
    desc: '三点式结构，节奏快，观点清晰',
    prompt: '面向普通人的高密度干货口播，结构清楚、有记忆点',
    accent: '#34d399',
  },
  带货种草: {
    label: '带货种草',
    desc: '痛点切入 + 场景卖点 + 行动召唤',
    prompt: '真实自然的种草短视频，不夸大、不堆砌形容词，突出使用场景',
    accent: '#f59e0b',
  },
  品牌故事: {
    label: '品牌故事',
    desc: '情绪叙事 + 品牌理念 + 记忆金句',
    prompt: '克制、有质感的品牌叙事短片，强调理念和人的感受',
    accent: '#93c5fd',
  },
  知识科普: {
    label: '知识科普',
    desc: '问题引入 + 原理拆解 + 生活类比',
    prompt: '把复杂概念讲简单的知识科普短视频，准确、具体、有类比',
    accent: '#67e8f9',
  },
};

function beatsFor(style, topic, idea) {
  const context = idea ? `围绕「${idea.slice(0, 48)}」` : '';
  const common = {
    反转短剧: [
      {
        title: '先停一下',
        narration: `如果你还在用老办法解决${topic}，先停一下。`,
        visual: '主角盯着屏幕，眉头紧锁，手机界面上一排红色报错提示，镜头快速推近',
        shot: '快速推近',
      },
      {
        title: '问题藏在细节里',
        narration: `${context}问题往往不在你不努力，而在每天重复的动作里，悄悄漏掉了结果。`,
        visual: '俯拍桌面，便利贴和待办清单层层叠叠，一只手把其中一张翻过来，露出被忽略的关键词',
        shot: '俯拍 + 慢速横移',
      },
      {
        title: '越忙越乱',
        narration: '大多数人第一反应是加工具、加时间、加人手。结果越忙越乱，因为真正缺的不是力气，是顺序。',
        visual: '分屏画面：左边消息不断弹出，右边时间被切成碎片，节奏越来越快，最后同时停下',
        shot: '分屏 + 节奏加速',
      },
      {
        title: '真正的反转',
        narration: `真正的转折，是把${topic}当成一条流程：先定结果，再拆步骤，最后让每一步都能被检查。`,
        visual: '画面突然安静，桌面上的杂乱线条自动连接成一条清晰流程，三块发光节点依次亮起',
        shot: '由乱到整的拉远镜头',
      },
      {
        title: '跑顺一次',
        narration: '当你把流程跑顺，原来反复返工的事，会变成一次就能过的标准动作。',
        visual: '主角按下确认键，进度条顺滑走到终点，身后屏幕亮起绿色的完成状态',
        shot: '手部特写 + 推镜',
      },
      {
        title: '先改顺序',
        narration: '别再和混乱硬碰硬。先改顺序，再谈效率。关注我，下一条把完整流程拆给你看。',
        visual: '主角正对镜头，背景是极简工作台，屏幕定格在清晰的三步流程卡片上',
        shot: '固定机位 + 字幕强调',
      },
    ],
    口播干货: [
      {
        title: '只讲三点',
        narration: `关于${topic}，真正有用的只有三点。`,
        visual: '主讲人对镜头竖起三根手指，背景大字「3 个关键」，节奏干脆',
        shot: '正面中景 + 快速推近',
      },
      {
        title: '先定结果',
        narration: '第一，先定结果。别急着列步骤，先用一句话写清楚：做完之后，什么会变得不一样。',
        visual: '白板前特写，一只手写下「结果」二字，旁边画出靶心图标',
        shot: '手部特写 + 轻微横移',
      },
      {
        title: '缩短反馈',
        narration: '第二，缩短反馈。把一次大交付，拆成今天就能验证的小结果，错了也能马上改。',
        visual: '时间轴被切成小段，每一段都有一个绿色勾选标记依次亮起',
        shot: '时间轴动画 + 跟随镜头',
      },
      {
        title: '变成模板',
        narration: '第三，把动作变成模板。下一次不用重新想，直接套用，再按结果微调。',
        visual: '三张空白卡片自动填入标题、步骤、检查项，叠成一份标准模板',
        shot: '俯拍卡片 + 定格',
      },
      {
        title: '避开这个坑',
        narration: '最容易踩的坑，是同时优化所有环节。一次只改最卡的那一步，结果反而最快出现。',
        visual: '一条流程线上多个红色卡点，只有最亮的一个被放大并用工具修好',
        shot: '局部放大 + 轻推',
      },
      {
        title: '今天就开始',
        narration: `记住：结果、反馈、模板。现在就用这三步，重做一遍你的${topic}。`,
        visual: '主讲人微笑点头，身后三步清单完整出现，最后定格在「现在就做」',
        shot: '正面中景 + 收尾定格',
      },
    ],
    带货种草: [
      {
        title: '先别急着下单',
        narration: `先别急着下单，${topic}到底值不值，先看这三个细节。`,
        visual: '商品放在干净的台面上，镜头从侧面滑过，手指轻轻点了一下关键部位',
        shot: '侧滑特写 + 轻推',
      },
      {
        title: '先看使用场景',
        narration: '第一，看使用场景。别只看参数，想想你每天真正会在什么时候用到它。',
        visual: '三个生活场景快速切换：清晨出门、午后办公、夜晚收纳，商品自然出现在画面中',
        shot: '三连切 + 生活化手持',
      },
      {
        title: '再看细节',
        narration: '第二，看细节。上手顺不顺、收纳方不方便、清洁麻不麻烦，这些才决定你能不能坚持用。',
        visual: '手部演示开合、握持、擦拭三个细节，每个动作配一个简洁的图标',
        shot: '微距特写 + 连续动作',
      },
      {
        title: '最后看长期成本',
        narration: '第三，看长期成本。便宜但闲置，才是最贵的；适合你的使用频率，才叫性价比。',
        visual: '商品与「使用频率 × 使用年限」的简洁对比卡片并排出现，画面明亮',
        shot: '正面展示 + 分屏对比',
      },
      {
        title: '适合谁',
        narration: '如果你正好需要解决这个问题，它会很顺手；如果只是被种草，先放进收藏夹冷静一下。',
        visual: '主角把商品放进购物车，又拿起手机点开收藏夹，表情轻松自然',
        shot: '中景 + 跟拍',
      },
      {
        title: '按需入手',
        narration: `需要${topic}的，先收藏这份清单，按自己的场景选，别为不需要的功能多花钱。`,
        visual: '商品、清单和「按需入手」四个字同框，画面留白干净，结尾定格',
        shot: '定格收尾 + 轻微拉远',
      },
    ],
    品牌故事: [
      {
        title: '一个念头',
        narration: `每一个关于${topic}的坚持，都开始于一个很小的念头。`,
        visual: '清晨微光中的工作台，一只手推开窗户，桌上的草稿被风轻轻吹起',
        shot: '慢推 + 逆光',
      },
      {
        title: '不被看见的时刻',
        narration: '真正难的，不是被看见的那一刻，而是没人鼓掌时，你依然愿意把细节做好。',
        visual: '夜晚的工作灯下，主角反复调整一个细小部件，桌边堆着几版被否掉的草稿',
        shot: '静物特写 + 缓慢横移',
      },
      {
        title: '为什么坚持',
        narration: `因为我们相信，${topic}不该只是完成，它应该让使用它的人，感到被认真对待。`,
        visual: '用户第一次使用时露出轻松的笑，手指停在产品表面，光线温暖',
        shot: '人物近景 + 浅景深',
      },
      {
        title: '把标准藏进细节',
        narration: '那些看不见的选择，最后都会变成看得见的体验。',
        visual: '产品内部结构与成品外观叠化，细节一一对应，画面克制干净',
        shot: '叠化 + 微距',
      },
      {
        title: '继续向前',
        narration: '我们不追逐所有热闹，只把认定的事，做得再好一点。',
        visual: '主角关灯离开，窗外的城市亮起，工作台上的成品安静地反着光',
        shot: '拉远 + 延时感',
      },
      {
        title: '留下名字',
        narration: `${topic}，为认真生活的人而做。`,
        visual: '品牌名与核心产品同框，背景干净，光线从侧后方慢慢亮起',
        shot: '固定机位 + 光芒渐亮',
      },
    ],
    知识科普: [
      {
        title: '一个问题',
        narration: `${topic}到底是什么？先别背定义，我们从一个你每天都见过的现象说起。`,
        visual: '日常生活场景中的一个异常细节被放大圈出，问号简洁地浮现在画面中央',
        shot: '生活场景 + 局部放大',
      },
      {
        title: '拆开来看',
        narration: '把它拆开，其实只有三个角色：一个负责输入，一个负责处理，一个负责把结果送出去。',
        visual: '三个半透明模块依次出现，用细线连接，输入、处理、输出的图标清晰可辨',
        shot: '信息图动画 + 横移',
      },
      {
        title: '关键在连接',
        narration: '真正决定效果的，往往不是单个角色多强，而是信息在它们之间传递时，有没有失真。',
        visual: '信息小球沿着连接线滚动，中途一团噪声被过滤器拦下，最终变成清晰的数据块',
        shot: '跟随小球 + 微距',
      },
      {
        title: '生活里的类比',
        narration: '就像一家餐厅：点单、后厨、上菜。任何一环卡住，客人等到的都不是一顿好饭。',
        visual: '餐厅里点单、后厨、上菜三格分屏同时推进，一环变慢后其余两格也跟着停下',
        shot: '三格分屏 + 节奏切换',
      },
      {
        title: '一个误区',
        narration: `所以，提到${topic}时只盯着工具，就像只换餐厅的招牌，却不改后厨的流程。`,
        visual: '招牌被反复更换，但后厨的拥堵没有变化，画面用对比色突出瓶颈',
        shot: '对比分屏 + 轻推',
      },
      {
        title: '记住这一句',
        narration: `看懂结构，再看工具。${topic}的关键，永远是让每一环都更好地连接起来。`,
        visual: '整条流程完整亮起，三个模块同时运转，最后定格在一句核心总结',
        shot: '全景拉远 + 定格',
      },
    ],
  };
  return common[style] || common['反转短剧'];
}

function pickEven(items, count) {
  if (count >= items.length) return items.slice();
  if (count <= 1) return [items[0]];
  const picked = [];
  for (let i = 0; i < count; i += 1) {
    const idx = Math.round((i * (items.length - 1)) / (count - 1));
    picked.push(items[idx]);
  }
  return picked;
}

function normalizeScript(raw, project, existing = null, opts = {}) {
  return normalizeAnalyzedScript(raw, project, existing, {
    respectDurations: Boolean(existing) && !opts.isGeneration,
    ...opts,
  });
}

function localScript(project) {
  const style = STYLE_META[project.config.style] ? project.config.style : '反转短剧';
  const meta = STYLE_META[style];
  const topic = String(project.title || '这件事').replace(/[。！？!?]/g, '').slice(0, 16);
  const count = clamp(Math.round((Number(project.config.duration) || 45) / 8), 4, 6);
  const beats = pickEven(beatsFor(style, topic, project.idea), count);
  const raw = {
    title: project.title,
    logline: `用「${meta.label}」的方式讲清「${topic}」${project.idea ? `：${project.idea.slice(0, 60)}` : ''}`,
    hook: beats[0].narration,
    cta: beats[beats.length - 1].narration,
    source: 'local-template',
    rawText: '',
    scenes: beats.map((b) => ({
      ...b,
      duration: estimateDuration(b.narration),
    })),
  };
  return normalizeAnalyzedScript(raw, project, null, { source: 'local-template', rawText: '' });
}

function buildLlmPrompt(project, sourceText = '') {
  const style = STYLE_META[project.config.style] ? project.config.style : '反转短剧';
  const meta = STYLE_META[style];
  const duration = clamp(Number(project.config.duration) || 45, 15, 180);
  const source = String(sourceText || '').trim();
  const idea = String(project.idea || '').trim();
  const sceneRange = duration <= 30 ? '4-6' : duration <= 75 ? '5-8' : '6-10';
  const sourceBlock = source
    ? `【剧本文档 / 在线原稿开始】\n${source.slice(0, 12000)}\n【剧本文档结束】`
    : `【用户创作想法】\n${idea || '没有补充，请围绕标题创作一个有起承转合、可直接拍摄的短视频。'}`;
  return [
    '你是一位资深短视频总导演兼制片，负责把剧本文档或创作想法改编成可直接进入资产制作、分镜出图、逐镜视频生成和剪辑的竖屏短视频方案。',
    `创作类型：${meta.label}（${meta.prompt}）。`,
    `目标时长：约 ${duration} 秒；画幅：竖屏 9:16；发布平台：${(project.config.platforms || []).join('、')}。`,
    project.config.tone ? `语气偏好：${project.config.tone}。` : '',
    `用户标题：${project.title}`,
    project.idea ? `补充想法/硬性要求：${idea}` : '',
    '',
    sourceBlock,
    '',
    '改编要求：',
    '1. 有原稿时保留主要人物关系、关键道具、场景和核心事件，可压缩与重排，不擅自改变结局；用户补充想法优先。没有原稿时按创作想法原创。',
    `2. 拆成 ${sceneRange} 个镜头，开场 3 秒内给钩子，最后一句是自然的关注/收藏/行动引导；每镜口播 12-55 个汉字，口语连贯、不堆书面长句，适合配音。`,
    '3. 抽取出场人物（characters）、关键道具（props）、场景环境（environments）。人物名、道具名、场景名在分镜的 characterNames / propNames / environmentName 里必须和资产列表完全一致，不要凭空引用未列出的资产。',
    '4. plotBeats 给出 3-5 个剧情节点（如开场钩子/冲突升级/转折/收束）；每个镜头用 plotIndex（从 0 开始）归属一个节点，每个节点至少对应 1 个镜头。',
    '5. 每个镜头必须给出：title 小标题；narration 口播/对白；visual 可直接拍摄的画面动作与环境；shot 景别+运镜；duration 秒（2.5-30）；imagePrompt 竖屏首帧生图提示词；videoPrompt 给视频生成模型的完整提示词（人物一致性、场景、道具、动作、运镜、风格、时长，不要字幕/水印/logo）。',
    '6. 资产描述要具体可复用：人物外观/服装/年龄气质，道具材质颜色形状，场景空间布局与光线氛围。口播里不使用绝对化承诺或夸大用语。',
    '7. 只返回严格 JSON，不要 markdown，不要解释。结构如下：',
    '{"title":"作品标题","logline":"一句话梗概","hook":"第一句钩子","cta":"最后一句行动引导","characters":[{"name":"人物名","role":"主角/配角","description":"身份与性格","appearance":"年龄、发型、服装等可复用外观"}],"props":[{"name":"道具名","description":"材质颜色形状与剧情作用"}],"environments":[{"name":"场景名","description":"空间布局与细节","atmosphere":"光线与氛围"}],"plotBeats":[{"title":"节点名","summary":"节点概述"}],"scenes":[{"title":"镜头小标题","narration":"这一镜的口播/对白","visual":"画面动作与场景","shot":"景别与运镜","duration":8,"characterNames":["人物名"],"propNames":["道具名"],"environmentName":"场景名","plotIndex":0,"imagePrompt":"竖屏首帧提示词","videoPrompt":"完整视频生成提示词"}]}',
  ].filter(Boolean).join('\n');
}

async function callLlmJson(project, settings, prompt) {
  const baseUrl = String(settings.llm.baseUrl || '').replace(/\/+$/, '');
  const model = String(settings.llm.model || '').trim();
  const apiKey = String(settings.llm.apiKey || '').trim();
  if (!baseUrl || !model || !apiKey) throw new Error('LLM 配置不完整');
  const url = /\/chat\/completions$/.test(baseUrl) ? baseUrl : `${baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180000);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.72,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: '你是短视频总导演兼制片，只返回合法 JSON，不要输出 markdown、解释或多余文本。' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    throw new Error(err.name === 'AbortError' ? 'LLM 请求超时（180 秒）' : `LLM 请求失败：${err.message}`);
  }
  clearTimeout(timer);
  const rawText = await response.text();
  if (!response.ok) {
    let msg = rawText.slice(0, 500);
    try {
      const j = JSON.parse(rawText);
      msg = (j.error && (j.error.message || j.error)) || j.message || msg;
    } catch (_) {
      // keep raw text
    }
    throw new Error(`LLM 返回 ${response.status}：${String(msg).slice(0, 400)}`);
  }
  let data;
  try {
    data = JSON.parse(rawText);
  } catch (_) {
    throw new Error('LLM 响应不是合法 JSON');
  }
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new Error('LLM 响应缺少 choices[0].message.content');
  let parsed;
  try {
    parsed = JSON.parse(stripFence(content));
  } catch (_) {
    throw new Error('LLM 输出的 JSON 解析失败');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('LLM 输出的 JSON 不是对象');
  return parsed;
}

async function llmScript(project, settings) {
  const sourceText = String(project.sourceText || '').trim();
  const parsed = await callLlmJson(project, settings, buildLlmPrompt(project, sourceText));
  // 模型偶尔把结构包在 script / analysis / data 字段内，温和解包后再交给规范化器。
  const candidates = [parsed.script, parsed.analysis, parsed.data, parsed];
  const root = candidates.find((x) => x && Array.isArray(x.scenes));
  if (!root) throw new Error('LLM 输出缺少 scenes 分镜数组');
  const pickAssets = (key) => root[key] !== undefined ? root[key] : (root.assetBible && root.assetBible[key] !== undefined ? root.assetBible[key] : parsed[key]);
  const merged = {
    ...root,
    characters: pickAssets('characters'),
    props: pickAssets('props'),
    environments: pickAssets('environments'),
    plotBeats: pickAssets('plotBeats'),
  };
  return normalizeAnalyzedScript(merged, project, null, {
    source: sourceText ? 'llm-analysis' : 'llm',
    rawText: sourceText,
  });
}

async function generateScript(project, settings) {
  const hasLlm = Boolean(settings.llm && settings.llm.baseUrl && settings.llm.model && settings.llm.apiKey);
  const sourceText = String(project.sourceText || '').trim();
  if (hasLlm) {
    try {
      return await llmScript(project, settings);
    } catch (err) {
      err.message = `AI 剧本生成失败：${err.message}`;
      throw err;
    }
  }
  if (sourceText) {
    const raw = localDocumentAnalysis(project);
    if (raw) return normalizeAnalyzedScript(raw, project, null, { source: 'local-document', rawText: sourceText });
  }
  return localScript(project);
}

function buildStoryboard(project) {
  const script = project.script;
  if (!script || !Array.isArray(script.scenes) || !script.scenes.length) {
    throw Object.assign(new Error('请先生成剧本'), { status: 400 });
  }
  // 按当前资产库重新计算逐镜提示词；若提示词有变，旧的镜头视频自动失效。
  const stripped = {
    ...script,
    scenes: script.scenes.map((scene) => ({
      ...scene,
      imagePrompt: '',
      videoPrompt: '',
    })),
  };
  const refreshed = normalizeAnalyzedScript(stripped, project, script, {
    respectDurations: true,
    keepIds: true,
    rawText: script.rawText || '',
    source: script.source || 'manual',
    refreshPrompts: true,
    keepVideoOnPromptChange: false,
  });
  const scenes = refreshed.scenes.map((scene, index) => ({
    ...scene,
    index: index + 1,
    subtitleChunks: splitSubtitles(scene.narration),
  }));
  return {
    ...refreshed,
    scenes,
    totalDuration: round1(scenes.reduce((sum, s) => sum + (Number(s.duration) || 5), 0)),
    storyboardAt: nowIso(),
  };
}

function splitSubtitles(text, maxLen = 18) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const parts = clean.split(/(?<=[，。！？；：,.!?;:])/).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let cur = '';
  for (const part of parts) {
    if ((cur + part).length <= maxLen) {
      cur += part;
    } else {
      if (cur) chunks.push(cur);
      if (part.length <= maxLen) {
        cur = part;
      } else {
        for (let i = 0; i < part.length; i += maxLen) chunks.push(part.slice(i, i + maxLen));
        cur = '';
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [clean];
}

module.exports = {
  STYLE_META,
  buildStoryboard,
  buildLlmPrompt,
  generateScript,
  localScript,
  llmScript,
  normalizeScript,
  splitSubtitles,
};
