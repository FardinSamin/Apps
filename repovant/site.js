import { mountDemo } from './demo.js'
import { mountLogin } from './login.js'
import { mountMine } from './mine.js'
import { LOGIN } from './settings.js'

const $ = s => document.querySelector(s)
mountDemo($('#rows'), $('#tally'))
let mine
const login = mountLogin({ app: 'repovant', name: 'REPovant', api: LOGIN, slot: $('#account'), onChange: () => mine?.draw() })
mine = mountMine($('#desk'), $('#said'), () => Boolean(login.on && login.state().me))

// Offline copy. A new version waits until the person asks for it or closes every tab, so nobody's page changes under them.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    const ready = () => { if (reg.waiting && navigator.serviceWorker.controller) $('#fresh').hidden = false }
    ready()
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', ready))
    $('#reload').addEventListener('click', () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
      if (reg.waiting) reg.waiting.postMessage('now'); else location.reload()
    })
  }).catch(() => { /* The page works without its offline copy. */ })
}
