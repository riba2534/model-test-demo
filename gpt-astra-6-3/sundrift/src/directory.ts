import { dist, type Game } from './game'
import { jobs } from './jobs'
import { cost, nearbyStation, service, stations, upgrades, type Station } from './garage'

const paths = [
  'M3 16V9l2-4h14l2 4v7H3Zm0-6h18M6 13h2m8 0h2M5 16v3m14-3v3M10 3h4',
  'M3 7l9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5M12 12v10M7 5l9 5v4',
  'M4 17a9 9 0 1 1 16 0M12 13l5-6M4 20h16M3 12h2m14 0h2m-9-9v2',
  'M13 6a2 2 0 1 0 0-4 2 2 0 1 0 0 4ZM4 11l5-3h5l3 4h4M13 8l-3 6 5 2-1 6M10 14l-4 5H2',
]
const money = (amount: number) => '$' + amount.toLocaleString('en-US')
const names = { garage: '修复', food: '补给', fuel: '加满氮气' }
const el = (id: string) => document.getElementById(id)!
function add(id: string, html: string, fn: () => void) {
  const button = document.createElement('button')
  button.innerHTML = html
  button.onclick = fn
  el(id).append(button)
  return button
}
export function directory(g: Game, resume: () => void) {
  function navigate(s: Station) {
    g.select(-1)
    g.pin = s
    g.say('已导航至' + s.name)
    resume()
  }
  function closest(kind: Station['kind']) {
    return stations.filter((s) => s.kind === kind).sort((a, b) => dist(a, g.player) - dist(b, g.player))[0]
  }
  el('near').onclick = () => service(g, -1)
  const near = el('near')
  let prompt = ''
  function draw() {
    const station = nearbyStation(g)
    near.hidden = !station || !!g.fight.opponent || !g.fight.hp
    if (near.hidden || !station) return
    const key = matchMedia('(pointer:coarse),(max-width:850px)').matches ? '' : 'E · '
    const action =
      !g.driver && station.kind !== 'food' ? '驾车使用' : names[station.kind] + ' ' + money(cost(g))
    const value = key + station.name + ' · ' + action
    if (prompt !== value) near.textContent = prompt = value
  }
  function refresh() {
    for (const id of ['services', 'upgrades', 'jobs']) el(id).replaceChildren()
    el('driftBest').textContent = '最远漂移 ' + (g.data.driftBest ?? 0) + ' 米'
    const done = g.data.jobs ?? []
    el('cleared').textContent = '已完成 ' + done.reduce((n, v) => n + v, 0) + ' 单'
    for (const [i, job] of jobs.entries()) {
      const active = g.jobs.id === i
      const html =
        '<svg viewBox="0 0 24 24"><path d="' +
        paths[i] +
        '"/></svg><div>' +
        job.name +
        (done[i] ? ' · ' + done[i] + ' 次' : '') +
        '<small>' +
        job.detail +
        '</small></div><b>' +
        (active ? '进行中' : money(job.cash)) +
        '</b>'
      const button = add('jobs', html, () => {
        if (!active) g.startJob(i)
        resume()
      })
      button.classList.toggle('active', active)
    }
    const local = nearbyStation(g)
    const garage = closest('garage')
    for (const kind of ['garage', 'food', 'fuel'] as const) {
      const s = closest(kind)
      const here = local === s
      const description = here ? names[kind] + ' ' + money(cost(g)) : Math.ceil(dist(g.player, s)) + ' 米'
      add('services', s.name + '<b>' + description + '</b>', () => {
        if (!here) navigate(s)
        else {
          service(g, -1)
          resume()
        }
      })
    }
    const here = local?.kind === 'garage'
    el('shopHelp').textContent = here ? '选择升级 · 对所有车辆生效' : '选择升级可导航至车房'
    for (const [i, u] of upgrades.entries()) {
      const owned = g.data.upgrades?.includes(i)
      const button = add(
        'upgrades',
        '<div>' +
          u.name +
          '<small>' +
          u.detail +
          '</small></div><b>' +
          (owned ? '已安装' : money(u.cash)) +
          '</b>',
        () => {
          if (!here) navigate(garage)
          else {
            service(g, i)
            resume()
          }
        }
      )
      button.disabled = !!owned
    }
  }
  return { draw, refresh }
}
