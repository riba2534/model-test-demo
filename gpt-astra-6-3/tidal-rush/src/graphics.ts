import {
  createElement,
  Settings,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Gamepad2,
  Trophy,
  X,
  Timer,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  Check,
  House,
  Pause,
  Camera,
  Play,
  Zap,
  MapPin,
  CarFront,
  MoveHorizontal,
} from 'lucide'

const icons = {
  Settings,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Gamepad2,
  Trophy,
  X,
  Timer,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  Check,
  House,
  Pause,
  Camera,
  Play,
  Zap,
  MapPin,
  CarFront,
  MoveHorizontal,
}
export function icon(key: keyof typeof icons) {
  return createElement(icons[key], { 'aria-hidden': 'true', 'stroke-width': 2.2 }).outerHTML
}
export const flag = `<svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><g transform="translate(10 3) skewX(-13)"><path d="M0 0H3V34H0z"/><path d="M4 1Q10 -1 17 1T30 1V22Q24 24 17 22T4 22Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 1h6.5v7H17V1l6.5 1v7l6.5-1v7l-6.5 1V9L17 8v7l6.5 1v7L17 22v-7l-6.5-1v7L4 22v-7l6.5-1V7L4 8Z"/></g></svg>`
export const helmet = `<svg viewBox="0 0 68 68" aria-hidden="true"><defs>
<linearGradient id="metal" x2=".3" y2="1"><stop stop-color="white"/><stop offset=".56" stop-color="#e1f6ff"/><stop offset="1" stop-color="#829fd4"/></linearGradient>
<linearGradient id="visor" x2="1" y2=".2"><stop stop-color="#0087ff"/><stop offset=".36" stop-color="#36dcff"/><stop offset=".46" stop-color="#124eec"/><stop offset="1" stop-color="#031338"/></linearGradient></defs>
<path d="M4 62l12-12C1 29 14 8 34 8q20 0 24 20l-2 10 5 15-26 7-4 4z" fill="#051943" stroke="#061637" stroke-width="4" stroke-linejoin="round"/>
<path d="M12 40Q5 12 35 9q17 0 22 17l-22 2-3 9 13 6 11-2 4 11-28 6-14-10Z" fill="url(#metal)"/>
<path d="M11 31l12-5 8-9 18-3 5 5-16 2-13 13-12 6Zm2 11 14-5 12 8-14 5-7-2z" fill="#1363ff"/>
<path d="M28 30q12-7 29-6l1 15q-17 5-28-1Z" fill="url(#visor)" stroke="#021533" stroke-width="3"/>
<path d="M38 29l15-2-8 3z" fill="white"/><circle cx="28" cy="34" r="4" fill="#273459" stroke="#08142e" stroke-width="2"/><circle cx="28" cy="34" r="1.6" fill="#ffec00"/>
<path d="M36 49l9-2 4 4-12 3zM51 45l5-1 1 3-5 1z" fill="#061638"/></svg>`

// Original two-line race lettering. Drawn as paths to keep its silhouette across platforms.
export const wordmark = `<svg role="img" aria-label="TIDAL RUSH" viewBox="0 0 518 251" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="silver" x2="0" y2="1"><stop offset=".53" stop-color="white"/><stop offset="1" stop-color="#c5edff"/></linearGradient>
<linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fff632"/><stop offset=".6" stop-color="#ffe505"/><stop offset="1" stop-color="#ffb700"/></linearGradient>
<g id="tidal" fill-rule="evenodd">
<path d="M4 0H112V27H76V101H37V27H0Z M118 0H157V101H118Z"/>
<path d="M165 0H253Q280 0 280 26V74Q280 101 253 101H165ZM204 26V75H231Q240 75 240 67V34Q240 26 231 26Z"/>
<path d="M274 101L313 0H371L406 101H365L360 83H321L315 101ZM329 59H352L342 23Z"/>
<path d="M410 0H449V73H505L495 101H410Z"/>
</g>
<g id="rush" fill-rule="evenodd">
<path d="M0 0H99Q128 0 128 25V42Q128 62 105 65L134 109H86L62 71H43V109H0ZM43 26V47H77Q85 47 85 41V32Q85 26 77 26Z"/>
<path d="M137 0H179V72Q179 80 187 80H212Q220 80 220 72V0H262V80Q262 109 232 109H167Q137 109 137 80Z"/>
<path d="M397 0L389 27H321Q311 27 311 34Q311 39 320 40L365 43Q393 46 393 68V82Q393 109 362 109H264L272 80H341Q351 80 351 74Q351 68 342 67L298 64Q269 62 269 40V28Q269 0 299 0Z"/>
<path d="M403 0H445V38H482V0H524V109H482V68H445V109H403Z"/>
</g></defs>
<g transform="translate(85 24) rotate(-4) skewX(-17) scale(.82 .94)">
<g fill="#00247a" stroke="#021952" stroke-width="12" stroke-linejoin="round" transform="translate(1 8)"><use href="#tidal"/><use href="#rush" y="108"/></g>
<use href="#tidal" fill="url(#silver)"/><use href="#rush" y="108" fill="url(#sun)"/>
<path fill="white" d="M-81 3H9L6 13ZM-45 18H5L4 24ZM-35 38H51L46 43Z"/>
<path fill="#ffdf09" d="M-76 110H8L9 122ZM-56 129H5V136ZM-18 143H6V147Z"/>
</g></svg>`
