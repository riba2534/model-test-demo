# 环游哆啦A梦

在三维日式街区和大雄的房间自由漫游。浏览器需要支持 WebGL 2。铜锣烧收集进度只保存在当前浏览器，音乐默认关闭。

## 游玩

- WASD 或方向键移动，Shift 奔跑，空格跳跃，拖动转向，滚轮调节镜头。触屏用左下摇杆。
- 按 C 切换哆啦A梦、大雄、静香、胖虎、小夫、哆啦美。按 P 保存不带界面的照片。
- 1 戴上竹蜻蜓，跟随指示依次穿过五道光环，再按 1 降落。
- 2 或 M 打开任意门，选地点穿越。步行找到七个铜锣烧。靠近大雄家的门口按 E 上楼，在房间里靠近书桌按 E 乘时光机，离开书桌再按 E 下楼。
- 3 用时光机在晴昼和黄昏间切换。选择“自动环游”播放实时镜头。H 打开帮助，可下载 36 秒配乐版短片。

## 运行与验证

使用 Node.js 24 或 26。安装依赖后可启动开发服务器，自动化测试包括城镇碰撞和三种屏幕比例的逐帧取景。

```sh
npm ci
npm run dev
npm test
npm run build
node scripts/export-models.mjs ./models
```

Cloudflare Pages 发布目录为 dist。主站 https://gpt-astra-6-3-doraemon.riba2534.cn/ ，原地址 https://gpt-astra-6-3-kazemachi.riba2534.cn/ 。

## 素材

角色、道具、房间与空地按委托方提供的二维参考图重新建模。街区布局、背面与被遮挡的结构为推断和补建，乐曲为原创。天空使用 Greg Zaal 和 Jarod Guest 的 Kloppenheim 05 (Pure Sky)，由 Poly Haven 以 CC0 提供。来源与三维引擎、图标库许可见 public/credits.txt。

角色轮廓参照[朝日电视台角色页](https://www.tv-asahi.co.jp/doraemon/character/)，哆啦A梦按[哆啦A梦频道的身高设定](https://dora-world.com/sp/tencomi_detective/dora001/dora001_vol001.html)校准。野比家参考[博物馆的模型与漫画考察](https://dora-world.com/sp/tencomi_detective/2019spring/2019spring_vol003.html)。立体材质和卧室细节参考[《伴我同行》制作笔记](https://doraemon-3d.com/1/production/)。

最后一条命令导出六个 GLB 文件并验证动画。每个模型带待机、行走、奔跑、飞行四段动画，位移由使用模型的程序控制。三个男生的裤子使用局部骨骼蒙皮，其余部位使用节点动画。
