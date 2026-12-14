import './style.css'
import './touch.css'
import { el, icon, initIcons } from './icons.ts'
import { Sound } from './audio.ts'
import { Input } from './controls.ts'
import { readProfile, saveProfile, record } from './profile.ts'
import type { Difficulty, Match } from './contract.ts'
import type { Game } from './game.ts'

initIcons()
const touch = matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 0 && innerWidth < 1024)
const p = readProfile(touch)
const audio = new Sound(p)
const input = new Input(p, p.touch, pause)
const modal = el('modal') as HTMLDialogElement
const lobby = el('lobby'),
  play = el('play')
const startButton = el('start') as HTMLButtonElement
const names = ['新手', '标准', '精英']
let game: Game | undefined
let phase: 'home' | 'busy' | 'play' | 'pause' | 'over' = 'home'
let toastId = 0
let back: () => void
const preload = () => import('./game.ts')
setTimeout(() => void preload().catch(() => {}), 600)

function toast(s: string) {
  const t = el('toast')
  t.hidden = false
  t.textContent = s
  clearTimeout(toastId)
  toastId = window.setTimeout(() => (t.hidden = true), 3000)
}
function persist() {
  if (!saveProfile(p)) toast('浏览器限制了存储，本次记录只在当前页面保留')
}
function soundIcon() {
  const off = p.muted || !p.volume,
    b = el('sound')
  b.replaceChildren(icon(off ? 'mute' : 'volume'))
  b.title = off ? '开启声音' : '静音'
  b.setAttribute('aria-label', b.title)
  audio.refresh()
}
function close() {
  modal.close()
}
function dialog(title: string, content: string, exit: (() => void) | null = close) {
  modal.innerHTML =
    '<h2>' + title + (exit ? '<button class="icon" id="dismiss" aria-label="关闭"></button>' : '') + '</h2>' + content
  back = exit || (() => {})
  if (exit) {
    el('dismiss').append(icon('close'))
    el('dismiss').onclick = exit
  }
  if (!modal.open) modal.showModal()
}
modal.oncancel = (e) => {
  e.preventDefault()
  back()
}
modal.onclick = (e) => {
  const box = modal.getBoundingClientRect()
  if (
    e.target === modal &&
    (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
  )
    back()
}
const actions = (primary: string, other: string) =>
  '<div class="actions"><button class="primary" id="go">' +
  primary +
  '</button><button class="ghost" id="other">' +
  other +
  '</button></div>'
const stats = (list: [string, number | string][]) =>
  '<div class="stats">' + list.map(([k, v]) => '<div><b>' + v + '</b>' + k + '</div>').join('') + '</div>'
function guide() {
  const rows = input.touch
    ? [
        ['移动 / 转向', '左侧摇杆', '滑动右侧'],
        ['射击 / 瞄准', '橙色准星', '方框'],
        ['跳跃 / 换弹', '上箭头', '环形箭头'],
        ['蹲下', '下箭头'],
        ['切换装备', '双向箭头'],
        ['战绩 / 暂停', '列表', '暂停'],
      ]
    : [
        ['移动', 'W', 'A', 'S', 'D'],
        ['射击 / 瞄准', '鼠标左键', '鼠标右键'],
        ['跳跃 / 蹲下', '空格', 'C'],
        ['换弹', 'R'],
        ['步枪 / 狙击 / 手枪', '1', '2', '3'],
        ['查看战绩', '按住 Tab'],
        ['暂停', 'P', 'Esc'],
      ]
  dialog(
    '操作指南',
    rows
      .map(
        ([l, ...keys]) =>
          '<div class="row">' + l + '<span>' + keys.map((k) => '<kbd>' + k + '</kbd>').join('') + '</span></div>',
      )
      .join('') +
      '<p>你在蓝队，和 3 名电脑队友一起对抗红队。小地图会短暂显示开火的对手。阵亡 2.5 秒后复活，开火会提前结束保护。</p>' +
      (input.touch ? '<p>建议横屏游玩，按住射击键并拖动，可边开火边调整视角。</p>' : ''),
    phase === 'pause' ? pausePanel : close,
  )
}
function settings() {
  const range = (name: string, id: 'volume' | 'sensitivity', min: number) =>
    '<label class="row">' +
    name +
    '<span><input id="' +
    id +
    '" type="range" min="' +
    min +
    '" max="100" value="' +
    p[id] +
    '"><output>' +
    p[id] +
    '</output></span></label>'
  dialog(
    '游戏设置',
    range('音效音量', 'volume', 0) +
      range('视角灵敏度', 'sensitivity', 1) +
      '<label class="row">画面质量<select id="quality"><option value="1">高清 · 动态阴影</option><option value="0">流畅 · 低负载</option></select></label>' +
      '<label class="row">操控方式<select id="controls"><option value="0">键盘鼠标</option><option value="1">触屏</option></select></label>' +
      '<p>设置自动保存在当前浏览器。画面卡顿时，选择流畅模式。</p>' +
      '<div class="actions"><button class="primary" id="done">完成</button></div>',
    phase === 'pause' ? pausePanel : close,
  )
  for (const key of ['volume', 'sensitivity'] as const) {
    const slider = el(key) as HTMLInputElement
    slider.oninput = () => {
      p[key] = Number(slider.value)
      if (key === 'volume') {
        p.muted = false
        soundIcon()
      }
      slider.nextElementSibling!.textContent = slider.value
      persist()
    }
    slider.onchange = () => audio.click()
  }
  const q = el('quality') as HTMLSelectElement,
    controls = el('controls') as HTMLSelectElement
  q.value = String(p.quality)
  q.onchange = () => {
    p.quality = Number(q.value)
    persist()
  }
  controls.value = String(+input.touch)
  controls.onchange = () => {
    input.touch = p.touch = !!Number(controls.value)
    persist()
  }
  el('done').onclick = back
}
function home() {
  phase = 'home'
  close()
  play.hidden = true
  lobby.hidden = false
  el('toast').hidden = true
  startButton.focus({ preventScroll: true })
}
function start() {
  if (phase === 'busy' || phase === 'play') return
  close()
  phase = 'busy'
  startButton.disabled = true
  const label = startButton.querySelector('span')!
  label.textContent = '登舰中'
  play.hidden = false
  // Request mouse capture while the original click still grants user activation.
  input.lock()
  audio.click()
  void preload()
    .then(({ Game }) => {
      game ??= new Game(p, input, audio, finish)
      phase = 'play'
      lobby.hidden = true
      game.start()
    })
    .catch((error) => {
      console.error(error)
      home()
      input.leave()
      dialog('暂时无法进入战场', '<p>请检查网络连接，并在支持 WebGL 2 的浏览器中开启硬件加速后重试。</p>')
    })
    .finally(() => {
      startButton.disabled = false
      label.textContent = '开始战斗'
    })
}
function pause() {
  if (phase !== 'play') return
  phase = 'pause'
  game!.stop()
  pausePanel()
}
function scorePanel([a, b]: Match['score']) {
  return '<div class="result"><b>' + a + '</b>–<b>' + b + '</b></div>'
}
function pausePanel() {
  const m = game!.match
  dialog(
    '战斗暂停',
    scorePanel(m.score) +
      stats([
        ['我的淘汰', m.player.kills],
        ['阵亡', m.player.deaths],
        ['当前连杀', m.player.streak],
      ]) +
      '<div class="row"><button id="how">操作指南</button><button id="options">游戏设置</button></div>' +
      actions('继续战斗', '退出本局'),
    null,
  )
  el('go').onclick = () => {
    close()
    phase = 'play'
    game!.resume()
  }
  el('other').onclick = () => {
    dialog('退出本局', '<p>本局进度将丢失，不计入个人战绩。</p>' + actions('返回大厅', '取消'), pausePanel)
    el('go').onclick = home
    el('other').onclick = pausePanel
  }
  el('how').onclick = guide
  el('options').onclick = settings
}
function finish(m: Match, streak: number) {
  phase = 'over'
  record(p, m, streak)
  persist()
  const [a, b] = m.score
  audio.end(a > b)
  dialog(
    a > b ? '蓝队获胜' : a === b ? '双方战平' : '红队获胜',
    scorePanel(m.score) +
      stats([
        ['我的淘汰', m.player.kills],
        ['阵亡', m.player.deaths],
        ['最高连杀', streak],
      ]) +
      actions('再来一局', '返回大厅'),
    null,
  )
  el('go').onclick = start
  el('other').onclick = home
}
function choices(open = false) {
  el('choices').hidden = !open
  el('difficulty').setAttribute('aria-expanded', String(open))
  el('diff').textContent = names[p.difficulty] + '难度'
  Array.from(el('choices').children).forEach((b, i) => b.classList.toggle('selected', i === p.difficulty))
}
for (const [idx, name] of names.entries()) {
  const button = document.createElement('button')
  button.textContent = name + '难度'
  button.onclick = () => {
    p.difficulty = idx as Difficulty
    choices()
    persist()
    audio.click()
    el('difficulty').focus()
  }
  el('choices').appendChild(button)
}
el('difficulty').onclick = () => choices(el('choices').hidden)
document.addEventListener('click', (e) => {
  if (!el('choices').hidden && !(e.target as Element).closest('.choose')) choices()
})
document.addEventListener('keydown', (e) => {
  if (modal.open || phase !== 'home') return
  if (e.key === 'Escape') choices()
  if (e.key === 'Enter' && document.activeElement === document.body) start()
})
el('guide').onclick = guide
el('settings').onclick = settings
el('stats').onclick = () =>
  dialog(
    '个人战绩',
    stats([
      ['对局', p.matches],
      ['胜场', p.wins],
      ['胜率', p.matches ? Math.round((p.wins * 100) / p.matches) + '%' : '—'],
      ['累计淘汰', p.kills],
      ['单局最高', p.best],
      ['最高连杀', p.streak],
    ]) + '<p>仅记录当前浏览器中已完成的对局。</p>',
  )
el('sound').onclick = () => {
  if (!p.volume) {
    p.volume = 60
    p.muted = false
  } else p.muted = !p.muted
  persist()
  soundIcon()
  audio.click()
}
el('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    toast('浏览器暂不支持网页全屏')
  }
}
document.addEventListener('pointerlockerror', () => {
  if (!input.touch && (phase === 'play' || phase === 'busy'))
    toast('鼠标未锁定，拖动可转向。按 P 暂停并重新进入可重试')
})
if (!document.fullscreenEnabled) el('full').hidden = true
document.onfullscreenchange = () => el('full').replaceChildren(icon(document.fullscreenElement ? 'small' : 'full'))
startButton.onclick = start
choices()
soundIcon()
for (let i = 0; i < 32; i++) {
  const spark = document.createElement('i')
  spark.style.left = Math.random() * 98 + '%'
  spark.style.animationDuration = 3 + Math.random() * 6 + 's'
  spark.style.animationDelay = -Math.random() * 9 + 's'
  el('embers').append(spark)
}
