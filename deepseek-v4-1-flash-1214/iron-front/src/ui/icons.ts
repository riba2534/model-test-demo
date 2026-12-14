import type { ModuleId, TankClass } from '../types.ts'

/** Inline SVG icon set — all self drawn, no external images. */

const STROKE_OPEN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'

export function svgTankClass(cls: TankClass): string {
  const open = '<svg class="cls-sym" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">'
  if (cls === 'heavy') {
    return `${open}<path d="M12 2.4 21.6 12 12 21.6 2.4 12Z"/><path d="M8.5 8.4v6.8M12 5.8v12.4M15.5 8.4v6.8"/></svg>`
  }
  if (cls === 'medium') {
    return `${open}<path d="M12 2.4 21.6 12 12 21.6 2.4 12Z"/><path d="M8.2 13.4 13.4 8.2M10.5 15.8 15.8 10.5"/></svg>`
  }
  return `${open}<path d="M12 21.4 3.1 4.7h17.8Z"/><path d="M12 3.6v6.4"/></svg>`
}

/** Larger side-profile silhouette for garage cards. */
export function svgTankSilhouette(cls: TankClass): string {
  const open = '<svg class="tank-sil" viewBox="0 0 104 44" fill="none" aria-hidden="true">'
  if (cls === 'heavy') {
    return (
      open +
      '<g fill="currentColor">' +
      '<path d="M8 27.5h88l4 4.5v6H4v-6z" opacity=".32"/>' +
      '<path d="M10 27.5 16 19.5h60l8 3 8 5z"/>' +
      '<path d="M30 19.5 35 10h30l5 9.5z"/>' +
      '<rect x="66" y="11.6" width="34" height="4.2" rx="1.2"/>' +
      '<circle cx="21" cy="34.5" r="3.9" fill="#14170f" opacity=".75"/>' +
      '<circle cx="39" cy="34.5" r="3.9" fill="#14170f" opacity=".75"/>' +
      '<circle cx="57" cy="34.5" r="3.9" fill="#14170f" opacity=".75"/>' +
      '<circle cx="75" cy="34.5" r="3.9" fill="#14170f" opacity=".75"/>' +
      '</g></svg>'
    )
  }
  if (cls === 'medium') {
    return (
      open +
      '<g fill="currentColor">' +
      '<path d="M8 28h84l4 4v5.5H4V32z" opacity=".32"/>' +
      '<path d="M9 28 16 20h48l13 3 12 5z"/>' +
      '<path d="M30 20c3-7.5 9-11 18-11s15 3.5 19 11z"/>' +
      '<rect x="63" y="12.8" width="36" height="3.5" rx="1.1"/>' +
      '<circle cx="20" cy="34.6" r="3.6" fill="#14170f" opacity=".75"/>' +
      '<circle cx="35" cy="34.6" r="3.6" fill="#14170f" opacity=".75"/>' +
      '<circle cx="50" cy="34.6" r="3.6" fill="#14170f" opacity=".75"/>' +
      '<circle cx="65" cy="34.6" r="3.6" fill="#14170f" opacity=".75"/>' +
      '<circle cx="80" cy="34.6" r="3.6" fill="#14170f" opacity=".75"/>' +
      '</g></svg>'
    )
  }
  return (
    open +
    '<g fill="currentColor">' +
    '<path d="M8 28.5h84l4 4v5H4v-5z" opacity=".32"/>' +
    '<path d="M8 28.5 18 21h44l20-3.5 12 7.5v3.5z"/>' +
    '<path d="M25 21 35 11.2h20l9 9.8z"/>' +
    '<rect x="58" y="12.7" width="44" height="3.6" rx="1.2"/>' +
    '<circle cx="20" cy="34.7" r="3.6" fill="#14170f" opacity=".75"/>' +
    '<circle cx="35" cy="34.7" r="3.6" fill="#14170f" opacity=".75"/>' +
    '<circle cx="50" cy="34.7" r="3.6" fill="#14170f" opacity=".75"/>' +
    '<circle cx="65" cy="34.7" r="3.6" fill="#14170f" opacity=".75"/>' +
    '<circle cx="80" cy="34.7" r="3.6" fill="#14170f" opacity=".75"/>' +
    '</g></svg>'
  )
}

export function svgModule(id: ModuleId): string {
  if (id === 'engine') {
    return `${STROKE_OPEN}<rect x="4" y="7.5" width="16" height="10" rx="2"/><path d="M8 7.5V5h4v2.5M15 7.5V5h4v2.5M2.5 11v3H4M20 11v3h-1.5M8 12.5h8M12 10v5"/></svg>`
  }
  if (id === 'track') {
    return `${STROKE_OPEN}<rect x="2.5" y="6.5" width="19" height="11" rx="5.5"/><circle cx="8" cy="12" r="2.1"/><circle cx="12" cy="12" r="2.1"/><circle cx="16" cy="12" r="2.1"/></svg>`
  }
  if (id === 'gun') {
    return `${STROKE_OPEN}<path d="M2.5 9.5h19v3.5h-19z"/><circle cx="13" cy="13" r="4"/><path d="M13 17v3.5M8.5 20.5h9"/></svg>`
  }
  if (id === 'ammo') {
    return `${STROKE_OPEN}<path d="M6.5 20V9.5c0-2.2 1.2-4 2.5-4s2.5 1.8 2.5 4V20zM13 20V9.5c0-2.2 1.2-4 2.5-4s2.5 1.8 2.5 4V20z"/><path d="M4.5 20h15"/></svg>`
  }
  return `${STROKE_OPEN}<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22"/></svg>`
}

export function svgRepair(): string {
  return `${STROKE_OPEN}<rect x="3.5" y="7" width="17" height="13" rx="2"/><path d="M9 7V5h6v2M12 10.5v6M9 13.5h6"/></svg>`
}

export function svgGear(): string {
  return `${STROKE_OPEN}<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>`
}

export function svgHelp(): string {
  return `${STROKE_OPEN}<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.6 2.6 0 1 1 3.8 2.3c-.9.5-1.4 1-1.4 2"/><circle cx="12" cy="17.2" r=".8" fill="currentColor" stroke="none"/></svg>`
}

export function svgClose(): string {
  return `${STROKE_OPEN}<path d="M6 6l12 12M18 6L6 18"/></svg>`
}

export function svgFlag(): string {
  return `${STROKE_OPEN}<path d="M6 21V4M6 4h11l-2 4 2 4H6"/></svg>`
}

export function svgKill(): string {
  return `${STROKE_OPEN}<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/></svg>`
}

export function svgRotate(): string {
  return `${STROKE_OPEN}<path d="M4 12a8 8 0 1 1 2.6 5.9"/><path d="M4 17v-5h5"/></svg>`
}

export function svgCrosshair(): string {
  return `${STROKE_OPEN}<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/></svg>`
}

/** Brand crest: shield, red star and a tank silhouette. */
export function svgBrand(className = 'brand-svg'): string {
  return (
    `<svg class="${className}" viewBox="0 0 64 64" fill="none" aria-hidden="true">` +
    '<path d="M32 3 56 11v21.5C56 46.5 46 55.6 32 60.5 18 55.6 8 46.5 8 32.5V11Z" fill="#12150e" stroke="#d9a441" stroke-width="2.4"/>' +
    '<path d="M32 7.6 51.6 13.8v18.7c0 11.3-8.2 18.8-19.6 23C20.6 51.3 12.4 43.8 12.4 32.5V13.8Z" stroke="rgba(232,226,207,.22)" stroke-width="1"/>' +
    '<path d="M32 12.4l1.9 3.8 4.2.6-3 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3-3 4.2-.6z" fill="#c23a2e"/>' +
    '<rect x="13" y="39.5" width="38" height="5.2" rx="1" fill="#8f9a5b"/>' +
    '<path d="M20 31.5h16l6 8H20z" fill="#d9a441"/>' +
    '<rect x="34" y="33.2" width="18" height="3.2" rx="1" fill="#e8e2cf"/>' +
    '<circle cx="21" cy="47.5" r="3.2" fill="#0d0f0c" stroke="#8f9a5b" stroke-width="1.4"/>' +
    '<circle cx="43" cy="47.5" r="3.2" fill="#0d0f0c" stroke="#8f9a5b" stroke-width="1.4"/>' +
    '</svg>'
  )
}
