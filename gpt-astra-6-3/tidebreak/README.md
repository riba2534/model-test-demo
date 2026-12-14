# 破潮行动 · TIDEBREAK

[进入战场](https://gpt-astra-6-3-tidebreak.riba2534.cn/) · [备用入口](https://gpt-astra-6-3-tidebreak.pages.dev/)

原创货轮甲板第一人称团队竞技。蓝队由玩家和三名电脑队友组成，红队为四名电脑对手。先获 40 次淘汰的队伍获胜，5 分钟后按比分结算。对战逻辑在浏览器本地运行，无账号或多人连接。已完成对局的战绩与偏好保存在当前浏览器。

## 操作

- 使用 WASD 移动，鼠标转向，左键射击，右键瞄准。空格跳跃，C 蹲下，R 换弹。数字键 1、2、3 或滚轮切换装备。
- 按住 Tab 查看比分，按 P 或 Esc 暂停。触屏模式下用左侧摇杆移动，在右侧滑动转向。按住橙色射击键拖动可边射击边转向。
- 开火会结束出生保护，并在对手小地图上短暂显示位置。低矮掩体可以跳上去。

## 开发

使用 Node.js 24 或以上版本和 npm。安装依赖后运行开发服务器，生产构建输出至 dist 目录。

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
npm run preview
```

Three.js 负责 3D 渲染，关卡、装备、角色和动画由代码构建。Web Audio 实时合成音效。大厅主视觉由内置图像生成工具生成，保存为 public/tidebreak.webp。字体、图标及其他依赖许可见 public/licenses.txt。
