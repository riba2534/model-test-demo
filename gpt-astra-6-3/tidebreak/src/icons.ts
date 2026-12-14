import {
  Volume2,
  VolumeX,
  Settings,
  Maximize,
  Minimize,
  SignalHigh,
  Ship,
  ChevronDown,
  Keyboard,
  Medal,
  LocateFixed,
  Crosshair,
  Scan,
  ArrowBigUp,
  RefreshCw,
  ArrowLeftRight,
  Pause,
  List,
  X,
  createElement,
  type IconNode,
} from 'lucide'
const icons: Record<string, IconNode> = {
  volume: Volume2,
  mute: VolumeX,
  gear: Settings,
  full: Maximize,
  small: Minimize,
  ship: Ship,
  level: SignalHigh,
  down: ChevronDown,
  keyboard: Keyboard,
  medal: Medal,
  location: LocateFixed,
  target: Crosshair,
  aim: Scan,
  jump: ArrowBigUp,
  reload: RefreshCw,
  swap: ArrowLeftRight,
  pause: Pause,
  list: List,
  close: X,
}
export function icon(name: string) {
  return createElement(icons[name], { 'stroke-width': 1.9, 'aria-hidden': 'true' })
}
export const el = (id: string) => document.getElementById(id)!
export function initIcons() {
  for (const i of document.querySelectorAll<HTMLElement>('[data-icon]')) i.append(icon(i.dataset.icon!))
}
