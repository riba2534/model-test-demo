/** 等字形就位。取不到或太慢时不再等，由后备的宋体、楷体顶上 */
export async function fontReady(font: string, text: string, seconds = 2.5): Promise<void> {
  try { await Promise.race([document.fonts.load(font, text), new Promise(ok => setTimeout(ok, seconds * 1000))]) } catch { /* 用后备字体 */ }
}

/** 片头用到的字形：题名的行书与旗阵的粗宋。字体清单有几百条，单独去取，不挡住第一眼 */
export async function titleFonts(brush: () => void): Promise<void> {
  const list = import('./fonts.ts').catch(e => console.warn('字体清单没有取到，用后备字体', e))
  await Promise.race([list, new Promise(ok => setTimeout(ok, 4000))])
  await Promise.all([fontReady('400 40px "Ma Shan Zheng"', '秦一号').then(brush), fontReady('900 64px "Noto Serif SC"', '秦一号推演三日')])
}
