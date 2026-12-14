# Claude Code 的 Agent Loop

[原理放映室](https://gpt-astra-6-3-agent-loop.riba2534.cn/)是一部 156 秒的中文 3D 动画。画面围绕一个本机 JavaScript 测试展开。工具交互按公开协议重现，模型计算用简化数值示意。

## 本机复现

使用带硬件 H.264 编码的 Chrome、Node.js、FFmpeg、ImageMagick、uv、video-make 技能及本机字体。运行 `npm ci` 后用 `npm test` 验证购物车、时间轴和请求范围。原始失败用例位于提交 `82dd596`，修复在 `fa3029e`。

```sh
uv run sound/record.py
nice -n 10 uv run sound/mix.py
nice -n 10 node film/prints.mjs
nice -n 10 node film/shoot.mjs encode
nice -n 10 node film/release.mjs
node film/objects.mjs
npm run build
node preview.mjs
```

时间轴已入库。重新合成旁白会重写时间轴，需要检查停顿、字幕和镜头动作是否匹配。录音和成片默认保存在本机，源代码不含密钥。导出目录默认为 `~/Downloads/Agent-Loop-Cinema/`。

## 发布结构

`dist/worker.mjs` 内含播放器、章节图、讲稿与字幕。视频单独保存于 R2，绑定名为 `FILM`。构建清单 `build/objects.json` 指定三个内容寻址的对象。上传前按 SHA-256 和文件长度检查，发布后核对 X-Revision、Range 和 seek。主干没有自动部署。

## 资料

- [Claude Code 的智能体循环](https://code.claude.com/docs/en/how-claude-code-works)
- [工具调用与结果关联](https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls)
- [注意力机制论文](https://arxiv.org/abs/1706.03762)
- [Anthropic 关于模型可解释性的研究](https://www.anthropic.com/research/tracing-thoughts-language-model)
