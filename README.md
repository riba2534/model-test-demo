<p align="center">
  <img src="docs/logo.png" alt="model-test-demo Logo" width="128" />
</p>

<h1 align="center">model-test-demo</h1>

<p align="center">
  <strong>按模型归档的 LLM 能力演示集合</strong>
  <br />
  每个模型一个独立目录，目录下是这次发布里用一句话提示词生成的 demo。
  <br />
  3D 游戏、原创短片、可交互空间，全部源码保持生成时的原样。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Models-7-4F46E5?style=for-the-badge" alt="7 Models" />
  <img src="https://img.shields.io/badge/Demos-18-0EA5E9?style=for-the-badge" alt="18 Demos" />
  <img src="https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=three.js&logoColor=white" alt="Three.js WebGL" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <a href="https://github.com/riba2534/model-test-demo/stargazers"><img src="https://img.shields.io/github/stars/riba2534/model-test-demo?style=for-the-badge&color=f5a623" alt="GitHub Stars" /></a>
</p>

<p align="center">
  <a href="#这个仓库是什么">介绍</a> ·
  <a href="#模型总览">模型</a> ·
  <a href="#demo-一览">Demo</a> ·
  <a href="#目录结构">目录结构</a> ·
  <a href="#新增模型">新增模型</a>
</p>

---

## 这个仓库是什么

**model-test-demo** 收集新模型发布时由模型自己写出的完整作品，用来横向对比和长期回看各代模型的代码生成能力。

- **一个模型一个目录** — 顶层目录以模型命名，目录里的 `README.md` 汇总该模型的 demo 列表、技术栈和在线地址。
- **一个 demo 一个子目录** — 每个作品是独立工程，自带源码、配置和原有说明文档，不互相依赖。
- **源码保持原样** — 只收录各 demo 生成时的源码等必要文件，不带 `node_modules/`、`dist/` 等构建产物，也不做人工改写。
- **提示词默认不收录** — 是否公开提示词取决于当次发布，这里默认只做代码汇总。
- **形态多样** — 涵盖 3D 网页游戏、3D 动画短片、开放世界漫游、第一人称射击、赛车竞速等，大多数基于 Three.js + WebGL，全部资源由代码程序化生成。

## 模型总览

| 模型 | 生成日期 | Demo 数 | 代表作品 | 目录 |
| --- | :---: | :---: | --- | --- |
| **GPT-Astra 6.3** | 2026-12-12 | 8 | 3D 短片、城市漫游、3D 游戏 | [gpt-astra-6-3/](./gpt-astra-6-3/) |
| **GLM-5.4** | 2026-11-23 | 1 | 鹈鹕骑士 | [glm-5-4/](./glm-5-4/) |
| **MiniMax M4** | 2026-12-04 | 1 | QQ飞车 3D | [minimax-m4/](./minimax-m4/) |
| **Claude Opus 5.5** | 2026-09-23 | 3 | 鹈鹕骑自行车、穿越火线、QQ 飞车 | [claude-opus-5-5/](./claude-opus-5-5/) |
| **Claude Fable 5.2** | 2026-11-12 | 2 | 豆包炫舞、豆包单车大作战 | [claude-fable-5-2/](./claude-fable-5-2/) |
| **DeepSeek-V4.1-Flash-1214** | 2026-12-14 | 1 | 3D 装甲对战游戏 | [deepseek-v4-1-flash-1214/](./deepseek-v4-1-flash-1214/) |
| **Claude Opus 5.6** | 2026-12-22 | 2 | 3D 赛博朋克漂移竞速、《三体》人列计算机 | [claude-opus-5-6/](./claude-opus-5-6/) |

## Demo 一览

### GPT-Astra 6.3

> 8 个 demo · 2026-12-12 生成 · 详见 [gpt-astra-6-3/README.md](./gpt-astra-6-3/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **Claude Code 的 Agent Loop** | 3D 动画短片 | Three.js + Node | [gpt-astra-6-3-agent-loop.riba2534.cn](https://gpt-astra-6-3-agent-loop.riba2534.cn/) | [agent-loop-cinema/](./gpt-astra-6-3/agent-loop-cinema/) |
| **蚁渡 · ANT DRIFT** | 原创 3D 短片 | Three.js + TypeScript + Vite | — | [ant-drift/](./gpt-astra-6-3/ant-drift/) |
| **环游哆啦A梦** | 3D 街区漫游 | Three.js + TypeScript + Vite | [gpt-astra-6-3-doraemon.riba2534.cn](https://gpt-astra-6-3-doraemon.riba2534.cn/) | [kazemachi/](./gpt-astra-6-3/kazemachi/) |
| **夜之城漫游 · NIGHT CITY 2077** | 3D 短片 | C++ / Metal + 网页播放器 | [gpt-astra-6-3-cyberpunk2077.riba2534.cn](https://gpt-astra-6-3-cyberpunk2077.riba2534.cn/) | [night-city-transit/](./gpt-astra-6-3/night-city-transit/) |
| **Sundrift · 日落海岸** | 3D 城市动作游戏 | Three.js + TypeScript + Vite | [gpt-astra-6-3-sundrift.riba2534.cn](https://gpt-astra-6-3-sundrift.riba2534.cn/) | [sundrift/](./gpt-astra-6-3/sundrift/) |
| **逐浪飞驰 · Tidal Rush** | 3D 赛车游戏 | Three.js + TypeScript + Vite | [gpt-astra-6-3-tidal-rush.riba2534.cn](https://gpt-astra-6-3-tidal-rush.riba2534.cn/) | [tidal-rush/](./gpt-astra-6-3/tidal-rush/) |
| **破潮行动 · TIDEBREAK** | 4v4 FPS 游戏 | Three.js + TypeScript + Vite | [gpt-astra-6-3-tidebreak.riba2534.cn](https://gpt-astra-6-3-tidebreak.riba2534.cn/) | [tidebreak/](./gpt-astra-6-3/tidebreak/) |
| **蚂蚁 · 南极 03 号站** | 第三人称探索游戏 | Three.js + TypeScript + Vite | [gpt-astra-6-3-wandering-earth-3.riba2534.cn](https://gpt-astra-6-3-wandering-earth-3.riba2534.cn/) | [wandering-earth-3/](./gpt-astra-6-3/wandering-earth-3/) |

### GLM-5.4

> 1 个 demo · 2026-11-23 生成 · 详见 [glm-5-4/README.md](./glm-5-4/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **鹈鹕骑士 · Pelican Rider** | 3D 海岸骑行游戏 | Three.js + Vite | [glm54-pelican-bike-3d.riba2534.cn](https://glm54-pelican-bike-3d.riba2534.cn) | [pelican-riding-a-bicycle/](./glm-5-4/pelican-riding-a-bicycle/) |

### MiniMax M4

> 1 个 demo · 2026-12-04 生成 · 详见 [minimax-m4/README.md](./minimax-m4/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **QQ飞车 3D** | 3D 漂移竞速游戏 | Three.js + TypeScript + Vite + Cloudflare Workers | [minimaxm4-qqspeed.riba2534.cn](https://minimaxm4-qqspeed.riba2534.cn) | [qqspeed-3d/](./minimax-m4/qqspeed-3d/) |

### Claude Opus 5.5

> 3 个 demo · 2026-09-23 生成 · 详见 [claude-opus-5-5/README.md](./claude-opus-5-5/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **鹈鹕骑自行车** | 海岸公路休闲骑行 | JavaScript + Three.js + esbuild | [claude-opus-5-5.riba2534.cn](https://claude-opus-5-5.riba2534.cn/) | [pelican-bike/](./claude-opus-5-5/pelican-bike/) |
| **穿越火线·运输船** | FPS 团队枪战 | JavaScript + Three.js + esbuild | [claude-opus-5-5-cf-transport-ship.pages.dev](https://claude-opus-5-5-cf-transport-ship.pages.dev) | [cf-transport-ship/](./claude-opus-5-5/cf-transport-ship/) |
| **QQ 飞车** | 竞速漂移 | JavaScript + Three.js + esbuild | [claude-opus-5-5-qqfeiche3d.pages.dev](https://claude-opus-5-5-qqfeiche3d.pages.dev/) | [qq-speed/](./claude-opus-5-5/qq-speed/) |

### Claude Fable 5.2

> 2 个 demo · 2026-11-12 生成 · 详见 [claude-fable-5-2/README.md](./claude-fable-5-2/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **豆包炫舞 · Doubao Dance** | 3D 节奏舞蹈游戏 | Three.js + esbuild 单文件 HTML | [fable-5-2-doubao-dance.riba2534.cn](https://fable-5-2-doubao-dance.riba2534.cn/) | [doubao-dance/](./claude-fable-5-2/doubao-dance/) |
| **豆包单车大作战 · Doubao Bike Blaster** | 3D 第三人称单车枪战 | Three.js + esbuild 单文件 HTML | [fable-5-2-doubao.riba2534.cn](https://fable-5-2-doubao.riba2534.cn/) | [doubao-bike-blaster/](./claude-fable-5-2/doubao-bike-blaster/) |

### DeepSeek-V4.1-Flash-1214

> 1 个 demo · 2026-12-14 生成 · 详见 [deepseek-v4-1-flash-1214/README.md](./deepseek-v4-1-flash-1214/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **IRON FRONT · 钢铁前线** | 3D 装甲对战游戏 | Three.js + TypeScript + Vite + Web Audio | [deepseek-v4-1-flash-1214-iron-front.riba2534.cn](https://deepseek-v4-1-flash-1214-iron-front.riba2534.cn/) | [iron-front/](./deepseek-v4-1-flash-1214/iron-front/) |

### Claude Opus 5.6

> 2 个 demo · 2026-12-22 生成 · 详见 [claude-opus-5-6/README.md](./claude-opus-5-6/README.md)

| Demo | 类型 | 技术栈 | 在线体验 | 源码 |
| --- | --- | --- | --- | --- |
| **霓虹季风 · NEON MONSOON** | 原创 3D 漂移竞速游戏 | Three.js + TypeScript + Vite + Web Audio | [claude-opus-5-6-neon-monsoon.riba2534.cn](https://claude-opus-5-6-neon-monsoon.riba2534.cn/) | [neon-monsoon/](./claude-opus-5-6/neon-monsoon/) |
| **秦一号 · QIN ONE** | 《三体》人列计算机，3D 互动演示游戏（非官方同人） | Three.js + TypeScript + Vite + Web Audio | [claude-opus-5-6-qin-one.riba2534.cn](https://claude-opus-5-6-qin-one.riba2534.cn/) | [qin-one/](./claude-opus-5-6/qin-one/) |

## 目录结构

```
model-test-demo/
├── README.md                 # 总索引
├── docs/logo.png             # 项目 logo
├── gpt-astra-6-3/            # 按模型划分的顶层目录
│   ├── README.md             # 模型级索引：demo 列表、技术栈、在线地址
│   ├── agent-loop-cinema/
│   ├── ant-drift/
│   ├── kazemachi/
│   ├── night-city-transit/
│   ├── sundrift/
│   ├── tidal-rush/
│   ├── tidebreak/
│   └── wandering-earth-3/
├── glm-5-4/
│   └── pelican-riding-a-bicycle/
├── minimax-m4/
│   └── qqspeed-3d/
├── claude-opus-5-5/
│   ├── pelican-bike/
│   ├── cf-transport-ship/
│   └── qq-speed/
├── claude-fable-5-2/
│   ├── doubao-dance/
│   └── doubao-bike-blaster/
├── deepseek-v4-1-flash-1214/
│   ├── README.md
│   └── iron-front/           # IRON FRONT · 钢铁前线
└── claude-opus-5-6/
    ├── README.md
    ├── neon-monsoon/         # 霓虹季风 · NEON MONSOON
    └── qin-one/              # 秦一号 · QIN ONE
```

## 新增模型

出现新模型或新的评测作品时，按下面的约定追加：

1. 在仓库根目录新建 `<model-id>/` 目录（小写连字符命名，如 `claude-opus-5-5`）
2. 把每个 demo 的源码放进 `<model-id>/<demo-name>/`，只放需要入库的源码等文件，不带 `node_modules/`、`dist/` 等构建产物
3. 新建 `<model-id>/README.md`，写明生成日期和 demo 列表（目录、类型、技术栈、在线地址）
4. 在根 README 的「模型总览」和「Demo 一览」里补上对应条目
