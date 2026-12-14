// Independent, deterministic scenes. +Y up. The viewer looks from +Z.
// Starts and durations in seconds are resolved against the voice track.
export const shots = [
 ['cover','Claude Code 的 Agent Loop'],
 ['question','空购物车为什么会报错？'],
 ['package','打包上下文'],
 ['ship','送到模型'],
 ['token','分成词元'],
 ['attend','关联线索'],
 ['network','逐层加工'],
 ['decode','预测与生成'],
 ['call','模型请求运行测试'],
 ['permission','检查权限'],
 ['fail','带回报错'],
 ['read','读源文件'],
 ['edit','修改代码'],
 ['pass','重新测试'],
 ['reply','交付结果'],
 ['outro','回顾两层循环']
]
export const inside = ['token','attend','network','decode']
// mascot.js: export function makeMascot() -> {group: THREE.Group, pose(t,{wave,hold,happy,walk})}
// inside.js: export function makeInside() -> {group: THREE.Group, pose(id,p,t)}
// p is normalized [0,1], t is seconds from start of film. All pose inputs deterministic.
// soundtrack: web/data/timeline.json in video-make format, built by the voice lane.
