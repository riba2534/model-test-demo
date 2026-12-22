export type MusicState = 'silent' | 'dawn' | 'gate' | 'command' | 'run' | 'night' | 'result' | 'syzygy' | 'end'

/** 全部声音由 Web Audio 实时合成。start 之前调用任何方法都不能报错 */
export interface Sound {
  /** 在用户手势里调用，可重复调用 */
  start(): Promise<void>
  suspend(): void
  resume(): void
  setVolume(master: number, music: number): void
  /** 推进自动化，每帧调用 */
  update(dt: number): void

  music(state: MusicState): void
  /** 持续声，0–1，每帧可调 */
  wind(amount: number): void
  /** 万旗招展：随翻转密度起伏的布帛声 */
  flags(amount: number): void
  hoof(amount: number): void
  fire(amount: number): void
  /** 三日凌空时的低频轰鸣与地裂 */
  rumble(amount: number): void
  /** 人群低语与甲胄声 */
  crowd(amount: number): void

  /** 大鼓。strength 0–1 */
  drum(strength: number, delay?: number): void
  /** 六通鼓中的一拍，phase 0–5，音色与音高可区分 */
  beat(phase: number, strength: number): void
  bell(degree: number, strength: number, delay?: number): void
  horn(kind: 'call' | 'answer' | 'alarm'): void
  /** 千人合唱式的传令，syllables 为拼音音节，例如 ['cheng','ji','suan','ji','dui','lie']；返回时长（秒） */
  chorus(syllables: readonly string[], options?: { size?: number; distance?: number; delay?: number }): number
  cheer(strength: number): void
  sword(): void
  /** 一声令下，近处一面旗的响动 */
  flag(pan?: number): void
  scroll(): void
  ui(kind: 'hover' | 'click' | 'confirm' | 'error' | 'type'): void
}
