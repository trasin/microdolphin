# 小海豚 · microdolphin

一套跑在自己电脑上的短视频生产线：**上传/在线写剧本 → 解析人物·道具·场景·剧情 → 拆分镜提示词 → 逐镜生成视频 → 合并成片 → 发布到抖音/快手/小红书**。

界面主题：海洋蓝到天空蓝渐变，品牌名「小海豚」。

零 npm 依赖：Node.js 标准库 + `ffmpeg` + Python Pillow + macOS `say`。不配任何 API Key 也能完整跑通（本地剧本解析 + 分镜卡动效）；配置 OpenAI 兼容的 LLM / 生图 / 视频接口后，自动切换为 AI 剧本、AI 首帧、AI 分镜视频。

![小海豚视频工作台](docs/screenshots/home.png)

| 六阶段编辑器 | 模型与发布设置 |
|---|---|
| ![编辑器](docs/screenshots/editor.png) | ![设置](docs/screenshots/settings.png) |

开源仓库：[github.com/trasin/microdolphin](https://github.com/trasin/microdolphin) · MIT License

---

## 1. 六阶段工作流

| 阶段 | 页面位置 | 做什么 | 不配 API 时 |
|---|---|---|---|
| 01 内容原稿 | 原稿工作区 | 上传 `.txt/.md/.srt/.json/.docx/.doc/.rtf/.odt/.pdf`，或在线写/粘贴；也可只填标题和想法让 AI 原创 | 支持上传与在线编辑 |
| 02 剧本解析 | 剧本工作区 | 调 LLM 原创，或把上传的剧本解析成结构化资产与分镜 | 本地规则解析，输出同样的结构 |
| 03 资产库 | 资产与分镜视频 | 人物、道具、场景三类资产，含外观描述、参考图、剧情节点；每镜绑定对应资产 | 资产结构照常生成，参考图回退为分镜卡 |
| 04 分镜提示词 | 资产与分镜视频 | 每个镜头生成 `imagePrompt` 与 `videoPrompt`，统一人物/道具一致性约束 | 本地拼接提示词 |
| 05 逐镜视频 | 资产与分镜视频 | 按提示词调视频 API 生成每镜 MP4，再与口播合轨；也可只生成首帧+动效 | 分镜卡 + ffmpeg 动效，逐镜 MP4 |
| 06 合并成片 | 成片与发布 | concat 拼接、BGM 混音、1080×1920 成片 | 本机 ffmpeg 完成 |
| 发布 | 成片与发布 | 选中平台后手动生成发布包，或配置 Webhook 自动推送 | 生成三平台手工发布包 |

页面顶部有 01–06 步骤条；「一键成片」会串起阶段 02→06，勾选「完成后自动发布」再加发布。

---

## 2. 快速开始

```bash
git clone https://github.com/trasin/microdolphin.git
cd microdolphin
cp .env.example .env     # 可选：改端口 / 数据目录
npm start                # 即 node server.js
# 打开 http://127.0.0.1:8899
```

环境要求：

| 组件 | 用途 | 检测 |
|---|---|---|
| Node.js ≥ 20 | 服务与业务逻辑 | `node -v` |
| `ffmpeg` / `ffprobe` | 逐镜视频、拼接、混音 | `ffmpeg -version` |
| Python 3 + Pillow | 分镜卡 / 封面 | `python3 -c "import PIL; print(PIL.__version__)"` |
| `say` + 中文语音 | 逐镜配音 | `say -v '?' \| grep -i tingting` |

启动后左侧栏底部显示工具状态；缺项按提示补齐即可。

### 测试

```bash
npm test
```

包含两套隔离环境（临时 `DATA_DIR` + 随机端口）测试：

- `scripts/smoke.js`：模板剧本 → 分镜卡 → 渲染 → 三平台发布包。
- `scripts/workflow-smoke.js`：**上传文档 → 本地解析资产库 → 一键成片 → 逐镜视频 → 合并 → 自动生成三平台发布包**，并校验标题行不混入口播、显式道具/场景提取、镜头资产绑定、竖屏提示词等。

---

## 3. 页面操作

1. **新建作品**：填标题、想法、风格、时长、目标平台。
2. **原稿工作区**：上传剧本文件，或直接在文本框写；点「保存原稿」。
3. **剧本工作区**：点「AI 生成剧本」。若已有原稿，优先解析原稿；没有原稿则按标题/想法原创。生成后可改每一镜的标题、口播、画面、景别运镜、时长，也可增删镜头。
4. **资产与分镜视频**：点「生成资产与分镜视频」→ 先出人物/道具/场景资产、封面、每镜首帧，再逐镜生成视频。每个镜头卡片显示首帧、提示词、视频状态，可单镜重生成。
5. **成片与发布**：点「开始渲染」，轮询进度；完成后预览/下载。
6. **发布**：勾选平台 →「生成发布包并发布」。手工模式得到 `exports/<platform>/`；Webhook 模式自动 POST 到中转服务。

「一键成片」按钮会按顺序完成剧本、资产、逐镜视频、合并；勾选自动发布后继续发布。

---

## 4. 配置

### 4.1 大模型（OpenAI 兼容 `POST /chat/completions`）

| 字段 | 示例 |
|---|---|
| Base URL | `https://api.deepseek.com/v1` / `https://api.openai.com/v1` / `http://127.0.0.1:11434/v1` |
| 模型 | `deepseek-chat` / `gpt-4o-mini` / `qwen-plus` |
| API Key | 仅存本机 `data/db.json`，接口返回掩码 |

配齐后，上传原稿走「AI 解析剧本」，无原稿走「AI 原创剧本」。未配置或调用失败时，界面会明确显示本地解析/模板，不会静默假装调用 AI。

### 4.2 生图 API（OpenAI 兼容 `POST /images/generations`）

| 字段 | 说明 |
|---|---|
| Base URL | 例如 `https://api.openai.com/v1`；也接受完整 `/images/generations` |
| 模型 | 如 `gpt-image-1`、`doubao-seedream-3-0-t2i` 等支持该协议的服务 |
| Size | 默认 `1024x1536`（竖图） |
| API Key | 仅本机保存 |

用于生成人物/道具/场景参考图与每镜首帧；未配置时自动回退为分镜卡首帧。

### 4.3 视频 API（`POST /videos` + 轮询）

| 字段 | 说明 |
|---|---|
| Base URL | 例如 `https://api.openai.com/v1`；也接受完整 `/videos` |
| 模型 | 如 `sora-2` 或兼容服务 |
| Size | 默认 `720x1280` |
| API Key | 仅本机保存 |

平台会提交 `{model,prompt,seconds,size}`，兼容三种返回：直接视频 URL、`id` 后轮询 `GET /videos/{id}`、或下载 `GET /videos/{id}/content`。轮询超时可用 `VIDEO_TIMEOUT_MS` 调整（默认 15 分钟）。未配置时使用本地「首帧 + 缓慢推拉」逐镜 MP4，保证全流程可跑。

### 4.4 发布模式

每个平台独立配置：

| 模式 | 行为 |
|---|---|
| `manual` 手工包 | 生成 `exports/<platform>/`，状态 `prepared` |
| `webhook` 自动发布 | 先 POST 到你的中转服务，再落盘；成功状态 `published` |

Webhook `multipart/form-data` 字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `platform` | text | `douyin` / `kuaishou` / `xiaohongshu` / `shipinhao` |
| `projectId` | text | 项目 id |
| `title` | text | 标题 |
| `caption` | text | 正文（含话题） |
| `tags` | text | JSON 数组字符串 |
| `duration` | text | 秒 |
| `video` | file | 1080×1920 MP4 |
| `cover` | file | PNG 封面 |

任意 2xx = 成功；失败会保留手工包并在发布中心显示原因。真正调用抖音/快手/小红书开放平台需要你在各平台申请应用、完成 OAuth 和类目权限，再把签名/上传逻辑放进中转服务；本平台不保存平台账号密码。

---

## 5. 目录结构

```
microdolphin/
├── server.js                 # HTTP 服务、REST API、静态资源、Range 文件
├── lib/
│   ├── store.js              # JSON 持久化、设置、项目 CRUD
│   ├── analyzer.js           # 文档/LLM 结果 → 人物/道具/场景/剧情/分镜
│   ├── scriptwriter.js       # 原创模板、LLM 调用、剧本规范化与提示词
│   ├── docparse.js           # TXT/MD/SRT/JSON/DOCX/ODT/PDF 提取
│   ├── providers.js          # 生图 / 视频 API 适配
│   ├── media.js              # 分镜卡、配音、逐镜视频、拼接、BGM
│   ├── publishers.js         # 平台文案、手工包、Webhook
│   └── platforms.js          # 四平台元数据
├── public/                   # 零构建 SPA（index.html + app.js + styles.css）
├── scripts/smoke.js          # 基础端到端测试
├── scripts/workflow-smoke.js # 六阶段工作流测试
└── data/                     # 运行时数据（gitignore）
    ├── db.json
    └── projects/<id>/
        ├── script.json
        ├── cards/            # 封面 + 每镜分镜卡
        ├── audio/            # 每镜配音
        ├── videos/           # 每镜视频
        ├── final.mp4
        └── exports/<platform>/
```

---

## 6. REST API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康与工具检测 |
| GET | `/api/meta` | 风格、平台、音色 |
| GET / PUT | `/api/settings` | 设置（`llm/image/video.clearApiKey` 清密钥） |
| GET / POST | `/api/projects` | 列表 / 新建 |
| GET / PATCH / DELETE | `/api/projects/:id` | 详情（含 `busy`/`progress`）/ 改配置 / 删除 |
| POST | `/api/projects/:id/source` | 上传文档（`base64`+`name`）或在线文本（`text`） |
| POST / PUT | `/api/projects/:id/script` | 生成剧本 / 保存手改剧本 |
| POST | `/api/projects/:id/storyboard` | 生成分镜与分镜卡（同步） |
| POST | `/api/projects/:id/visuals` | 生成资产参考图与首帧（202） |
| POST | `/api/projects/:id/videos` | 逐镜生成视频（202） |
| POST | `/api/projects/:id/audio` | 逐镜配音（同步） |
| POST | `/api/projects/:id/render` | 合并成片（202） |
| POST | `/api/projects/:id/auto` | 一键成片；`{publish,platforms,regenerateScript,force}`（202） |
| POST | `/api/projects/:id/publish` | 生成发布包 / 推送 |
| GET | `/api/publish/jobs` | 发布任务列表 |
| GET | `/api/projects/:id/files/*` | 项目文件（支持 Range） |

同一项目用内存 `busy` 互斥，重复提交返回 409；服务重启后运行中状态会回到空闲，已落盘产物保留。

---

## 7. 解析与生成细节

- **文档解析**：纯文本自动识别 UTF-8/GB18030；DOCX/ODT 用 Python 标准库解压 XML；PDF 依赖 `pdftotext`；DOC/RTF 在 macOS 走 `textutil`。
- **本地剧本解析**：抽取 `人物/角色`、`道具/物件`、`场景/地点` 声明行与场次标题；台词按句号/问号/换行切分并合并短句；标题行、场次头、时间码不会混入口播。
- **资产绑定**：人物、道具、场景都有稳定 id；每镜根据显式名称与文本命中绑定，并写入 `characterNames/propNames/environmentName`。
- **提示词**：每镜 `imagePrompt`（首帧）与 `videoPrompt`（运动）都带 9:16、风格、场景、人物外观、道具、景别运镜、口播和一致性要求，避免不同镜头人物漂移。
- **逐镜视频**：有视频 API 时提交任务并合口播；无 API 时用分镜卡或 AI 首帧做缓慢推拉，生成本地 MP4。每个镜头可单独重生成，提示词变化会自动使旧视频失效。
- **合并**：优先复用已生成且带音频的镜头；AI 视频无音轨时自动合口播；最后 concat，可选 BGM 混音，输出 H.264/AAC 1080×1920。

---

## 8. 已知边界

- **平台全自动代发**：依赖开放平台资质与中转服务；本平台提供标准 Webhook 契约和手工包，开箱即用。
- **配音**：当前用 macOS `say`；跨平台可替换 `synthesizeVoice` 为任意 TTS。
- **画面**：本地回退是分镜卡动效，不是实拍；需要真实画面请配置生图+视频 API。
- **多用户/公网**：单机个人版，无登录鉴权；对外暴露前加认证、HTTPS、备份。
- **数据**：停止服务后复制整个 `data/` 即可迁移。

---

## 9. 品牌与开源

- 仓库名：**microdolphin**
- 产品名：**小海豚**（Little Dolphin）
- 品牌名可在页面「设置 → 品牌名」修改，分镜卡、封面与发布文案会同步使用。
- 许可证：MIT，可商用、可修改、可分发，保留版权声明即可。
- 欢迎提交 Issue / PR；不要提交 `data/`、`.env` 或任何真实 API Key。
