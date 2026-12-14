import type { GameUI, UIActions } from '../contracts.ts'
import type { Settings } from '../types.ts'

export function createUI(root: HTMLElement, _actions: UIActions, initial: Settings): GameUI {
  root.textContent = 'IRON FRONT'
  return {
    settings: { ...initial },
    showLoading() {},
    hideLoading() {},
    showGarage() {},
    updateGarageSelection() {},
    hideGarage() {},
    showBattle() {},
    hideBattle() {},
    update() {},
    showPause() {},
    showResults() {},
    hideResults() {},
    toast() {},
    dispose() {
      root.textContent = ''
    },
  }
}
