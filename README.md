# model-test-demo

按模型归档的 LLM 能力演示（demo）集合。每个模型一个目录，目录下每个 demo 一个子目录，源码保持生成时的原样。

提示词默认不收录，按需补充。

## 模型索引

| 模型 | 生成日期 | Demo 数 | 目录 |
| --- | --- | --- | --- |
| GPT-Astra 6.3 | 2026-12-12 | 8 | [gpt-astra-6-3/](./gpt-astra-6-3/) |
| GLM-5.4 | 2026-11-23 | 1 | [glm-5-4/](./glm-5-4/) |
| MiniMax M4 | 2026-12-04 | 1 | [minimax-m4/](./minimax-m4/) |
| Claude Opus 5.5 | 2026-09-23 | 3 | [claude-opus-5-5/](./claude-opus-5-5/) |
| Claude Fable 5.2 | 2026-11-12 | 2 | [claude-fable-5-2/](./claude-fable-5-2/) |

## 目录约定

```
<model-id>/                 一个模型一个目录，小写连字符命名
├── README.md               模型级索引：demo 列表、技术栈、在线地址
└── <demo-name>/            一个 demo 一个子目录，保留原有 README 与源码
```

新增模型时：

1. 新建 `<model-id>/` 目录，放入各 demo 子目录（只放源码等需要入库的文件，不带 `node_modules/`、`dist/` 等构建产物）
2. 在 `<model-id>/README.md` 写明生成日期和 demo 列表
3. 在根 README 的模型索引表中加一行
