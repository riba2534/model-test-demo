export type ShellType = 'AP' | 'APCR' | 'HE'

export interface ShellSpec {
  type: ShellType
  name: string
  short: string
  damage: number
  penetration: number
  velocity: number
  /** degrees of shell normalization applied to impact angle */
  normalization: number
  /** HE splash radius in meters, 0 for non-HE */
  splash: number
}

export type TankClass = 'medium' | 'heavy' | 'td'
export type Nation = 'ussr' | 'germany'
export type VehicleId = 't34_85' | 'is2' | 'su100' | 'panther' | 'tiger1' | 'jagdpanther'

export interface ArmorValues {
  /** millimeters; effective value at face-on impact (slope already folded in) */
  front: number
  side: number
  rear: number
  top: number
}

export interface Hitbox {
  cx: number
  cy: number
  cz: number
  sx: number
  sy: number
  sz: number
}

export interface GunSpec {
  caliber: number
  /** AP nominal damage */
  damage: number
  /** AP penetration in mm at 100 m */
  penetration: number
  /** AP muzzle velocity m/s */
  velocity: number
  /** seconds between shots */
  reload: number
  /** seconds to fully settle aim dispersion */
  aimTime: number
  /** base dispersion in degrees (full circle radius) */
  dispersion: number
  /** gun depression in degrees (negative number) */
  elevationMin: number
  /** gun elevation in degrees */
  elevationMax: number
  /** turret traverse speed in degrees per second */
  traverse: number
  /** half arc in radians if turret is limited (TD casemate), 0 = unlimited */
  traverseArc: number
}

export interface MobilitySpec {
  /** forward max speed in km/h */
  maxSpeed: number
  /** reverse max speed in km/h */
  reverseSpeed: number
  /** forward acceleration in m/s^2 */
  accel: number
  /** hull traverse speed in degrees per second */
  traverseSpeed: number
}

export interface Livery {
  base: string
  secondary: string
  accent: string
  track: string
  marking: 'star' | 'cross'
  markingColor: string
}

export interface TankSpec {
  id: VehicleId
  name: string
  nameEn: string
  nation: Nation
  cls: TankClass
  clsName: string
  tier: string
  description: string
  hp: number
  armor: { hull: ArmorValues; turret: ArmorValues }
  /** hit volumes in tank-local space: x right/left, y up from ground, z forward; box centered at (cx, cy, cz) */
  hitbox: {
    hull: Hitbox
    /** turret / casemate box; rotates around vertical axis at (0, *, turretPivotZ) */
    turret: Hitbox
    turretPivotZ: number
    /** muzzle position at turretYaw = 0, gunPitch = 0 */
    muzzle: { y: number; z: number }
  }
  dimensions: {
    /** hull length in meters (no gun) */
    length: number
    /** overall width including tracks and fenders */
    width: number
    /** overall height ground to turret roof */
    height: number
  }
  gun: GunSpec
  mobility: MobilitySpec
  /** view range in meters */
  viewRange: number
  /** base camouflage value 0..1 (higher = harder to spot) */
  camo: number
  weight: number
  crew: number
  /** 0..100 radar bars for UI */
  bars: { firepower: number; armor: number; mobility: number; view: number }
  ammo: Record<ShellType, number>
  livery: Livery
}

export function shellSpec(tank: TankSpec, type: ShellType): ShellSpec {
  const g = tank.gun
  if (type === 'AP') {
    return {
      type,
      name: '穿甲弹',
      short: 'AP',
      damage: g.damage,
      penetration: g.penetration,
      velocity: g.velocity,
      normalization: 5,
      splash: 0,
    }
  }
  if (type === 'APCR') {
    return {
      type,
      name: '硬芯穿甲弹',
      short: 'APCR',
      damage: Math.round(g.damage * 0.88),
      penetration: Math.round(g.penetration * 1.28),
      velocity: g.velocity * 1.22,
      normalization: 2,
      splash: 0,
    }
  }
  return {
    type,
    name: '高爆弹',
    short: 'HE',
    damage: Math.round(g.damage * 1.25),
    penetration: Math.round(g.caliber * 1.15),
    velocity: g.velocity * 0.78,
    normalization: 0,
    splash: 3.6,
  }
}

const ussrLivery = (base: string, secondary: string): Livery => ({
  base,
  secondary,
  accent: '#3a4a2e',
  track: '#2a2924',
  marking: 'star',
  markingColor: '#c23a2e',
})

const germanLivery = (base: string, secondary: string, accent = '#4a4f40'): Livery => ({
  base,
  secondary,
  accent,
  track: '#2a2924',
  marking: 'cross',
  markingColor: '#e6e1d2',
})

export const VEHICLES: Record<VehicleId, TankSpec> = {
  t34_85: {
    id: 't34_85',
    name: 'T-34-85',
    nameEn: 'T-34-85',
    nation: 'ussr',
    cls: 'medium',
    clsName: '中型坦克',
    tier: 'VII',
    description:
      '苏联中型坦克的集大成之作。倾斜装甲与宽履带带来出色的机动能力，85 毫米炮在中等距离上均衡可靠。适合游走支援、抢占要点，切忌正面硬撼重坦。',
    hp: 1100,
    armor: {
      hull: { front: 75, side: 45, rear: 40, top: 18 },
      turret: { front: 90, side: 60, rear: 50, top: 16 },
    },
    hitbox: {
      hull: { cx: 0, cy: 0.95, cz: 0, sx: 3.0, sy: 1.2, sz: 6.0 },
      turret: { cx: 0, cy: 2.025, cz: 0.35, sx: 2.2, sy: 0.95, sz: 2.5 },
      turretPivotZ: 0.35,
      muzzle: { y: 2.0, z: 5.2 },
    },
    dimensions: { length: 6.1, width: 3.0, height: 2.55 },
    gun: {
      caliber: 85,
      damage: 180,
      penetration: 120,
      velocity: 792,
      reload: 5.4,
      aimTime: 2.0,
      dispersion: 0.34,
      elevationMin: -5,
      elevationMax: 25,
      traverse: 40,
      traverseArc: 0,
    },
    mobility: { maxSpeed: 40, reverseSpeed: 15, accel: 2.7, traverseSpeed: 36 },
    viewRange: 330,
    camo: 0.27,
    weight: 32,
    crew: 5,
    bars: { firepower: 62, armor: 48, mobility: 76, view: 70 },
    ammo: { AP: 26, APCR: 8, HE: 6 },
    livery: ussrLivery('#4d5e3a', '#3d4c2f'),
  },
  is2: {
    id: 'is2',
    name: 'IS-2',
    nameEn: 'IS-2',
    nation: 'ussr',
    cls: 'heavy',
    clsName: '重型坦克',
    tier: 'VII',
    description:
      '搭载 122 毫米加农炮的重型突破坦克。单发伤害惊人，箭簇形车首拥有优秀的防护；但装填缓慢、炮控迟缓，需要耐心选择每一次开火的时机。',
    hp: 1750,
    armor: {
      hull: { front: 120, side: 90, rear: 60, top: 28 },
      turret: { front: 115, side: 90, rear: 60, top: 25 },
    },
    hitbox: {
      hull: { cx: 0, cy: 0.95, cz: 0, sx: 3.1, sy: 1.2, sz: 6.6 },
      turret: { cx: 0, cy: 2.075, cz: 0.25, sx: 2.4, sy: 1.05, sz: 2.8 },
      turretPivotZ: 0.25,
      muzzle: { y: 2.1, z: 5.7 },
    },
    dimensions: { length: 6.7, width: 3.1, height: 2.62 },
    gun: {
      caliber: 122,
      damage: 390,
      penetration: 175,
      velocity: 781,
      reload: 11.5,
      aimTime: 3.0,
      dispersion: 0.42,
      elevationMin: -3,
      elevationMax: 20,
      traverse: 22,
      traverseArc: 0,
    },
    mobility: { maxSpeed: 34, reverseSpeed: 12, accel: 2.0, traverseSpeed: 26 },
    viewRange: 320,
    camo: 0.15,
    weight: 46,
    crew: 4,
    bars: { firepower: 90, armor: 80, mobility: 38, view: 64 },
    ammo: { AP: 18, APCR: 6, HE: 6 },
    livery: ussrLivery('#455736', '#36452a'),
  },
  su100: {
    id: 'su100',
    name: 'SU-100',
    nameEn: 'SU-100',
    nation: 'ussr',
    cls: 'td',
    clsName: '自行反坦克炮',
    tier: 'VII',
    description:
      '基于 T-34 底盘打造的无炮塔歼击车，100 毫米舰炮衍生主炮拥有出色的穿深与精度。射界有限，应提前摆正车体，在二线用火力封锁通道。',
    hp: 1150,
    armor: {
      hull: { front: 110, side: 45, rear: 40, top: 18 },
      turret: { front: 95, side: 45, rear: 40, top: 16 },
    },
    hitbox: {
      hull: { cx: 0, cy: 0.95, cz: 0, sx: 3.0, sy: 1.2, sz: 6.0 },
      turret: { cx: 0, cy: 2.05, cz: 0.05, sx: 2.5, sy: 1.0, sz: 2.6 },
      turretPivotZ: 0.05,
      muzzle: { y: 2.05, z: 5.6 },
    },
    dimensions: { length: 6.1, width: 3.0, height: 2.55 },
    gun: {
      caliber: 100,
      damage: 390,
      penetration: 175,
      velocity: 895,
      reload: 7.4,
      aimTime: 2.2,
      dispersion: 0.3,
      elevationMin: -4,
      elevationMax: 20,
      traverse: 16,
      traverseArc: 0.22,
    },
    mobility: { maxSpeed: 48, reverseSpeed: 15, accel: 2.8, traverseSpeed: 30 },
    viewRange: 340,
    camo: 0.33,
    weight: 31,
    crew: 4,
    bars: { firepower: 86, armor: 52, mobility: 60, view: 76 },
    ammo: { AP: 22, APCR: 8, HE: 6 },
    livery: ussrLivery('#50603c', '#3a492c'),
  },
  panther: {
    id: 'panther',
    name: '黑豹',
    nameEn: 'Panther',
    nation: 'germany',
    cls: 'medium',
    clsName: '中型坦克',
    tier: 'VII',
    description:
      '德军中型坦克的巅峰之作。长身管 75 毫米炮穿深惊人、精度极高，倾斜首上装甲防御可靠，但侧后装甲薄弱且转向不佳。',
    hp: 1250,
    armor: {
      hull: { front: 115, side: 40, rear: 40, top: 16 },
      turret: { front: 100, side: 45, rear: 45, top: 16 },
    },
    hitbox: {
      hull: { cx: 0, cy: 0.95, cz: 0, sx: 3.4, sy: 1.2, sz: 6.8 },
      turret: { cx: 0, cy: 2.025, cz: 0.3, sx: 2.3, sy: 0.95, sz: 2.7 },
      turretPivotZ: 0.3,
      muzzle: { y: 2.0, z: 5.6 },
    },
    dimensions: { length: 6.9, width: 3.4, height: 2.55 },
    gun: {
      caliber: 75,
      damage: 240,
      penetration: 150,
      velocity: 1000,
      reload: 6.0,
      aimTime: 2.0,
      dispersion: 0.3,
      elevationMin: -8,
      elevationMax: 20,
      traverse: 32,
      traverseArc: 0,
    },
    mobility: { maxSpeed: 46, reverseSpeed: 15, accel: 2.5, traverseSpeed: 30 },
    viewRange: 330,
    camo: 0.25,
    weight: 45,
    crew: 5,
    bars: { firepower: 72, armor: 62, mobility: 66, view: 70 },
    ammo: { AP: 24, APCR: 8, HE: 6 },
    livery: germanLivery('#6a6d60', '#50534a'),
  },
  tiger1: {
    id: 'tiger1',
    name: '虎式',
    nameEn: 'Tiger I',
    nation: 'germany',
    cls: 'heavy',
    clsName: '重型坦克',
    tier: 'VII',
    description:
      '传奇的德军重型坦克。88 毫米炮兼顾威力与精度，车体与炮塔四周装甲均衡厚重；代价是庞大的体型与迟缓的机动。',
    hp: 1700,
    armor: {
      hull: { front: 100, side: 82, rear: 82, top: 26 },
      turret: { front: 100, side: 82, rear: 82, top: 26 },
    },
    hitbox: {
      hull: { cx: 0, cy: 0.95, cz: 0, sx: 3.55, sy: 1.2, sz: 6.2 },
      turret: { cx: 0, cy: 2.1, cz: 0.2, sx: 2.4, sy: 1.0, sz: 2.6 },
      turretPivotZ: 0.2,
      muzzle: { y: 2.05, z: 5.7 },
    },
    dimensions: { length: 6.3, width: 3.55, height: 2.65 },
    gun: {
      caliber: 88,
      damage: 240,
      penetration: 155,
      velocity: 773,
      reload: 7.6,
      aimTime: 2.3,
      dispersion: 0.36,
      elevationMin: -8,
      elevationMax: 17,
      traverse: 26,
      traverseArc: 0,
    },
    mobility: { maxSpeed: 38, reverseSpeed: 12, accel: 2.1, traverseSpeed: 24 },
    viewRange: 330,
    camo: 0.15,
    weight: 57,
    crew: 5,
    bars: { firepower: 74, armor: 84, mobility: 42, view: 70 },
    ammo: { AP: 24, APCR: 8, HE: 6 },
    livery: germanLivery('#8a7c54', '#6d6242'),
  },
  jagdpanther: {
    id: 'jagdpanther',
    name: '猎豹',
    nameEn: 'Jagdpanther',
    nation: 'germany',
    cls: 'td',
    clsName: '自行反坦克炮',
    tier: 'VII',
    description:
      '基于黑豹底盘的重型歼击车，88 毫米长身管炮足以击穿任何对手的正面装甲。正面防护极佳，但射界狭窄、侧后脆弱。',
    hp: 1300,
    armor: {
      hull: { front: 130, side: 40, rear: 40, top: 20 },
      turret: { front: 100, side: 45, rear: 40, top: 18 },
    },
    hitbox: {
      hull: { cx: 0, cy: 0.95, cz: 0, sx: 3.4, sy: 1.2, sz: 6.8 },
      turret: { cx: 0, cy: 2.15, cz: 0.15, sx: 2.5, sy: 1.0, sz: 2.6 },
      turretPivotZ: 0.15,
      muzzle: { y: 2.1, z: 6.0 },
    },
    dimensions: { length: 6.9, width: 3.4, height: 2.65 },
    gun: {
      caliber: 88,
      damage: 240,
      penetration: 175,
      velocity: 1000,
      reload: 7.0,
      aimTime: 2.1,
      dispersion: 0.3,
      elevationMin: -5,
      elevationMax: 18,
      traverse: 14,
      traverseArc: 0.2,
    },
    mobility: { maxSpeed: 46, reverseSpeed: 14, accel: 2.5, traverseSpeed: 28 },
    viewRange: 350,
    camo: 0.34,
    weight: 46,
    crew: 5,
    bars: { firepower: 88, armor: 70, mobility: 64, view: 78 },
    ammo: { AP: 24, APCR: 8, HE: 6 },
    livery: germanLivery('#5d6553', '#474e40', '#3b4136'),
  },
}

export const PLAYABLE_VEHICLES: VehicleId[] = ['t34_85', 'is2', 'su100']

/** 6 bot allies that fill the rest of the player's team (player takes the 7th slot). */
export const ALLY_BOT_LINEUP: VehicleId[] = ['t34_85', 't34_85', 'is2', 'is2', 'su100', 'su100']

export const ENEMY_LINEUP: VehicleId[] = ['panther', 'panther', 'panther', 'tiger1', 'tiger1', 'jagdpanther', 'jagdpanther']

export const ALLY_NAMES = ['白桦', '红星', '铁锤', '风雪', '远山', '晨星']
export const ENEMY_NAMES = ['灰狼', '黑鹰', '风暴', '猎豹', '山猫', '雷霆', '寒鸦']

export const SHELL_ORDER: ShellType[] = ['AP', 'APCR', 'HE']
