/**
 * 剧本解析：把原稿 / AI 输出规范化为「人物 / 道具 / 场景资产库 + 剧情节点 + 分镜提示词」。
 * 无第三方依赖；本地规则解析与 LLM 结构化输出共用同一套规范化入口。
 */
const crypto = require('crypto');
const { clamp, round1, estimateDuration, nowIso, randomId } = require('./utils');

const STYLE_ENV_DEFAULT = {
  反转短剧: { name: '日常主场景', description: '贴近生活的室内或街头环境，有明确的日常细节和光线层次', atmosphere: '自然光，轻微冷暖对比，真实感' },
  口播干货: { name: '简洁工作台', description: '干净的书桌或讲解背景，留白充足，画面不抢口播', atmosphere: '柔和主光，干净明亮' },
  带货种草: { name: '真实使用场景', description: '产品实际被使用的家居或日常空间，环境整洁自然', atmosphere: '温暖自然光，生活化' },
  品牌故事: { name: '品牌工作空间', description: '有质感的桌面与工作场景，细节克制，体现认真与坚持', atmosphere: '侧逆光，温暖克制，电影感' },
  知识科普: { name: '简洁讲解场景', description: '浅色背景与清晰图例空间，便于展示结构和类比信息', atmosphere: '均匀柔光，清晰明快' },
};

const CHINESE_ROLES = ['主角', '男主', '女主角', '女主', '配角', '反派', '闺蜜', '兄弟', '老板', '店员', '医生', '警察', '老师', '学生', '孩子', '女孩', '男孩', '老人', '母亲', '父亲', '妻子', '丈夫'];
const STOP_CHARS = '的了是在有和与就都而及着把被让给向从到这那个们你我他她它又也很太更最还再只才已不没无非未可要会能应将对于以为所其之此因但并或然虽却则即';
const STOP_WORDS = new Set([
  '然后', '但是', '因为', '所以', '这时', '此时', '突然', '于是', '只见', '只是', '还是', '就是', '不是', '可以', '已经',
  '开始', '继续', '大家', '我们', '你们', '他们', '她们', '自己', '对方', '画面', '镜头', '旁白', '时间', '地点', '场景',
  '故事', '剧本', '原稿', '内容', '一个', '这个', '那个', '什么', '怎么', '为什么', '没有', '如果', '最后', '同时', '终于',
  '准备', '似乎', '仿佛', '忽然', '立刻', '马上', '慢慢', '轻轻', '缓缓', '重新', '离开', '回来', '里面', '外面', '前面',
  '后面', '左边', '右边', '上面', '下面', '声音', '眼神', '心里', '手中', '脸上', '身上', '面前', '身后', '旁边', '中间',
]);

const ROLE_WORDS = ['主讲人', '主角', '男主', '女主', '反派', '闺蜜', '老板', '店员', '医生', '警察', '老师', '孩子', '女孩', '男孩', '老人'];

const PROP_DICT = {
  手机: '随身通讯工具，屏幕信息是常见剧情线索',
  电脑: '办公或创作设备，屏幕内容承担信息展示',
  笔记本: '记录文字与关键线索的纸本',
  日记本: '写满过去记录的私人物品，适合特写',
  照片: '承载回忆或证据的纸质照片',
  相机: '记录画面的设备，可制造观察者视角',
  钥匙: '门禁或归属象征，常作为转折道具',
  雨伞: '雨天场景道具，可表现人物状态',
  咖啡: '日常饮品，适合办公室或对话场景',
  茶杯: '桌面对话道具，适合手部特写',
  水杯: '日常随身物件，可承接人物动作',
  行李箱: '出行或离开的象征，可制造空间转换',
  信封: '封装信件或文件，适合拆封特写',
  戒指: '具有纪念意义的小物件，适合微距特写',
  项链: '随身佩戴物，可作为身份或记忆线索',
  手表: '提示时间与节奏的佩戴物',
  耳机: '通勤或独处场景的常见物件',
  合同: '职场剧情中的关键文件',
  文件: '打印材料或档案，承载关键信息',
  文件夹: '整理资料的办公道具',
  便签: '写有提醒或线索的小纸片',
  白板: '展示流程、观点与图解的办公道具',
  流程卡: '写有关键步骤的卡片，适合知识类画面',
  购物车: '消费决策场景道具',
  商品: '需要展示卖点与使用方式的主角物品',
  包包: '随身携带的个人物件，可承接取物动作',
  药: '与健康或照护相关的剧情道具',
  信: '承载信息与情绪的纸质信件',
  花: '表达心意的礼物或场面点缀',
  蛋糕: '庆祝或纪念场景道具',
  礼物: '表达心意的包装物',
  车票: '出行与离别的线索道具',
  红包: '节日或人情场景道具',
  账单: '与消费、压力相关的单据',
  闹钟: '提示时间与清晨场景的道具',
  书: '阅读、学习或知识场景的书籍',
  笔: '书写或标记用的笔',
};

const ENV_DICT = {
  工作台: { keys: ['工作台', '书桌', '办公桌', '电脑桌', '桌面'], description: '整理过的工作台面，屏幕、纸张与工具形成有序的生活质感', atmosphere: '柔和台灯与侧窗自然光' },
  办公室: { keys: ['办公室', '工位', '办公区', '公司', '会议室'], description: '现代办公室或会议室，桌面整洁，背景有玻璃或百叶窗', atmosphere: '偏冷日光，干净通勤质感' },
  咖啡馆: { keys: ['咖啡馆', '咖啡店', '咖啡厅', '吧台'], description: '安静的街角咖啡馆，木质桌面与暖色灯牌，背景轻微虚化', atmosphere: '午后暖光，松弛安静' },
  街道: { keys: ['街道', '街头', '马路', '路边', '巷子', '十字路口', '街角'], description: '真实城市街道，来往行人与店铺灯牌构成层次', atmosphere: '清晨或傍晚自然光，轻微景深' },
  家: { keys: ['客厅', '卧室', '厨房', '阳台', '家中', '家里', '房间', '出租屋'], description: '有人居住痕迹的家居空间，生活物件自然摆放', atmosphere: '窗边自然光，温暖生活感' },
  校园: { keys: ['教室', '学校', '校园', '操场', '图书馆', '宿舍'], description: '校园空间，教室或走廊干净明亮，带有青春生活气息', atmosphere: '白天柔和自然光' },
  地铁: { keys: ['地铁', '公交', '车站', '站台', '车厢'], description: '通勤车厢或站台，灯光均匀，背景有线路指示与行人', atmosphere: '冷白灯光，通勤节奏' },
  餐厅: { keys: ['餐厅', '饭店', '食堂', '小吃店', '火锅店'], description: '热闹或安静的用餐空间，桌面餐具与暖色灯光清晰', atmosphere: '暖色餐饮灯光' },
  商场: { keys: ['商场', '超市', '便利店', '店铺'], description: '明亮的商业空间，货架或橱窗形成纵深感', atmosphere: '高亮商业灯光' },
  医院: { keys: ['医院', '病房', '诊所', '急诊'], description: '整洁安静的医疗空间，白色与浅蓝为主', atmosphere: '冷白柔光，克制安静' },
  车内: { keys: ['车内', '车里', '驾驶座', '副驾驶', '后座'], description: '车内视角，挡风玻璃外有流动街景，座椅与中控细节清晰', atmosphere: '车窗自然光与仪表盘微光' },
  天台: { keys: ['天台', '楼顶', '屋顶'], description: '城市楼顶天台，远处天际线开阔，风吹动衣角', atmosphere: '黄昏或夜景城市光' },
  公园: { keys: ['公园', '花园', '广场', '草地'], description: '开阔的户外绿地，树影与长椅构成生活层次', atmosphere: '晴天自然光或傍晚暖光' },
  森林: { keys: ['森林', '树林', '丛林', '山林'], description: '树木茂密的自然环境，光束穿过枝叶形成纵深', atmosphere: '斑驳自然光，空气感' },
  海边: { keys: ['海边', '海滩', '沙滩', '大海', '海岸'], description: '开阔海岸线，浪花与天空构成大面积留白', atmosphere: '日落暖光或清晨冷调' },
  夜景城市: { keys: ['城市夜景', '霓虹', '夜景', '城市灯光'], description: '霓虹与楼宇灯火交叠的现代城市夜景', atmosphere: '蓝调时刻，霓虹冷暖对比' },
  仓库: { keys: ['仓库', '地下室', '储物间'], description: '堆满箱件的室内仓库，顶灯形成局部的光区', atmosphere: '昏暗顶光，尘埃感' },
  实验室: { keys: ['实验室', '研究所', '工作室'], description: '设备齐全的实验室或工作室，台面整洁，仪器有秩序', atmosphere: '冷白主光，专业质感' },
  酒店: { keys: ['酒店', '宾馆', '民宿'], description: '酒店房间或走廊，布置整洁，灯光柔和', atmosphere: '暖色室内灯' },
};

const KIND_META = {
  character: { prefix: 'ch', label: '人物资产' },
  prop: { prefix: 'pr', label: '道具资产' },
  environment: { prefix: 'env', label: '场景资产' },
};

const CAMERA_SHOTS = [
  '中景 · 缓慢推近',
  '近景 · 轻微横移',
  '全景 · 固定机位',
  '特写 · 慢速推近',
  '中近景 · 侧向跟拍',
  '俯拍 · 轻微拉远',
];

function clean(value, max = 200) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function cleanLine(value, max = 120) {
  return clean(value, max).replace(/\s*\n\s*/g, ' ');
}

function normalizeName(value) {
  return clean(value, 32)
    .replace(/^[《「“"'《【\[（(]+|[》」”"'》】\]）)。！？，、；：.!?,;:]+$/g, '')
    .replace(/^[-·•\s]+|[-·•\s]+$/g, '');
}

function normalizePropName(value) {
  const n = normalizeName(value)
    .replace(/^(?:一|两|几|某)?(?:本|把|个|只|件|张|台|部|套|份|顶|双|根|支|瓶|盒|包|块|副|条|盏|枚|串|封|杯|束|辆|座|间|栋|处)/, '');
  return normalizeName(n);
}

function normalizeEnvName(value) {
  let n = normalizeName(value)
    .replace(/^(?:深夜|清晨|凌晨|傍晚|黄昏|夜晚|晚上|白天|早上|午后|午夜|室内|室外|内景|外景)\s*(?:的)?/, '')
    .replace(/^(?:日|夜|晨|昏)\s*(?:内景|外景|内|外)?\s*/, '');
  n = normalizeName(n).replace(/^(?:的)/, '');
  return n.slice(0, 16);
}

function assetId(kind, name) {
  const prefix = (KIND_META[kind] && KIND_META[kind].prefix) || 'as';
  const hash = crypto.createHash('sha1').update(`${kind}:${String(name || '').toLowerCase()}`).digest('hex').slice(0, 8);
  return `${prefix}_${hash}`;
}

function styleLabel(project) {
  return (project.config && project.config.style) || '反转短剧';
}

function toList(value) {
  return Array.isArray(value) ? value : (value === undefined || value === null ? [] : [value]);
}

function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  return undefined;
}

function namesFromValue(value) {
  return toList(value)
    .map((v) => (typeof v === 'string' ? v : pick(v, ['name', '名称', 'title', '角色名', '人物'])))
    .map(normalizeName)
    .filter(Boolean);
}

function existsName(list, name) {
  const key = name.toLowerCase();
  return list.some((x) => x.name.toLowerCase() === key);
}

/* ------------------------------------------------------------------ */
/* 资产库规范化                                                        */
/* ------------------------------------------------------------------ */

function defaultPrompt(kind, item, project) {
  const style = styleLabel(project);
  const env = project.config && project.config.tone ? `语气偏好：${project.config.tone}。` : '';
  if (kind === 'character') {
    return `${style}人物设定参考图：${item.name}，${item.role}。${item.description || ''} ${item.appearance || ''}。单人正面半身，五官、发型和服装清晰，背景干净，保持后续镜头人物一致性，无文字、无水印。${env}`;
  }
  if (kind === 'prop') {
    return `${style}道具设定参考图：${item.name}。${item.description || ''}。单独摆放，形状、材质和颜色清晰，干净背景，柔和棚拍光，无文字、无水印。`;
  }
  return `${style}场景设定参考图：${item.name}。${item.description || ''}。${item.atmosphere || ''}。竖屏 9:16 环境空镜，空间纵深清楚，光线自然，无人物、无文字、无水印。`;
}

function normalizeAssetList(kind, rawList, project, existingList = null) {
  const max = kind === 'character' ? 12 : kind === 'prop' ? 16 : 10;
  const existingByKey = new Map();
  for (const old of toList(existingList)) {
    if (old && old.name) existingByKey.set(old.name.toLowerCase(), old);
  }
  const out = [];
  const seen = new Set();
  for (const rawItem of toList(rawList)) {
    let name = '';
    let src = {};
    if (typeof rawItem === 'string') {
      name = normalizeName(rawItem);
    } else if (rawItem && typeof rawItem === 'object') {
      src = rawItem;
      name = normalizeName(pick(rawItem, ['name', '名称', 'title', '角色', '人物', '道具', '场景']));
    }
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const old = existingByKey.get(key) || null;
    if (kind === 'character') {
      const role = cleanLine(pick(src, ['role', '定位', '身份', 'type']) || (old && old.role) || '配角', 20) || '配角';
      const description = clean(pick(src, ['description', 'desc', '描述', '人物小传', '设定']) || (old && old.description) || `原稿中的${role}，人物性格与行为需在画面中保持一致`, 260);
      const appearance = clean(pick(src, ['appearance', '外貌', '外形', '外观', 'look']) || (old && old.appearance) || description, 220);
      const item = { id: assetId(kind, name), kind, name, role, description, appearance };
      item.prompt = clean(pick(src, ['prompt', 'imagePrompt', '生图提示词']) || (old && old.prompt) || defaultPrompt(kind, item, project), 700);
      if (old && old.image) item.image = old.image;
      out.push(item);
    } else if (kind === 'prop') {
      const description = clean(pick(src, ['description', 'desc', '描述', '作用', '设定']) || (old && old.description) || `剧情中的关键道具「${name}」`, 240);
      const item = { id: assetId(kind, name), kind, name, description };
      item.prompt = clean(pick(src, ['prompt', 'imagePrompt', '生图提示词']) || (old && old.prompt) || defaultPrompt(kind, item, project), 620);
      if (old && old.image) item.image = old.image;
      out.push(item);
    } else {
      const description = clean(pick(src, ['description', 'desc', '描述', '环境', '设定']) || (old && old.description) || `${name}，空间与光线保持统一`, 260);
      const atmosphere = clean(pick(src, ['atmosphere', '氛围', '光线', 'mood']) || (old && old.atmosphere) || '自然光，光线层次清楚', 120);
      const item = { id: assetId(kind, name), kind, name, description, atmosphere };
      item.prompt = clean(pick(src, ['prompt', 'imagePrompt', '生图提示词']) || (old && old.prompt) || defaultPrompt(kind, item, project), 700);
      if (old && old.image) item.image = old.image;
      out.push(item);
    }
    if (out.length >= max) break;
  }
  return out;
}

function normalizePlotBeats(rawList, existingList = null) {
  const out = [];
  const seen = new Set();
  for (const rawItem of toList(rawList)) {
    const src = typeof rawItem === 'string' ? { title: rawItem } : (rawItem || {});
    const title = cleanLine(pick(src, ['title', 'name', '标题', '名称', '阶段']) || '', 40);
    const summary = clean(pick(src, ['summary', 'description', 'desc', '概述', '内容']) || '', 220);
    if (!title && !summary) continue;
    const key = `${title}|${summary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const old = toList(existingList)[out.length];
    out.push({
      id: (old && old.id) || `pt_${crypto.createHash('sha1').update(`${out.length}:${title}:${summary}`).digest('hex').slice(0, 8)}`,
      index: out.length,
      title: title || `剧情节点 ${out.length + 1}`,
      summary: summary || title,
      shotIds: [],
    });
    if (out.length >= 12) break;
  }
  return out;
}

function buildPlotBeats(scenes, existingList = null) {
  const count = scenes.length;
  if (!count) return [];
  const n = count >= 8 ? 4 : count >= 5 ? 3 : Math.max(1, Math.min(2, count));
  const labels = n === 1
    ? ['完整剧情']
    : n === 2
      ? ['开场', '收束']
      : n === 3
        ? ['起 · 开场钩子', '承 · 推进冲突', '转合 · 落点']
        : ['起 · 开场钩子', '承 · 推进冲突', '转 · 关键转折', '合 · 情绪落点'];
  const oldList = toList(existingList);
  const out = [];
  for (let b = 0; b < n; b += 1) {
    const start = Math.floor((b * count) / n);
    const end = Math.max(start + 1, Math.floor(((b + 1) * count) / n));
    const slice = scenes.slice(start, Math.min(count, end));
    const old = oldList[b];
    out.push({
      id: (old && old.id) || `pt_${crypto.createHash('sha1').update(`${b}:${labels[b]}:${slice[0].id}`).digest('hex').slice(0, 8)}`,
      index: b,
      title: labels[b],
      summary: cleanLine(slice.map((s) => s.title || s.narration).join(' → '), 160),
      shotIds: [],
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 本地原稿解析                                                        */
/* ------------------------------------------------------------------ */

function findCharactersInText(text) {
  const source = String(text || '');
  const counts = new Map();
  const add = (name) => {
    const n = normalizeName(name);
    if (n.length < 2 || n.length > 4 || STOP_WORDS.has(n)) return;
    if (CHINESE_ROLES.includes(n)) {
      counts.set(n, (counts.get(n) || 0) + 2);
      return;
    }
    if ([...n].some((ch) => STOP_CHARS.includes(ch))) return;
    counts.set(n, (counts.get(n) || 0) + 1);
  };
  const explicit = /^(?:人物|角色|主角|配角|男主|女主)[：:]\s*(.+)$/gm;
  let m;
  while ((m = explicit.exec(source))) {
    for (const part of m[1].split(/[、,，;；/]/)) {
      const first = part.trim().split(/[（(：:\s]/)[0];
      add(first);
    }
  }
  const action = /([\u4e00-\u9fa5]{2,4})(?=(?:低声说|轻声说|笑着说|冷声道|开口道|说道|问道|喊道|笑道|哭道|回答|说[：:，,。！？]|问[：:])|(?:拿起|推开|转身|低头|抬头|看着|望着|盯着|走进|走出|坐在|站在|打开|关上|放下|递|接过|捡起|握住|穿上|戴上|奔向|跑向|冲向|指着|拍了拍|敲了敲))|([\u4e00-\u9fa5]{2,4})(?=(?:说|问|喊|道|笑|哭|看|望|盯|听|想|拿|推|走|跑|站|坐|转身|低头|抬头|打开|关上|拿起|放下|递|接|指|触|穿|戴|捡|握|捏|敲|按)[：:，,。！？!?\s])/g;
  while ((m = action.exec(source))) {
    add(m[1] || m[2]);
  }
  for (const role of ROLE_WORDS) {
    if (source.includes(role)) counts.set(role, (counts.get(role) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));
}

function contextFor(source, keyword) {
  const idx = source.indexOf(keyword);
  if (idx < 0) return '';
  const start = Math.max(0, idx - 20);
  const end = Math.min(source.length, idx + keyword.length + 48);
  return cleanLine(source.slice(start, end).replace(/\s+/g, ' '), 100);
}

function findPropsInText(text) {
  const source = String(text || '');
  const explicit = new Map();
  const explicitRe = /^(?:道具|物件|关键物品)[：:]\s*(.+)$/gm;
  let m;
  while ((m = explicitRe.exec(source))) {
    for (const part of m[1].replace(/[。.!！?？]+$/g, '').split(/[、,，;；/]/)) {
      const name = normalizePropName(part.split(/[（(：:\s]/)[0]);
      if (name) explicit.set(name, 6);
    }
  }
  if (explicit.size) {
    return Array.from(explicit.entries())
      .slice(0, 8)
      .map(([name, count]) => ({ name, description: `剧情明确列出的关键道具「${name}」`, count }));
  }
  const found = [];
  for (const [name, desc] of Object.entries(PROP_DICT)) {
    const idx = source.indexOf(name);
    if (idx < 0) continue;
    let count = 0;
    for (let pos = 0; (pos = source.indexOf(name, pos)) >= 0; pos += name.length) count += 1;
    found.push({ name, description: desc, count: count + (explicit.get(name) || 0) });
  }
  return found.sort((a, b) => b.count - a.count).slice(0, 8);
}

const ENV_SLOT_TOKENS = new Set(['日', '夜', '晨', '昏', '清晨', '凌晨', '傍晚', '白天', '晚上', '深夜', '午夜', '午后', '内', '外', '内景', '外景', '场景']);

function findEnvironmentHeadings(source) {
  const headings = [];
  const add = (raw) => {
    const name = normalizeEnvName(raw);
    if (name && name.length >= 2 && !ENV_SLOT_TOKENS.has(name)) headings.push(name);
  };
  for (const original of String(source || '').split(/\n+/)) {
    const line = cleanLine(original, 120);
    if (!line) continue;
    const list = /^(?:场景|地点|环境|空间)[：:]\s*(.+)$/.exec(line);
    if (list) {
      for (const part of list[1].replace(/[。.!！?？]+$/g, '').split(/[、,，;；/]/)) {
        add(part.split(/[（(：:]/)[0]);
      }
      continue;
    }
    const slug = /^(?:第[一二三四五六七八九十0-9]+场|内景|外景)(?:[：:\s]+(.+))?$/.exec(line);
    if (slug && slug[1]) {
      const tokens = cleanLine(slug[1], 80).split(/\s+/).filter(Boolean);
      const envTokens = tokens.filter((x) => !ENV_SLOT_TOKENS.has(normalizeEnvName(x)) && normalizeEnvName(x).length >= 2);
      for (const token of envTokens) add(token);
    }
  }
  return Array.from(new Set(headings)).slice(0, 4);
}

function findEnvironmentsInText(text, project) {
  const source = String(text || '');
  const list = [];
  const headings = findEnvironmentHeadings(source);
  if (headings.length) {
    for (const heading of headings) {
      const matched = Object.entries(ENV_DICT).find(([, info]) => info.keys.some((key) => heading.includes(key) || key.includes(heading)));
      list.push(matched
        ? { name: heading, description: matched[1].description, atmosphere: matched[1].atmosphere, count: 5 }
        : { name: heading, description: `原稿中的场景「${heading}」，空间与光线保持统一`, atmosphere: '自然光，真实生活质感', count: 5 });
    }
  } else {
    for (const [name, info] of Object.entries(ENV_DICT)) {
      let count = 0;
      for (const key of info.keys) {
        let pos = 0;
        while ((pos = source.indexOf(key, pos)) >= 0) {
          count += 1;
          pos += key.length;
        }
      }
      if (count > 0) list.push({ name, description: info.description, atmosphere: info.atmosphere, count });
    }
  }
  if (!list.length) {
    const fallback = STYLE_ENV_DEFAULT[styleLabel(project || {})] || STYLE_ENV_DEFAULT['反转短剧'];
    list.push({ ...fallback, count: 1 });
  }
  return list.sort((a, b) => b.count - a.count).slice(0, 5);
}

function buildLocalBible(project, corpus, existingBible = null) {
  const text = String(corpus || '');
  const prev = existingBible || {};
  const rawCharacters = findCharactersInText(text).map(({ name, count }, i) => {
    if (name === '主角' || CHINESE_ROLES.includes(name) || i === 0) {
      const role = name === '主角' || name === '主讲人' ? '主角' : (CHINESE_ROLES.includes(name) ? name : '主角');
      return { name, role, description: `${role}「${name}」，是剧情行动与情绪的主要承载者`, appearance: `与${role}身份一致的自然造型，服装简洁有辨识度` };
    }
    const context = contextFor(text, name);
    return { name, role: '配角', description: context ? `原稿人物线索：${context}` : '推动剧情发展的配角', appearance: '日常自然造型，与主角形成区分' };
  });
  if (rawCharacters.length > 1 && rawCharacters[0].role !== '主角' && !CHINESE_ROLES.includes(rawCharacters[0].name)) {
    rawCharacters[0].role = '主角';
  }
  const rawProps = findPropsInText(text).map(({ name, description }) => ({ name, description }));
  const rawEnvs = findEnvironmentsInText(text, project).map(({ name, description, atmosphere }) => ({ name, description, atmosphere }));
  return {
    characters: normalizeAssetList('character', rawCharacters, project, prev.characters),
    props: normalizeAssetList('prop', rawProps, project, prev.props),
    environments: normalizeAssetList('environment', rawEnvs, project, prev.environments),
    plotBeats: [],
  };
}

/* ------------------------------------------------------------------ */
/* 文本 → 镜头                                                         */
/* ------------------------------------------------------------------ */

function cleanBodyLines(source, title = '') {
  const wantedTitle = normalizeName(title);
  return String(source || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^(?:标题|剧名|片名|人物|角色|道具|物件|关键物品|场景|地点|环境|空间|时间|内景|外景|第[一二三四五六七八九十0-9]+(?:场|集|幕))[：:\s]/.test(line))
    .filter((line) => !/^(?:第[一二三四五六七八九十0-9]+场|内景|外景)(?:[：:\s]|$)/.test(line))
    .filter((line) => !/^《[^》]{1,40}》$/.test(line))
    .filter((line) => !/^\d{1,2}[:：]\d{2}(?:\s*[-—~]\s*\d{1,2}[:：]\d{2})?$/.test(line))
    .filter((line) => !wantedTitle || normalizeName(line) !== wantedTitle);
}

function extractTitleFromSource(source, project = {}) {
  const lines = String(source || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
  for (const line of lines) {
    const m = /^(?:标题|剧名|片名)[：:]\s*(.+)$/.exec(line);
    if (m) return normalizeName(m[1]).slice(0, 60) || project.title || '未命名视频';
  }
  const first = lines.find((line) => !/^(?:人物|角色|道具|物件|场景|地点|环境|空间|时间|内景|外景|第[一二三四五六七八九十0-9]+(?:场|集|幕))/ .test(line));
  if (first && first.length <= 24 && !/[。！？!?：:，,]/.test(first) && !/^(剧本|分镜|正文)/.test(first)) {
    return normalizeName(first).slice(0, 60) || project.title || '未命名视频';
  }
  return project.title || '未命名视频';
}

function splitIntoSegments(source) {
  const title = extractTitleFromSource(source);
  const body = cleanBodyLines(source, title).join('\n').slice(0, 1800);
  if (!body.trim()) return [];
  let parts = body
    .split(/(?<=[。！？!?；;])|\n+/)
    .map((s) => cleanLine(s, 240))
    .filter(Boolean);
  A: {
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i].length > 54) {
        const split = parts[i].split(/(?<=[，,：:])/).map((s) => s.trim()).filter(Boolean);
        if (split.length > 1) {
          parts.splice(i, 1, ...split);
          i -= 1;
        }
      }
    }
    break A;
  }
  const merged = [];
  for (const part of parts) {
    if (merged.length && (merged[merged.length - 1].length < 8 || part.length < 8)) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${part}`;
    } else {
      merged.push(part);
    }
  }
  if (merged.length < 4 && body.replace(/\s/g, '').length > 48) {
    const chunks = [];
    const chars = Array.from(body.replace(/\s+/g, ''));
    for (let i = 0; i < chars.length; i += 32) chunks.push(chars.slice(i, i + 32).join(''));
    if (chunks.length > merged.length) return chunks.slice(0, 10);
  }
  return merged.slice(0, 40);
}

function groupEven(items, count) {
  const out = [];
  const n = Math.min(count, items.length);
  for (let i = 0; i < n; i += 1) {
    const start = Math.floor((i * items.length) / n);
    const end = Math.floor(((i + 1) * items.length) / n);
    out.push(items.slice(start, Math.max(start + 1, end)));
  }
  return out;
}

function localDocumentAnalysis(project) {
  const source = String(project.sourceText || '').trim();
  if (!source) return null;
  const segments = splitIntoSegments(source);
  if (!segments.length) return null;
  const bible = buildLocalBible(project, source, null);
  const target = clamp(Number(project.config.duration) || 45, 15, 180);
  const wanted = clamp(Math.round(target / 7), 4, 10);
  const groups = segments.length <= wanted ? segments.map((s) => [s]) : groupEven(segments, wanted);
  const scenes = groups.map((group, i) => {
    const narration = cleanLine(group.join(''), 150);
    const spoken = narration.replace(/^[\u4e00-\u9fa5A-Za-z0-9]{2,5}[：:]\s*/, '').replace(/^[：:，,。.\s"'“”]+/, '');
    const title = spoken.slice(0, 14) || `镜头 ${i + 1}`;
    const characterNames = bible.characters.filter((c) => narration.includes(c.name)).map((c) => c.name);
    const propNames = bible.props.filter((p) => narration.includes(p.name)).map((p) => p.name);
    const env = bible.environments.find((e) => narration.includes(e.name)
      || ((ENV_DICT[e.name] && ENV_DICT[e.name].keys) || []).some((key) => narration.includes(key)))
      || bible.environments[Math.min(bible.environments.length - 1, Math.floor((i * bible.environments.length) / Math.max(1, groups.length)))];
    const visual = [
      env ? `场景为${env.name}` : '',
      characterNames.length ? `${characterNames.join('、')}出镜，动作与表情对应口播情绪` : '以环境和物件细节作为空镜交代',
      propNames.length ? `突出道具${propNames.join('、')}` : '',
    ].filter(Boolean).join('；') + `。画面内容：${narration.slice(0, 90)}`;
    return {
      title,
      narration,
      visual,
      shot: CAMERA_SHOTS[i % CAMERA_SHOTS.length],
      duration: 0,
      characterNames,
      propNames,
      environmentName: env ? env.name : '',
      plotIndex: i,
    };
  });
  if (!scenes.length) return null;
  const title = extractTitleFromSource(source, project);
  const logline = cleanLine(segments.slice(0, 2).join(''), 120);
  return {
    title,
    logline,
    hook: scenes[0].narration.slice(0, 100),
    cta: scenes[scenes.length - 1].narration.slice(-100),
    scenes,
    assetBible: bible,
    source: 'local-document',
    rawText: source,
  };
}

/* ------------------------------------------------------------------ */
/* 分镜提示词                                                          */
/* ------------------------------------------------------------------ */

function assetMaps(bible) {
  const byId = new Map();
  const byName = new Map();
  for (const kind of ['characters', 'props', 'environments']) {
    for (const item of toList(bible[kind])) {
      byId.set(item.id, item);
      byName.set(item.name.toLowerCase(), item);
    }
  }
  return { byId, byName };
}

function ensureAsset(list, kind, name, project, fallbackRole = '') {
  const n = normalizeName(name);
  if (!n) return null;
  const found = list.find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (found) return found;
  const raw = kind === 'environment'
    ? { name: n, description: `原稿中的场景「${n}」`, atmosphere: '自然光' }
    : kind === 'prop'
      ? { name: n, description: `剧情中的道具「${n}」` }
      : { name: n, role: fallbackRole || '配角', description: `剧情人物「${n}」`, appearance: '自然造型，与角色身份一致' };
  const item = normalizeAssetList(kind, [raw], project, null)[0];
  if (item) list.push(item);
  return item || null;
}

function pickProvidedAssetIds(value, list) {
  const ids = [];
  for (const raw of toList(value)) {
    const name = typeof raw === 'string' ? normalizeName(raw) : normalizeName(pick(raw, ['name', 'title']));
    const found = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (found && !ids.includes(found.id)) ids.push(found.id);
  }
  return ids;
}

function decorateScene(scene, bible, project, options = {}) {
  const maps = assetMaps(bible);
  const chars = scene.characterIds.map((id) => maps.byId.get(id)).filter(Boolean);
  const props = scene.propIds.map((id) => maps.byId.get(id)).filter(Boolean);
  const env = maps.byId.get(scene.environmentId) || null;
  const style = styleLabel(project);
  scene.characterNames = chars.map((x) => x.name);
  scene.propNames = props.map((x) => x.name);
  scene.environmentName = env ? env.name : '';

  const rawImage = clean(options.providedImagePrompt || '', 900);
  const rawVideo = clean(options.providedVideoPrompt || '', 1400);
  if (options.keepPrompts && scene.imagePrompt && scene.videoPrompt) {
    // 保持原件，仅补齐缺失的资产名。
    return scene;
  }
  if (rawImage) {
    scene.imagePrompt = rawImage;
  } else {
    const pieces = [
      `竖屏 9:16，${style}风格。`,
      env ? `场景：${env.name}（${env.description}${env.atmosphere ? `，${env.atmosphere}` : ''}）。` : '',
      chars.length
        ? `人物：${chars.map((c) => `${c.name}（${c.role}；${c.appearance || c.description}）`).join('；')}。`
        : '',
      props.length ? `道具：${props.map((p) => `${p.name}（${p.description}）`).join('；')}。` : '',
      `画面：${scene.visual}。`,
      `景别与运镜：${scene.shot}。`,
      '主体明确，电影感光线，高对比，构图干净，无文字、无水印。',
    ];
    scene.imagePrompt = clean(pieces.filter(Boolean).join(''), 950);
  }
  if (rawVideo) {
    scene.videoPrompt = rawVideo;
  } else {
    const pieces = [
      `【镜头 ${String(scene.__order || 1).padStart(2, '0')}】竖屏 9:16，约 ${scene.duration} 秒，${style}风格。`,
      env ? `场景：${env.name}（${env.description}${env.atmosphere ? `，${env.atmosphere}` : ''}）。` : '',
      chars.length
        ? `人物：${chars.map((c) => `${c.name}（${c.role}；${c.appearance || c.description}）`).join('；')}。`
        : '',
      props.length ? `道具：${props.map((p) => `${p.name}（${p.description}）`).join('；')}。` : '',
      `景别与运镜：${scene.shot}。`,
      `画面动作：${scene.visual}。`,
      `口播/对白：「${scene.narration}」。`,
      '要求：同一人物面部、发型与服装一致，道具形状一致；从首帧自然运动，镜头连贯，光线稳定，电影感，无字幕、无水印、无 logo。',
    ];
    scene.videoPrompt = clean(pieces.filter(Boolean).join(''), 1450);
  }
  return scene;
}

/* ------------------------------------------------------------------ */
/* 主规范化入口                                                        */
/* ------------------------------------------------------------------ */

function normalizeScript(rawInput, project, existing = null, opts = {}) {
  const raw = rawInput || {};
  const style = styleLabel(project);
  const target = clamp(Number(project.config.duration) || 45, 15, 180);
  const inputScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  if (!inputScenes.length) throw Object.assign(new Error('剧本缺少分镜内容'), { status: 400 });

  const rawBible = raw.assetBible || {};
  const rawChars = rawBible.characters !== undefined ? rawBible.characters : raw.characters;
  const rawProps = rawBible.props !== undefined ? rawBible.props : raw.props;
  const rawEnvs = rawBible.environments !== undefined ? rawBible.environments : raw.environments;
  const rawBeats = rawBible.plotBeats !== undefined ? rawBible.plotBeats : raw.plotBeats;
  const existingBible = (existing && existing.assetBible) || {};
  const hasAssetInput = Array.isArray(rawChars) || Array.isArray(rawProps) || Array.isArray(rawEnvs) || rawBible.characters || rawBible.props || rawBible.environments;
  const corpus = [
    opts.rawText !== undefined ? opts.rawText : (raw.rawText || (existing && existing.rawText) || project.sourceText || ''),
    ...inputScenes.map((s) => `${s && s.title || ''} ${s && s.narration || ''} ${s && s.visual || ''}`),
  ].join('\n');

  let bible;
  if (hasAssetInput) {
    bible = {
      characters: normalizeAssetList('character', rawChars, project, existingBible.characters),
      props: normalizeAssetList('prop', rawProps, project, existingBible.props),
      environments: normalizeAssetList('environment', rawEnvs, project, existingBible.environments),
      plotBeats: normalizePlotBeats(rawBeats, existingBible.plotBeats),
    };
  } else if (existingBible && Array.isArray(existingBible.characters) && Array.isArray(existingBible.environments)) {
    bible = {
      characters: normalizeAssetList('character', existingBible.characters, project, existingBible.characters),
      props: normalizeAssetList('prop', existingBible.props, project, existingBible.props),
      environments: normalizeAssetList('environment', existingBible.environments, project, existingBible.environments),
      plotBeats: normalizePlotBeats(existingBible.plotBeats, existingBible.plotBeats),
    };
  } else {
    bible = buildLocalBible(project, corpus, null);
    bible.plotBeats = normalizePlotBeats(rawBeats, null);
  }
  if (!bible.environments.length) {
    const fallback = STYLE_ENV_DEFAULT[style] || STYLE_ENV_DEFAULT['反转短剧'];
    bible.environments.push(normalizeAssetList('environment', [fallback], project, null)[0]);
  }

  const maps = assetMaps(bible);
  const hasExplicitAssetFields = inputScenes.some((s) => s && (s.characterIds || s.characterNames || s.characters || s.propIds || s.propNames || s.props || s.environmentId || s.environmentName || s.environment));

  // 先把场景里明确点名的资产补进资产库，保证引用完整。
  for (const s of inputScenes) {
    if (!s) continue;
    for (const name of [...namesFromValue(s.characterNames), ...namesFromValue(s.characters)]) {
      if (!maps.byName.has(name.toLowerCase())) ensureAsset(bible.characters, 'character', name, project);
    }
    for (const name of [...namesFromValue(s.propNames), ...namesFromValue(s.props)]) {
      if (!maps.byName.has(name.toLowerCase())) ensureAsset(bible.props, 'prop', name, project);
    }
    for (const name of [...namesFromValue(s.environmentName), ...namesFromValue(s.environment)]) {
      if (!maps.byName.has(name.toLowerCase())) ensureAsset(bible.environments, 'environment', name, project);
    }
  }
  // maps 引用旧对象，资产库数组本身已被原地 push 修改，重新取一次映射更稳妥。
  const fullMaps = assetMaps(bible);
  const newCharNames = new Set(bible.characters.map((c) => c.name.toLowerCase()));
  const newPropNames = new Set(bible.props.map((c) => c.name.toLowerCase()));
  const newEnvNames = new Set(bible.environments.map((c) => c.name.toLowerCase()));

  const provisional = [];
  inputScenes.forEach((s, i) => {
    if (!s || !cleanLine(s.narration || '')) return;
    const old = existing && Array.isArray(existing.scenes) ? (existing.scenes[i] || null) : null;
    const rawNarration = clean(s.narration, 600);
    const narration = cleanLine(rawNarration, 400);
    const title = cleanLine(s.title || `镜头 ${i + 1}`, 40) || `镜头 ${i + 1}`;
    const visual = cleanLine(s.visual || `画面呈现「${title}」的关键动作与场景细节`, 360);
    const shot = cleanLine(s.shot || '中景 · 固定机位', 80);
    const rawDuration = Number(s.duration);
    const duration = rawDuration > 0 ? rawDuration : estimateDuration(narration);
    const sameAsOld = Boolean(old && old.narration === narration && old.visual === visual && old.shot === shot && old.title === title);
    const scene = {
      id: (opts.keepIds && old && old.id) || randomId('s_'),
      title,
      narration,
      visual,
      shot,
      duration,
      videoStatus: (sameAsOld && old.videoStatus) || 'idle',
      video: sameAsOld && old.video ? old.video : null,
      videoPrompt: '',
      imagePrompt: '',
      __order: i + 1,
      __sameAsOld: sameAsOld,
      __old: old,
      __raw: s,
    };
    provisional.push(scene);
  });
  if (!provisional.length) throw Object.assign(new Error('剧本缺少有效口播'), { status: 400 });

  // 时长：生成时对齐目标时长；手动保存时尊重每镜填写值。
  if (opts.respectDurations) {
    for (const scene of provisional) {
      scene.duration = round1(clamp(Number(scene.duration) || estimateDuration(scene.narration), 2.5, 30));
    }
  } else {
    const weights = provisional.map((s) => {
      const rawD = Number(s.__raw && s.__raw.duration);
      return rawD > 0 ? rawD : estimateDuration(s.narration);
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const scale = clamp(target / totalWeight, 0.55, 1.6);
    provisional.forEach((scene, i) => {
      scene.duration = round1(clamp(weights[i] * scale, 2.5, 30));
    });
  }

  // 剧情节点：优先使用模型输出；否则按镜头自动分段。
  if (!bible.plotBeats.length) {
    bible.plotBeats = buildPlotBeats(provisional, existingBible.plotBeats);
  } else {
    for (const beat of bible.plotBeats) beat.shotIds = [];
  }

  const finalScenes = provisional.map((scene) => {
    const s = scene.__raw;
    const old = scene.__old;
    const text = `${scene.title} ${scene.narration} ${scene.visual}`;
    const resolveIds = (kindList, rawIds, rawNames, rawOther, rawTextMatch) => {
      const ids = [];
      const addId = (id) => {
        if (id && fullMaps.byId.has(id) && !ids.includes(id)) ids.push(id);
      };
      for (const raw of toList(rawIds)) {
        if (typeof raw === 'string') {
          if (fullMaps.byId.has(raw)) addId(raw);
          else {
            const byName = fullMaps.byName.get(normalizeName(raw).toLowerCase());
            if (byName) addId(byName.id);
          }
        }
      }
      const explicitNames = [...namesFromValue(rawNames), ...namesFromValue(rawOther)];
      for (const name of explicitNames) {
        const byName = fullMaps.byName.get(name.toLowerCase());
        if (byName) addId(byName.id);
      }
      // 未显式给出资产绑定时按文字自动匹配；显式给出时只信显式 + 文本命中补充。
      if (rawTextMatch) {
        for (const item of kindList) {
          if (item.name && item.name.length >= 2 && text.toLowerCase().includes(item.name.toLowerCase())) addId(item.id);
        }
      }
      return ids;
    };
    const explicitChars = [...namesFromValue(s.characterIds), ...namesFromValue(s.characterNames), ...namesFromValue(s.characters)];
    const explicitProps = [...namesFromValue(s.propIds), ...namesFromValue(s.propNames), ...namesFromValue(s.props)];
    const explicitEnv = [...namesFromValue(s.environmentId), ...namesFromValue(s.environmentName), ...namesFromValue(s.environment)];
    let characterIds = resolveIds(bible.characters, s.characterIds || s.characters, s.characterNames, null, explicitChars.length === 0);
    if (!characterIds.length && !hasExplicitAssetFields) {
      characterIds = resolveIds(bible.characters, [], null, null, true);
    }
    let propIds = resolveIds(bible.props, s.propIds || s.props, s.propNames, null, explicitProps.length === 0);
    let environmentId = null;
    const envExplicitName = explicitEnv[0];
    if (envExplicitName) {
      const envItem = fullMaps.byName.get(envExplicitName.toLowerCase());
      environmentId = envItem ? envItem.id : null;
    }
    if (!environmentId) {
      const envMatch = bible.environments.find((e) => e.name.length >= 2 && text.toLowerCase().includes(e.name.toLowerCase()));
      environmentId = (envMatch || bible.environments[0]).id;
    }
    if (!characterIds.length && old && old.characterIds && scene.__sameAsOld) characterIds = old.characterIds.slice();
    if (!propIds.length && old && old.propIds && scene.__sameAsOld) propIds = old.propIds.slice();
    if (!envExplicitName && old && old.environmentId && scene.__sameAsOld) environmentId = old.environmentId;

    const sceneOut = {
      id: scene.id,
      title: scene.title,
      narration: scene.narration,
      visual: scene.visual,
      shot: scene.shot,
      duration: scene.duration,
      characterIds,
      propIds,
      environmentId,
      plotId: bible.plotBeats[0].id,
      imagePrompt: '',
      videoPrompt: '',
      video: scene.video,
      videoStatus: scene.video ? (scene.videoStatus || 'done') : 'idle',
    };
    const plotIndex = Number.isInteger(Number(s.plotIndex)) ? clamp(Number(s.plotIndex), 0, bible.plotBeats.length - 1) : Math.min(bible.plotBeats.length - 1, Math.floor((finalScenesIndex(provisional, scene) * bible.plotBeats.length) / provisional.length));
    sceneOut.plotId = (rawBeats && s.plotId && bible.plotBeats.some((b) => b.id === s.plotId))
      ? s.plotId
      : bible.plotBeats[plotIndex].id;
    if (old && scene.__sameAsOld && old.imagePrompt && old.videoPrompt && !hasExplicitAssetFields && !opts.refreshPrompts) {
      sceneOut.imagePrompt = old.imagePrompt;
      sceneOut.videoPrompt = old.videoPrompt;
    }
    decorateScene(sceneOut, bible, project, {
      providedImagePrompt: s.imagePrompt || s.image_prompt || s.firstFramePrompt,
      providedVideoPrompt: s.videoPrompt || s.video_prompt || s.prompt,
      keepPrompts: Boolean(old && scene.__sameAsOld && old.imagePrompt && old.videoPrompt && !hasExplicitAssetFields && !opts.refreshPrompts),
    });
    // 如果保留下来的旧视频对应的是另一版提示词，则失效，避免成片与脚本不一致。
    if (sceneOut.video && sceneOut.video.prompt && sceneOut.videoPrompt && sceneOut.video.prompt !== sceneOut.videoPrompt && !opts.keepVideoOnPromptChange) {
      sceneOut.video = null;
      sceneOut.videoStatus = 'idle';
    }
    return sceneOut;
  });

  for (const beat of bible.plotBeats) beat.shotIds = finalScenes.filter((s) => s.plotId === beat.id).map((s) => s.id);
  for (const scene of finalScenes) {
    delete scene.__order;
    delete scene.__sameAsOld;
    delete scene.__old;
    delete scene.__raw;
  }

  const rawText = opts.rawText !== undefined
    ? String(opts.rawText || '').slice(0, 60000)
    : String(raw.rawText || (existing && existing.rawText) || project.sourceText || '').slice(0, 60000);
  const source = opts.source || raw.source || (existing && existing.source) || 'manual';
  const totalDuration = round1(finalScenes.reduce((sum, s) => sum + s.duration, 0));
  const now = nowIso();
  return {
    title: cleanLine(raw.title || (existing && existing.title) || project.title || '未命名视频', 80) || '未命名视频',
    logline: cleanLine(raw.logline || (existing && existing.logline) || `一支关于「${project.title}」的${style}短视频。`, 240),
    hook: cleanLine(raw.hook || (existing && existing.hook) || finalScenes[0].narration, 240),
    cta: cleanLine(raw.cta || (existing && existing.cta) || finalScenes[finalScenes.length - 1].narration, 240),
    style,
    totalDuration,
    source,
    rawText,
    assetBible: {
      characters: bible.characters,
      props: bible.props,
      environments: bible.environments,
      plotBeats: bible.plotBeats,
      generatedAt: now,
    },
    scenes: finalScenes,
    analysisAt: now,
    updatedAt: now,
  };
}

function finalScenesIndex(source, scene) {
  return source.indexOf(scene);
}

function ensureProjectAnalysis(project) {
  if (!project || !project.script || !Array.isArray(project.script.scenes) || !project.script.scenes.length) return project;
  const s = project.script;
  const needs = !s.assetBible
    || !Array.isArray(s.assetBible.characters)
    || !Array.isArray(s.assetBible.props)
    || !Array.isArray(s.assetBible.environments)
    || s.scenes.some((sc) => !sc.imagePrompt || !sc.videoPrompt || !sc.plotId || !Array.isArray(sc.characterIds) || !Array.isArray(sc.propIds) || !sc.environmentId);
  if (!needs) return project;
  project.script = normalizeScript(s, project, s, {
    respectDurations: true,
    keepIds: true,
    rawText: s.rawText !== undefined ? s.rawText : (project.sourceText || ''),
    source: s.source || 'manual',
    keepVideoOnPromptChange: true,
  });
  return project;
}

module.exports = {
  STYLE_ENV_DEFAULT,
  KIND_META,
  assetId,
  normalizeName,
  normalizeAssetList,
  localDocumentAnalysis,
  buildLocalBible,
  buildPlotBeats,
  normalizeScript,
  ensureProjectAnalysis,
  decorateScene,
  assetMaps,
};
