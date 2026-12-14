import { icon, flag, helmet, wordmark } from './graphics'
import { courses, tracks } from './track'
import { levels, modes, prefs, timeText, recordKey, level, laps } from './data'

export const app = document.querySelector<HTMLElement>('#app')!
export function tools() {
  return `<div class="tools">
  <button data-do="audio" title="切换声音" aria-label="切换声音">${icon(prefs.muted ? 'VolumeX' : 'Volume2')}</button>
  ${document.fullscreenEnabled ? `<button data-do="full" title="切换全屏" aria-label="切换全屏">${icon(document.fullscreenElement ? 'Minimize' : 'Maximize')}</button>` : ''}
  <button data-do="settings" title="设置" aria-label="设置">${icon('Settings')}</button></div>`
}
function courseBadge() {
  const c = courses[prefs.course]
  return `<button data-do="courses" class="race-select">
  <span class="thumb photo-${prefs.course}"></span>
  <span class="track-info"><span class="track-tag">${icon('MapPin')} ${c.name}</span>
  <span>${modes[prefs.solo]}<i></i>${laps} 圈</span></span>
  <span class="switch-track">${icon('ChevronRight')}</span></button>`
}
export function menu() {
  const lv = level()
  app.innerHTML = `<div class="cover"></div>
  <header><button class="profile" data-do="records" title="车手档案">
    <span class="avatar">${helmet}</span>
    <span class="driver"><b>逐浪车手</b><span><em>LV.${String(lv.num).padStart(2, '0')}</em><span class="xp"><span style="width:${lv.progress}%"></span></span></span></span>
  </button>${tools()}</header>
  <section class="lobby">
  <h1>${wordmark}<span class="cn-title"><i></i>逐浪飞驰<i></i></span></h1>
  <nav>
  <button class="go" data-do="start"><span>${flag}开始比赛</span><b class="arrows"></b></button>
  <div class="pair">
  <button data-do="garage">${icon('CarFront')}我的车库</button><button data-do="help">${icon('Gamepad2')}操作指南</button>
  </div></nav></section>
  ${courseBadge()}`
}
export function modal(title: string, content: string, cls = '', close = true) {
  const box = document.createElement('div')
  box.className = 'shade'
  box.innerHTML = `<section class="panel ${cls}" role="dialog" aria-modal="true" aria-label="${title}">
    <div class="panel-title"><h2>${title}</h2>${close ? `<button class="icon-btn" aria-label="关闭" data-do="close">${icon('X')}</button>` : ''}</div>
    ${content}</section>`
  const prior = document.querySelector('.shade')
  const scroll =
    prior?.querySelector('.panel')?.getAttribute('aria-label') === title
      ? prior.querySelector('.panel')!.scrollTop
      : 0
  prior?.remove()
  for (const child of Array.from(app.children)) if (child instanceof HTMLElement) child.inert = true
  app.appendChild(box)
  box.querySelector('button')?.focus({ preventScroll: true })
  box.querySelector('.panel')!.scrollTop = scroll
  if (close)
    box.addEventListener('click', (ev) => {
      if (ev.target === box) box.querySelector<HTMLButtonElement>('[data-do=close]')?.click()
    })
}
function group(label: string, choices: string[], key: string, index: number) {
  return `<div class="line"><strong>${label}</strong><div class="choices">${choices.map((n, i) => `<button data-do="${key}" data-num="${i}" aria-pressed="${i === index}">${n}</button>`).join('')}</div></div>`
}
export function courseMenu() {
  modal(
    '比赛设置',
    `<div class="cards">${courses.map((c, i) => `<button data-do="track" data-num="${i}" class="photo-${i}" aria-pressed="${i === prefs.course}">${icon('Check')}<b>${c.name}</b><small>${(tracks[i].length / 1000).toFixed(2)} km &nbsp; × &nbsp;${laps} 圈</small></button>`).join('')}</div>
  ${group('比赛模式', ['六车竞速', '单人计时'], 'mode', prefs.solo)}
  ${prefs.solo ? `<div class="line"><strong>最佳纪录</strong><b class="number">${timeText(prefs.records[recordKey()])}</b></div>` : group('对手难度', levels, 'level', prefs.difficulty)}
  <button class="primary" data-do="close">确认选择${icon('Check')}</button>`,
    'course-panel',
  )
}
export function settings() {
  modal(
    '游戏设置',
    `${group('自动油门', ['关闭', '开启'], 'auto', +prefs.auto)}
  ${group('追车视角', ['标准', '远景'], 'far', +prefs.far)}
  ${group('画面质量', ['流畅', '均衡', '高清'], 'quality', prefs.quality)}
  ${group('游戏声音', ['关闭', '开启'], 'sound', +!prefs.muted)}
  ${group('比赛音乐', ['关闭', '开启'], 'music', +prefs.music)}
  <button class="primary" data-do="close">完成</button>`,
  )
}
export function records() {
  const lv = level()
  modal(
    '车手档案',
    `<div class="summary"><span>等级<b>LV.${lv.num}</b></span><span>完赛<b>${prefs.runs}</b></span><span>冠军<b>${prefs.wins}</b></span></div>
  <h3>${icon('Trophy')} 个人最佳成绩</h3>
  <div class="times labels"><span>赛道</span><span>竞速赛</span><span>计时赛</span></div>
  ${courses.map((c, i) => `<div class="times"><span>${c.name}</span><b>${timeText(prefs.records[recordKey(i, 0)])}</b><b>${timeText(prefs.records[recordKey(i, 1)])}</b></div>`).join('')}
  <p class="fine">每次完赛获得 40 点经验，夺冠额外获得 20 点。每 100 点升一级。成绩保存在当前浏览器。</p>`,
  )
}
export function help() {
  modal(
    '操作指南',
    `<div class="keylist">${[
      ['油门 / 刹车', 'W S', '↑ ↓'],
      ['左右转向', 'A D', '← →'],
      ['漂移', '转向 + Shift'],
      ['氮气加速', 'Space', 'Ctrl'],
      ['复位 / 切换视角', 'R', 'C'],
      ['暂停', 'Esc', 'P'],
    ]
      .map(
        ([name, ...keys]) =>
          `<div><strong>${name}</strong><span>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</span></div>`,
      )
      .join('')}</div>
  <p class="tip"><b>漂移技巧</b>　入弯时同时按住方向和漂移，出弯松开漂移触发小喷。集满能量会补充一瓶氮气，最多存两瓶。</p>
  <p class="fine">手机触控默认自动加速，可按住刹车减速。点击大厅右下角的赛道卡片切换赛道和模式。</p>
  <button class="primary" data-do="close">知道了</button>`,
  )
}
