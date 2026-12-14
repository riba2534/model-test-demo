# 蚁渡 · ANT DRIFT

一部在浏览器中绘制的原创三维短片。37 个镜头，8,525 帧，每秒 24 帧，画幅 1920 × 1012。模型、材质、光照、步态、气候与摄影机由 Three.js 和着色器实现。音乐由 tools/score.py 合成。片源、音频与字体均从本站加载。

桌面默认实时渲染，触屏默认播放同一套镜头输出的视频。可以在地址后加 `?mode=video` 或 `?mode=3d` 分别测试。按空格播放或暂停，用左右箭头跳转五秒，用逗号与句号逐帧查看。M 切换声音，F 进入或退出全屏。

## 运行

在 Node 24 或更新版本上运行 `npm ci` 和 `npm run dev`。类型检查与时间线测试分别为 `npm run check` 和 `npm test`。

## 成片

导出的母版和分段文件不存入 Git。在有硬件视频编码的 Mac、Chrome、agent-browser 和 FFmpeg 环境中执行下列命令。首个终端运行 `node tools/serve-master.mjs`，第二个终端在同一目录运行以下命令，文件名需未被占用。

```sh
export AGENT_BROWSER_SESSION=ant-drift-export
agent-browser --executable-path "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --args "--enable-gpu,--use-angle=metal" open about:blank
node tools/export.mjs /tmp/ant-drift-master.h264
agent-browser close
ffmpeg -n -r 24 -i /tmp/ant-drift-master.h264 -i public/score.m4a -map 0:v -map 1:a -c copy -movflags +faststart /tmp/Ant-Drift.mp4
bash tools/stream.sh /tmp/Ant-Drift.mp4
npm run build
```

如果已有本次导出的 MP4，直接从分段命令开始即可。分段输出写入 public/stream。部署前会检查播放列表、初始化段和所有 89 个媒体分段，静态站产物在 dist 中。
