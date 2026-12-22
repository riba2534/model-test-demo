/** 等字形就位。取不到或太慢时不再等，由后备的宋体、楷体顶上 */
export async function fontReady(font: string, text: string, seconds = 2.5): Promise<void> {
  try { await Promise.race([document.fonts.load(font, text), new Promise(ok => setTimeout(ok, seconds * 1000))]) } catch { /* 用后备字体 */ }
}
