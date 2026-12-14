import '@fontsource/teko/500.css'
import '@fontsource/teko/600.css'
import '@fontsource/teko/700.css'
import './style.css'

import type { GameUI, UIActions } from '../contracts.ts'
import type { Settings } from '../types.ts'
import { createEl } from './dom.ts'
import { createGarage } from './garage.ts'
import { createHud } from './hud.ts'
import { createOverlays } from './overlays.ts'
import { loadSettings, saveSettings } from './pure.ts'

export function createUI(root: HTMLElement, actions: UIActions, initial: Settings): GameUI {
  const container = createEl('div', 'ui-root')
  root.appendChild(container)

  const settings: Settings = loadSettings(initial)
  let unlocked = false
  let paused = false

  function unlock(): void {
    if (unlocked) return
    unlocked = true
    actions.onUnlockAudio()
  }

  function commitSettings(): void {
    saveSettings(settings)
    actions.onSettingsChange({ ...settings })
  }

  const hud = createHud(container, () => settings)

  const overlays = createOverlays(container, actions, {
    settings,
    commitSettings,
    onModalChange: (open) => {
      hud.setBlocked(paused || open)
    },
    unlock,
  })

  const garage = createGarage(container, actions, {
    openSettings: () => overlays.openModal('settings'),
    openHelp: () => overlays.openModal('help'),
    unlock,
  })

  // Unlock Web Audio on the first pointer / key gesture anywhere inside the UI.
  const onGesture = () => unlock()
  container.addEventListener('pointerdown', onGesture, true)
  container.addEventListener('keydown', onGesture, true)

  return {
    get settings(): Settings {
      return settings
    },
    showLoading(progress: number, label: string) {
      overlays.showLoading(progress, label)
    },
    hideLoading() {
      overlays.hideLoading()
    },
    showGarage(selected) {
      overlays.hideResults()
      overlays.showPause(false)
      paused = false
      overlays.closeModal()
      hud.setBlocked(false)
      garage.show(selected)
    },
    updateGarageSelection(selected) {
      garage.updateSelection(selected)
    },
    hideGarage() {
      garage.hide()
      overlays.closeModal()
    },
    showBattle(player, tanks) {
      garage.hide()
      overlays.closeModal()
      overlays.hideResults()
      overlays.showPause(false)
      paused = false
      hud.setBlocked(false)
      hud.show(player, tanks)
    },
    hideBattle() {
      hud.hide()
      paused = false
      overlays.showPause(false)
      overlays.closeModal()
      hud.setBlocked(false)
    },
    update(frame) {
      hud.update(frame)
    },
    showPause(show: boolean) {
      paused = show
      overlays.showPause(show)
      hud.setBlocked(show || overlays.isModalOpen())
    },
    showResults(result) {
      overlays.showResults(result)
      hud.setBlocked(true)
    },
    hideResults() {
      overlays.hideResults()
      hud.setBlocked(paused || overlays.isModalOpen())
    },
    toast(text, kind) {
      overlays.toast(text, kind)
    },
    dispose() {
      container.removeEventListener('pointerdown', onGesture, true)
      container.removeEventListener('keydown', onGesture, true)
      hud.dispose()
      garage.dispose()
      overlays.dispose()
      container.remove()
    },
  }
}
