import { APPS, NAME, LOGIN_SERVER } from './settings.js'
import { has, makeBackup, putBack, readBackup } from './work.js'

const $ = s => document.querySelector(s), DAY = 86_400_000
const el = (tag, props = {}, ...children) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (v === undefined || v === false) continue; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v); n.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false)); return n }
const keep = { get(k) { try { return JSON.parse(localStorage.getItem('home:' + k)) } catch { return null } }, set(k, v) { try { localStorage.setItem('home:' + k, JSON.stringify(v)) } catch { /* Only a convenience. */ } } }
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
const and = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`
const size = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`
const date = at => new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long', ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
function ago(at) {
  const m = Math.floor((Date.now() - at) / 60_000), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY)
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : days <= 0 ? `${many(Math.floor(m / 60), 'hour')} ago` : days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : `on ${date(at)}`
}
let hush; const say = text => { const s = $('#said'); s.textContent = text; s.classList.add('show'); clearTimeout(hush); hush = setTimeout(() => s.classList.remove('show'), 5000) }
const mine = APPS.filter(a => a.saves), standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

/* Where you were */
const opened = () => { const o = keep.get('opened'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {} }
document.addEventListener('click', e => { const a = e.target.closest('a[data-app]'); if (a) keep.set('opened', { ...opened(), [a.dataset.app]: Date.now() }) })
document.addEventListener('auxclick', e => { const a = e.target.closest('a[data-app]'); if (a && e.button === 1) keep.set('opened', { ...opened(), [a.dataset.app]: Date.now() }) })
function recent() {
  const o = opened(), list = APPS.filter(a => Number.isFinite(o[a.id])).sort((a, b) => o[b.id] - o[a.id]).slice(0, 3)
  $('#recent').hidden = !list.length; document.documentElement.classList.toggle('back', list.length > 0)
  $('#recent ul').replaceChildren(...list.map(a => el('li', {}, el('a', { href: a.url, 'data-app': a.id }, el('strong', {}, a.name), el('span', {}, ago(o[a.id]))))))
}

/* Windows */
function open(title, ...body) {
  const d = el('dialog', { 'aria-labelledby': 'd-title' }), show = (t, ...b) => { d.replaceChildren(el('header', {}, el('h2', { id: 'd-title', tabindex: '-1' }, t), el('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => d.close() }, '×')), ...b.flat().filter(Boolean)); d.querySelector('h2').focus() }
  document.body.append(d); d.addEventListener('close', () => { if (!d.dataset.busy) d.remove() }); d.addEventListener('cancel', e => { if (d.dataset.busy) e.preventDefault() }); d.showModal(); show(title, ...body)
  return { d, show, busy: on => { if (on) d.dataset.busy = 'yes'; else delete d.dataset.busy; const x = d.querySelector('.x'); if (x) x.hidden = on } }
}
const p = (...t) => el('p', {}, ...t), row = (...b) => el('div', { class: 'row' }, ...b), button = (label, f, cls = '') => el('button', { type: 'button', class: cls || undefined, onclick: f }, label)

/* Backup */
const states = async () => {
  const at = keep.get('backup'); if (Number.isFinite(at)) $('#backup-state').textContent = `Last backup: ${ago(at)}.`
}
let working = false
$('#backup').addEventListener('click', async () => {
  if (working) return; working = true
  const b = $('#backup'), was = b.textContent; b.disabled = true
  try {
    const r = await makeBackup(mine, a => { b.textContent = `Copying ${a.name}` })
    if (!r.file) return void open('Nothing to back up yet', p(r.left.length ? `${and(r.left)} could not be copied. Save a backup inside each of them.` : 'Your apps have not saved anything in this browser so far.'))
    const d = new Date(), name = `home-backup-${[d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-')}.backup`, url = URL.createObjectURL(r.file), a = el('a', { href: url, download: name, hidden: true })
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000)
    if (!r.left.length) keep.set('backup', Date.now()); void states(); void notice()
    open('Your backup is in your downloads', p(`${name}, ${size(r.file.size)}. It holds what ${and(r.apps.map(a => a.name))} saved here.`), r.left.length > 0 && el('p', { class: 'wrong', role: 'alert' }, `${and(r.left)} could not be copied and ${r.left.length === 1 ? 'is' : 'are'} not in it. Save a backup inside ${r.left.length === 1 ? 'that app' : 'each of those apps'}.`), p('Keep it somewhere other than this device, and somewhere private: anyone who has it can read it.'))
  } catch (e) { open('No backup was made', p(/[.!]$/.test(e.message) ? e.message : 'The browser did not let this page read what is saved. Save a backup inside each app instead.')) } finally { b.disabled = false; b.textContent = was; working = false }
})

/* Putting it back */
$('#restore').addEventListener('click', () => $('#file').click())
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return
  const w = open('Reading the backup', p('One moment.')); w.busy(true)
  let r; try { r = await readBackup(f, APPS) } catch (err) { w.busy(false); return w.show('This was not used', p(err.message), row(err.app && el('a', { class: 'button main', href: err.app.url, 'data-app': err.app.id }, `Open ${err.app.name}`), button('Close', () => w.d.close()))) }
  w.busy(false)
  const boxes = r.found.map(x => ({ x, box: el('input', { type: 'checkbox', checked: !x.here, value: x.app.id }) }))
  const go = button('Put back', put, 'main'), draw = () => { const n = boxes.filter(b => b.box.checked).length; go.disabled = !n; go.textContent = n ? `Put back ${many(n, 'app')}` : 'Choose an app' }
  w.show(`Backup from ${date(r.made)}`, p('Close these apps in other tabs first.'), el('ul', { class: 'choose' }, boxes.map(({ x, box }) => el('li', {}, el('label', {}, box, el('span', {}, el('strong', {}, x.app.name), el('small', { class: x.here ? 'warn' : '' }, x.here ? 'Replaces what is in this browser now' : 'Nothing is here now')))))), r.unknown.length > 0 && p(`${and(r.unknown)} ${r.unknown.length === 1 ? 'is' : 'are'} not on this page, so ${r.unknown.length === 1 ? 'it is' : 'they are'} left out.`), row(button('Cancel', () => w.d.close()), go))
  boxes.forEach(b => b.box.addEventListener('change', draw)); draw()
  async function put() {
    const chosen = boxes.filter(b => b.box.checked).map(b => b.x), done = [], wrong = []; w.show('Putting it back', p('Keep this page open.')); w.busy(true)
    for (const x of chosen) try { done.push({ app: x.app, undo: await putBack(x.app, x.state) }) } catch (err) { wrong.push(err.message) }
    w.busy(false); void notice()
    const undo = button('Undo', async () => { undo.disabled = true; w.busy(true); let bad = 0; for (const d of done) await d.undo().catch(() => { bad++ }); w.busy(false); w.show(bad ? 'Not everything could be undone' : 'Undone', p(bad ? 'Put the backup back again, or use one made inside the app.' : 'Everything is as it was before.'), row(button('Done', () => w.d.close(), 'main'))) })
    w.show(done.length ? 'Your work is back' : 'Nothing was changed', done.length > 0 && p(`${and(done.map(d => d.app.name))} ${done.length === 1 ? 'is' : 'are'} as ${done.length === 1 ? 'it was' : 'they were'} on ${date(r.made)}. You can undo this until you close this window.`), wrong.map(t => el('p', { class: 'wrong', role: 'alert' }, t)), row(done.length > 0 && undo, button('Done', () => w.d.close(), 'main')))
  }
})

/* Without a connection */
const desk = APPS.filter(a => a.desk), folder = a => new URL(`./${a.id}/`, location.href).href
const ready = async () => { const all = await navigator.serviceWorker.getRegistrations(); return desk.filter(a => all.some(r => r.scope === folder(a) && r.active)) }
async function offlineState() {
  const s = $('#offline-state'), b = $('#offline')
  if (!('serviceWorker' in navigator)) { s.textContent = 'This browser or window does not allow it.'; b.hidden = true; return }
  const n = (await ready()).length; if (n) s.textContent = n === desk.length ? 'All of them are ready.' : `${n} of ${desk.length} are ready.`; b.hidden = n === desk.length
}
$('#offline').addEventListener('click', async () => {
  const b = $('#offline'), s = $('#offline-state'); b.disabled = true; let n = (await ready()).length; const wrong = []
  s.textContent = `${n} of ${desk.length} are ready.`
  for (const a of desk) {
    if ((await ready()).includes(a)) continue
    try {
      const r = await navigator.serviceWorker.register(`./${a.id}/sw.js`, { scope: `./${a.id}/` }), worker = r.installing ?? r.waiting ?? r.active
      if (!r.active) await new Promise((ok, no) => { const look = () => { if (worker.state === 'activated') ok(); else if (worker.state === 'redundant') no(new Error()) }; worker.addEventListener('statechange', look); look() })
      s.textContent = `${++n} of ${desk.length} are ready.`
    } catch { wrong.push(a.name) }
  }
  b.disabled = false; await offlineState(); if (wrong.length) { s.textContent += ` ${and(wrong)} could not be prepared. Check your connection and try again.` } else say('Everything works without a connection now.')
})

/* Installing */
const ios = /iphone|ipad/i.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1, safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent)
let prompt = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('#install').hidden = false })
addEventListener('appinstalled', () => { prompt = null; $('#install').hidden = true; $('#install-text').textContent = `${NAME} is installed on this device.` })
$('#install').addEventListener('click', async () => { const now = prompt; prompt = null; $('#install').hidden = true; await now?.prompt() })
if (standalone()) $('#install-text').textContent = `${NAME} is installed on this device.`
else if (ios) $('#install-text').textContent = `In Safari, open the Share menu and choose Add to Home Screen. The installed ${NAME} starts empty: save a backup here first, and put it back there.`
else if (safari) $('#install-text').textContent = `In Safari, open the File menu and choose Add to Dock. The installed ${NAME} starts empty: save a backup here first, and put it back there.`
else $('#install-text').textContent += ' If there is no button here, look for Install in the browser’s menu.'

/* One thing to know, at most, and only when there is work to lose */
async function notice() {
  const box = $('#notice'), later = keep.get('later') ?? 0; box.hidden = true
  if (Date.now() < later) return
  const work = []; for (const a of mine) if (await has(a.id)) work.push(a); if (!work.length) return
  const last = keep.get('backup'), first = Math.min(...Object.values(opened()).filter(Number.isFinite)), show = text => { box.replaceChildren(p(text), row(button('Save a backup', () => $('#backup').click(), 'main'), button('Later', () => { keep.set('later', Date.now() + 7 * DAY); box.hidden = true }))); box.hidden = false }
  if (safari && !standalone() && !(last > Date.now() - 7 * DAY)) return show('Safari deletes what these apps saved after seven days of use without a visit here. A backup keeps it, and so does installing.')
  if (last ? last < Date.now() - 30 * DAY : first < Date.now() - 7 * DAY) show(last ? `Your last backup is from ${date(last)}. If this browser’s data is cleared, newer work goes with it.` : 'There is no backup of your work yet. If this browser’s data is cleared, it is gone.')
}

/* The shared sign-in, only when there is an address for it */
if (LOGIN_SERVER) { document.head.append(el('link', { rel: 'stylesheet', href: './home/login.css' })); import('./login.js').then(({ mountLogin }) => mountLogin({ app: 'home', name: 'All apps', api: LOGIN_SERVER, slot: $('#account') })).catch(() => { /* The page works without it. */ }) }

const all = () => { recent(); void states(); void offlineState().catch(() => {}); void notice().catch(() => {}) }
all(); addEventListener('pageshow', e => { if (e.persisted) all() })
// Only this page, never the folder: a worker for the folder would answer for every app until that app's own is ready.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './index.html' }).catch(() => { /* The page works without it. */ })
