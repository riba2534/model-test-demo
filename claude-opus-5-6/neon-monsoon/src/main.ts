import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import '@fontsource/zcool-qingke-huangyou'
import './ui/style.css'
import { App } from './app.ts'

const app = new App(document.querySelector('#view')!, document.querySelector('#ui')!)
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { app })
app.boot().catch((e: unknown) => {
  console.error(e)
  const p = document.querySelector('#loadmsg')
  if (p) p.textContent = e instanceof Error && e.message.startsWith('WebGL') ? e.message : '启动失败，请刷新页面重试。'
})
