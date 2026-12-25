// The shared sign-in for every app. One file, nothing to install, and it works in any page.
//
//   import { mountLogin } from './login.js'
//   const login = mountLogin({ app: 'proof', name: 'Proof', api: '', slot: document.querySelector('#account') })
//
// While `api` is empty, sign-in is OFF: nothing is shown, nothing is sent and nothing is stored.
// Text from the server or from a stranger is only ever set as text, never as HTML.

export const VERSION = '0.2.0'

const PASS = 'apps-login-pass', ROUNDS = 600_000
const LONG = 'At least 10 characters. A few words together work well.'

/** A message that can be shown as it is. Status 0 means the server could not be reached. */
export class Trouble extends Error { constructor(status, message) { super(message); this.status = status } }

const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** The browser does the slow scrambling (PBKDF2, OWASP's count), so the password itself is never sent. */
export async function stretch(password, salt) {
  const text = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salt), iterations: ROUNDS }, key, 256))
}
const COMMON = /^(.)\1+$|^(?:password|passwort|qwerty|qwertz|azerty|letmein|welcome|iloveyou|abc123|admin|monkey|dragon|football|baseball|sunshine|princess)[\d!?.@#$*_-]*$|^(?:0?1234567890?|0987654321|9876543210?|1q2w3e4r5t.*|qwertyuiop.*|asdfghjkl.*|zxcvbnm.*)$/i
/** What is wrong with a new password, or nothing. Length matters far more than symbols. */
export function weak(password, email) {
  const name = email.split('@')[0].toLowerCase()
  if (password.length < 10) return LONG
  if (password.length > 200) return 'Use fewer than 200 characters.'
  if (COMMON.test(password) || /^(\d{1,6}|.{1,4}?)\1+$/.test(password)) return 'That one is easy to guess. Try a few unrelated words.'
  if (password.toLowerCase().includes(name) && password.length < name.length + 8) return 'Leave your email address out of it.'
  return null
}

/** Everything the server can do, without any screen. */
export function connect(api) {
  // `key` opens admin mode. It is never stored, because every app at this address can read what is stored.
  let held = null, key = null
  const listeners = new Set()
  let stored = true
  const read = () => {
    let v = null
    try { v = localStorage.getItem(PASS) } catch { stored = false }
    // Where storage is off, signing in lasts until the page closes.
    if (!stored) return
    try { v = JSON.parse(v) } catch { v = null }
    if (typeof v?.token !== 'string' || !Array.isArray(v.me?.apps)) v = null
    if (v?.token !== held?.token) key = null
    held = v
  }
  const tell = () => { for (const f of listeners) f(held?.me ?? null) }
  /** Someone may have signed in or out elsewhere while this page was asleep. Then this page must follow, and never write over it. */
  const sync = () => { const was = held?.token; read(); if (held?.token !== was) tell() }
  const write = () => { try { if (held) localStorage.setItem(PASS, JSON.stringify(held)); else localStorage.removeItem(PASS); stored = true } catch { stored = false } }
  const keep = v => {
    if (!v) key = null
    else if (v.key) key = v.key
    held = v && { token: v.token, me: v.me, ...(held?.seen && { seen: held.seen }) }
    write(); tell()
    return held?.me ?? null
  }
  async function ask(method, path, body) {
    const meant = held?.token
    sync()
    // What one person asked for must never happen in the account of the next.
    if (meant && held?.token !== meant) throw Object.assign(new Trouble(0, 'You signed in or out in another tab, so nothing was done. Have a look and try again.'), { other: true })
    const used = held?.token, open = key
    let r, said
    try {
      r = await fetch(api + path, {
        method, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(used && { authorization: `Bearer ${used}` }), ...(open && { 'x-admin': open }) },
      })
      // An answer that breaks off half way must never pass for an empty one, or an app could think that nothing is saved.
      said = await r.json().catch(e => { if (r.ok) throw e; return {} })
    } catch { throw new Trouble(0, 'We could not reach the server. Check your connection and try again.') }
    if (r.ok) return said
    sync()
    if (r.status === 401 && used && used === held?.token) keep(null)
    if (r.status === 423 && open === key) key = null
    throw Object.assign(new Trouble(r.status, said.error ?? (r.status === 429 ? 'The free limit for today has been reached. Try again tomorrow.' : 'Something went wrong on our side. Try again in a minute.')), { moves: Boolean(said.moves) })
  }
  const post = (path, body = {}) => ask('POST', path, body)
  const prove = async (email, password) => stretch(password, (await post('/salt', { email })).salt)
  const mine = async password => { if (!held) throw new Trouble(401, 'You were signed out. Sign in to carry on.'); return prove(held.me.email, password) }
  read()
  // Another tab, or another app at the same address, signed in or out.
  addEventListener('storage', e => { if (e.key === PASS || e.key === null) { read(); tell() } })
  // The Back button can bring a page back that missed all of that.
  addEventListener('pageshow', e => { if (e.persisted) sync() })
  return {
    me: () => held?.me ?? null,
    unlocked: () => Boolean(held && key),
    sync,
    onChange: f => { listeners.add(f); return () => listeners.delete(f) },
    /** Asks the server who this is, because access can change while someone is signed in. Also brings messages. */
    news: async (app = '') => { const token = held?.token; if (!token) return null; const said = await ask('GET', `/me?app=${app}`); sync(); if (held?.token !== token) return null; keep({ token, me: said.me }); return said },
    refresh: async () => { const token = held?.token; if (!token) return null; const { me } = await ask('GET', '/me'); sync(); return held?.token === token ? keep({ token, me }) : held?.me ?? null },
    /** Messages someone has closed, so they are not shown again. */
    seen: text => Boolean(held?.seen?.includes(text)),
    see: text => { sync(); if (held) { held.seen = [...(held.seen ?? []).slice(-9), text]; write() } },
    request: (kind, app, email, name = '', note = '', website = '', of16 = false) => post('/ask', { kind, app, email, name, note, website, of16 }),
    signIn: async (email, password) => keep(await post('/enter', { email, proof: await prove(email, password) })),
    link: link => post('/link', { link }),
    join: async (link, email, password) => keep(await post('/join', { link, proof: await prove(email, password) })),
    owner: async (code, name, email, password, move = false) => keep(await post('/owner', { code, name, email, move, proof: await prove(email, password) })),
    leave: async (all = false) => { try { await post('/leave', { all }) } catch (e) { if (e.other || (all && e.status !== 401)) throw e } keep(null) },
    password: async (old, next) => keep(await post('/password', { old: await mine(old), proof: await mine(next) })),
    close: async password => { await post('/close', { proof: await mine(password) }); keep(null) },
    /* For the owner, in admin mode */
    unlock: async password => { key = (await post('/admin', { proof: await mine(password) })).key },
    lock: async () => { key = null; await ask('DELETE', '/admin') },
    people: (quiet = false) => ask('GET', `/people${quiet ? '?quiet' : ''}`),
    backup: () => post('/backup'),
    restore: code => post('/restore', { code }),
    answer: (id, what) => post(`/requests/${id}`, { do: what }),
    declineAll: () => post('/decline-all'),
    invite: (name, email, app, of16) => post('/invite', { name, email, app, of16 }),
    person: (id, what, app, more) => post(`/people/${id}`, { do: what, app, ...more }),
    saved: id => ask('GET', `/people/${id}`),
    place: (app, want) => post('/place', { app, ...want }),
    everyoneOut: () => post('/everyone-out'),
    copies: () => ask('GET', '/copies'),
    missing: day => ask('GET', `/copies/${day}`),
    bringBack: (day, id) => post(`/copies/${day}`, { id }),
    /** Shared clubs, for Legacy. See clubs/README.md. */
    clubs: (method, path, body) => ask(method, `/clubs${path}`, body),
    work: app => ({ all: () => ask('GET', `/work/${app}`), save: (name, value) => ask('PUT', `/work/${app}/${name}`, value), remove: name => ask('DELETE', `/work/${app}/${name}`) }),
  }
}

/** Makes an element. Strings become text, so nothing here can turn into HTML. */
function el(tag, props = {}, ...children) {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else if (k in n && typeof v !== 'string') n[k] = v
    else n.setAttribute(k, v === true ? '' : v)
  }
  n.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false))
  return n
}
const DAY = 86_400_000
const date = at => new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long', ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
const time = at => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
const ago = at => { const m = Math.floor((Date.now() - at) / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : h < 24 ? `${many(h, 'hour')} ago` : d < 7 ? `${many(d, 'day')} ago` : date(at) }
/** Last visits are kept to the day, so this never claims more. */
const day = at => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : date(at) }
const size = b => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(1)} MB`)

/* Colors. Every app has its own, so they are taken from the page and then checked. Whatever could not be read is replaced. */
let brush
/** Any color a browser understands, as red, green, blue and how solid it is. */
function rgb(css) {
  brush ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!brush) return [255, 255, 255, 0]
  brush.clearRect(0, 0, 1, 1); brush.fillStyle = '#000'; brush.fillStyle = css; brush.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = brush.getImageData(0, 0, 1, 1).data
  return [r, g, b, a / 255]
}
const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
const apart = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const mix = (a, b, n) => [0, 1, 2].map(i => Math.round(a[i] * n + b[i] * (1 - n)))
const css = c => `rgb(${c.slice(0, 3).join(' ')})`
const best = (on, ...from) => from.reduce((a, b) => (apart(b, on) > apart(a, on) ? b : a))
const DARK = [20, 30, 36], PALE = [245, 247, 248]
/** Gives a window the app's colors: the ones named in login.css if the app has them, or else those of the page. */
function dress(box) {
  const probe = document.createElement('i'), named = {}
  probe.hidden = true; box.append(probe)
  const own = getComputedStyle(box)
  for (const n of ['ink', 'sheet', 'soft', 'line', 'accent', 'on', 'bad']) {
    // What was set here last time is not the app's wish.
    box.style.removeProperty(`--login-${n}`)
    if (!own.getPropertyValue(`--login-${n}`).trim()) continue
    probe.style.color = ''; probe.style.color = `var(--login-${n})`
    const c = rgb(getComputedStyle(probe).color)
    if (c[3] > 0.95) named[n] = c
  }
  const solid = e => { const c = rgb(getComputedStyle(e).backgroundColor); return c[3] > 0.95 ? c : null }
  probe.style.color = 'Canvas'
  const page = solid(document.body) ?? solid(document.documentElement) ?? rgb(getComputedStyle(probe).color)
  probe.remove()
  const sheet = named.sheet ?? page, fits = (c, on, least) => (c && apart(c, on) >= least ? c : null)
  const ink = fits(named.ink, sheet, 4.5) ?? fits(rgb(getComputedStyle(document.body).color), sheet, 4.5) ?? best(sheet, DARK, PALE)
  const accent = fits(named.accent, sheet, 3) ?? ink
  const set = {
    ink, sheet, accent, soft: fits(named.soft, sheet, 4.5) ?? fits(mix(ink, sheet, 0.74), sheet, 4.5) ?? ink, line: named.line ?? mix(ink, sheet, 0.16),
    on: fits(named.on, accent, 4.5) ?? best(accent, sheet, DARK, PALE), bad: fits(named.bad, sheet, 4.5) ?? best(sheet, [170, 34, 24], [255, 180, 171]),
    wash: mix(ink, sheet, 0.06),
  }
  for (const [n, c] of Object.entries(set)) box.style.setProperty(`--login-${n}`, css(c))
  box.style.colorScheme = light(sheet) < 0.18 ? 'dark' : 'light'
}

/**
 * Puts a sign-in button in `slot` and handles everything behind it.
 * @param {{ app: string, name: string, api?: string, slot: Element, onChange?: (state: { me: object | null, allowed: boolean, admin: boolean }) => void, tools?: boolean }} o
 *   `tools` is for an app that shows the owner extra tools of its own. Admin mode can then stay on while the app is used.
 */
export function mountLogin({ app, name, api = '', slot, onChange, tools = false }) {
  const off = { on: false, state: () => ({ me: null, allowed: false, admin: false }), open() {} }
  if (!api) return off
  const server = connect(api.replace(/\/$/, ''))
  /* `bound` is the person the open window is about, if it is about one. */
  let bound = '', admin = false, count = 0, news = { notices: [], waiting: 0, trouble: false }, next = ''
  const state = () => { const me = server.me(); return { me, allowed: Boolean(me?.apps.includes(app)), admin: Boolean(me?.owner && admin) } }

  const tidy = () => { if (/^#(?:join|reset|owner|admin)\b/.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search) }
  const box = el('dialog', { class: 'login', 'aria-labelledby': 'login-title' })
  // The link in the address must not stay in the history or be sent on to another page.
  box.addEventListener('close', () => { if (box.open) return; /* Shown again before the browser said so. */ box.replaceChildren(); bound = ''; next = ''; if (!panel.open) tidy() })
  const panel = el('dialog', { class: 'login login-full', 'aria-labelledby': 'login-page' })
  const board = el('div', { class: 'login login-news', role: 'status' })
  document.body.append(box, panel, board)
  const field = (label, name, more = {}) => {
    const id = `login-${name}-${++count}`, { hint, optional, area, ...rest } = more
    const input = el(area ? 'textarea' : 'input', { id, name, required: !optional, maxLength: 200, 'data-at': `field-${name}`, ...(hint && { 'aria-describedby': `${id}-hint` }), ...rest })
    const eye = rest.type === 'password' && el('button', { type: 'button', class: 'login-eye', 'aria-label': `Show ${label.toLowerCase()}`, 'aria-pressed': 'false', onclick: () => { const on = input.type === 'password'; input.type = on ? 'text' : 'password'; eye.textContent = on ? 'Hide' : 'Show'; eye.setAttribute('aria-pressed', String(on)) } }, 'Show')
    return el('div', { class: 'login-field' }, el('label', { for: id }, label, optional && ' (optional)'), eye ? el('div', { class: 'login-secret' }, input, eye) : input, hint && el('small', { id: `${id}-hint` }, hint))
  }
  const password = (label, name, complete, hint) => field(label, name, { type: 'password', autocomplete: complete, hint, spellcheck: 'false', autocapitalize: 'none' })
  const mail = (label, more = {}) => field(label, 'email', { type: 'email', autocomplete: 'username', spellcheck: 'false', autocapitalize: 'none', ...more })
  const text = (...t) => el('p', {}, ...t)
  const button = (label, f, kind = '', more = {}) => el('button', { type: 'button', class: kind || undefined, onclick: f, ...more }, label)
  const link = (label, f) => button(label, f, 'login-link')
  const row = (...c) => el('div', { class: 'login-row' }, ...c)
  const tick = (name, label) => el('label', { class: 'login-tick' }, el('input', { type: 'checkbox', name, required: true }), label)

  /** Runs work once at a time, and says what went wrong where the person is looking. */
  const run = (host, work) => async e => {
    e?.preventDefault()
    const where = host()
    if (where.dataset.busy) return
    const alert = where.querySelector('[role=alert]'), main = where.querySelector('button.login-main:not([type])'), was = main?.textContent
    where.dataset.busy = 'yes'; alert.textContent = ''
    if (main) main.textContent = 'One moment'
    try { await work() } catch (err) {
      if (panel.contains(where) && err.status === 423) return void locked()
      if (panel.contains(where) && err.status === 401) return void ended()
      alert.textContent = err instanceof Error ? err.message : 'That did not work. Try again.'
    } finally { delete where.dataset.busy; if (main) main.textContent = was }
  }
  const form = (children, label, work, ...more) => {
    const f = el('form', {}, children, el('p', { role: 'alert', class: 'login-wrong' }), row(el('button', { class: 'login-main' }, label), more))
    f.addEventListener('submit', run(() => f, () => work(Object.fromEntries(new FormData(f)), f)))
    return f
  }
  const show = (title, ...children) => {
    const heading = el('h2', { id: 'login-title', tabindex: '-1' }, title), first = !box.open
    bound = ''
    box.replaceChildren(button('×', () => box.close(), 'login-close', { 'aria-label': 'Close' }), heading, ...children.flat().filter(Boolean))
    if (first) { dress(box); box.showModal() }
    box.scrollTop = 0
    ;(box.querySelector('input:not([readonly])') ?? heading).focus()
  }
  const strong = (p, email) => { const w = weak(p, email); if (w) throw new Error(w) }

  const screens = {
    signIn: why => show('Sign in', typeof why === 'string' && text(why), form([mail('Email'), password('Password', 'password', 'current-password')], 'Sign in',
      async v => { await server.signIn(v.email, v.password); arrived() }),
    text(link('I forgot my password', screens.forgot)), text('No account yet? ', link('Ask for access', screens.ask))),
    ask: () => {
      const me = server.me()
      const trap = el('div', { class: 'login-trap', 'aria-hidden': 'true' }, el('label', {}, 'Website', el('input', { name: 'website', tabindex: '-1', autocomplete: 'off' })))
      show(`Ask to use ${name}`, form([
        me ? text('As ', el('b', {}, me.name), `, ${me.email}.`) : [field('Your name', 'name', { autocomplete: 'name', maxLength: 80 }), mail('Email', { autocomplete: 'email', hint: 'Your invite goes here.' })],
        field('Anything to add', 'note', { area: true, optional: true, maxLength: 500, rows: 3 }), trap, tick('of16', 'I am 16 or older.'),
        el('small', {}, 'Only the owner sees what you write here. If you join, your name and email are kept so that you can sign in. You can delete your account at any time.'),
      ], 'Send request', async v => {
        const email = me?.email ?? v.email
        await server.request('join', app, email, me?.name ?? v.name, v.note, v.website, v.of16 === 'on')
        show('Your request is in', text(me ? 'A person reads each request, so it can take a day or two. The app opens here once you are let in.' : `If you are let in, you will get an email at ${email} with a link to choose your password. A person reads each request, so it can take a day or two.`), row(button('Done', () => box.close(), 'login-main')))
      }))
      bound = me?.id ?? ''
    },
    forgot: () => show('Get a new password', form([mail('Email')], 'Ask for a link', async v => {
      await server.request('reset', app, v.email)
      show('Request sent', text(`If ${v.email} has an account, you will get an email with a link to choose a new password. A person sends it, so it can take a day or two.`), row(button('Done', () => box.close(), 'login-main')))
    })),
    join: async token => {
      show('Checking your link')
      let who
      try { who = await server.link(token) } catch (e) { return show('This link did not work', text(e.message), row(button('Ask for access', screens.ask, 'login-main'), button('Sign in', screens.signIn))) }
      const joins = who.kind === 'join'
      show(joins ? `Welcome, ${who.name}` : 'Choose a new password', text(joins ? 'Choose a password and you are in.' : 'Your old password will stop working, and other devices will be signed out.'), form([
        mail('Email', { value: who.email, readOnly: true }), password('Password', 'password', 'new-password', LONG),
      ], joins ? 'Create my account' : 'Save and sign in', async v => { strong(v.password, who.email); await server.join(token, who.email, v.password); arrived() }))
    },
    owner: () => {
      const send = move => async v => {
        strong(v.password, v.email)
        try { await server.owner(v.code, v.name, v.email, v.password, move) } catch (e) {
          if (!e.moves) throw e
          // Probably a slip of the finger, so moving takes one more press.
          f.querySelector('.login-row').append(button(`Move the account to ${v.email}`, run(() => f, () => send(true)(Object.fromEntries(new FormData(f))))))
          throw new Error('The owner account uses a different email. Correct it above, or move the account to this address.')
        }
        next = 'admin'; arrived()
      }
      const f = form([
        password('Owner code', 'code', 'off', 'The one you saved in Cloudflare as Owner_Code.'), field('Your name', 'name', { autocomplete: 'name', maxLength: 80 }),
        mail('Email'), password('New password', 'password', 'new-password', LONG),
      ], 'Save and sign in', v => { f.querySelectorAll('.login-row button:not(.login-main)').forEach(b => b.remove()); return send(false)(v) })
      const back = run(() => f, async () => {
        const code = f.elements.code.value
        if (!code) { f.elements.code.focus(); throw new Error('Type the owner code first.') }
        const { people, day } = await server.restore(code)
        show('Everything is back', text(`${many(people, 'person', 'people')} came back from the copy of ${date(`${day}T12:00:00`)}. Sign in with your usual password.`), row(button('Sign in', screens.signIn, 'login-main')))
      })
      show('Set up the owner account', text('For the person who runs these apps. If you forget your password, come back here to set a new one.'), f,
        el('details', {}, el('summary', {}, 'Starting again after losing the database?'), text('Type the owner code above, then bring back the newest safe copy. This only works while nobody else has an account.'), row(button('Bring everything back', back))))
    },
    account: () => {
      const { me, allowed } = state()
      if (!me) return screens.signIn()
      const out = el('div', {}, el('p', { role: 'alert', class: 'login-wrong' }), text('Lost a device, or used someone else\'s? This signs you out on all of them, here too.'), row(button('Sign out everywhere', run(() => out, async () => { await server.leave(true); box.close() }))))
      show('Your account', text('Signed in as ', el('b', {}, me.name), `, ${me.email}.`),
        !allowed && text(`Your account does not include ${name} yet. `, link('Ask for access', screens.ask)),
        row(me.owner && button('Admin mode', () => { box.close(); void openAdmin() }, 'login-main'), button('Sign out', async () => { await server.leave().catch(() => {}); box.close() })),
        el('details', {}, el('summary', {}, 'Change password'), form([password('Current password', 'old', 'current-password'), password('New password', 'next', 'new-password', LONG)], 'Change password',
          async v => { strong(v.next, me.email); await server.password(v.old, v.next); show('Password changed', text('Other devices have been signed out.'), row(button('Done', () => box.close(), 'login-main'))) })),
        el('details', {}, el('summary', {}, 'Sign out everywhere'), out),
        !me.owner && el('details', {}, el('summary', {}, 'Delete my account'), text(`This deletes your account and everything saved in it, for every app. It cannot be undone.${app === 'legacy' ? ' Clubs you share keep their records, without your name.' : ''}`),
          form([password('Your password', 'confirm', 'current-password')], 'Delete my account', async v => { await server.close(v.confirm); show('Your account is gone', text('Everything saved in it has been deleted. Locked safe copies that still hold it are gone within about a week.')) })))
      bound = me.id
    },
  }
  const arrived = () => {
    const go = next; next = ''
    box.close()
    if (go === 'admin' && state().me?.owner) return void openAdmin()
    if (!state().allowed) screens.account()
  }

  /* Admin mode: the owner's side, over the whole screen, so it is always clear which side you are on. */
  let desk = null, page = 'requests', open = '', ready = null, doing = '', from = '', sure = '', find = '', copies = null, saved = {}, used = 0, last = 0, stuck = '', toastTimer = 0, older = 50
  const PAGES = [['requests', 'Requests'], ['people', 'People'], ['apps', 'Apps'], ['safety', 'Safety'], ['history', 'History']]
  const main = el('main', { class: 'login-page' }), nav = el('nav', { 'aria-label': 'Admin mode' }), toast = el('div', { class: 'login-toast', role: 'status' })
  const appName = id => desk.apps.find(a => a.id === id)?.name || id
  const waits = w => w.state === 'waiting'
  const first = n => n.split(' ')[0]

  const say = (words, undo, bad) => {
    clearTimeout(toastTimer)
    toast.classList.toggle('login-wrongly', Boolean(bad))
    toast.replaceChildren(el('span', {}, words), ...(undo ? [button('Undo', () => { toast.replaceChildren(); void act(undo, 'Undone.') }, 'login-link')] : []), button('×', () => toast.replaceChildren(), 'login-link', { 'aria-label': 'Close this message' }))
    toastTimer = setTimeout(() => toast.replaceChildren(), undo || bad ? 10_000 : 6000)
  }
  /** Does one thing at a time, says how it went and shows what is true afterwards. */
  const act = async (work, said, undo) => {
    if (panel.dataset.busy) return false
    panel.dataset.busy = 'yes'
    let fine = false
    try { await work(); fine = true } catch (e) {
      if (e.status === 423) return locked()
      if (e.status === 401) return ended()
      say(e.message, null, true)
    } finally { delete panel.dataset.busy }
    // Also after a refusal, because the page may have been out of date.
    if (await load() || stuck) draw()
    if (fine && said) say(said, undo)
    return fine
  }
  const ended = () => { panel.close(); next = 'admin'; screens.signIn('You were signed out. Sign in to carry on.'); return false }
  /** Fetches everything again. False if there is nothing to show. */
  async function load(quiet = false) {
    try { desk = await server.people(quiet); last = Date.now(); stuck = ''; news = { ...news, waiting: desk.waiting.filter(waits).length, trouble: Boolean(desk.copy.trouble || desk.copy.noticeTrouble) }; drawButtons(); return true } catch (e) {
      if (e.status === 423) return locked()
      if (e.status === 401) return ended()
      stuck = e.message
      return false
    }
  }
  /* What was being typed, so that drawing the page again, or typing the password first, never loses it. */
  let typed = { at: '', values: [] }
  const spot = () => [page, open, doing].join(' ')
  const remember = () => { if (main.dataset.spot) typed = { at: main.dataset.spot, values: [...main.querySelectorAll('form [data-typed]')].map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value]) } }
  main.addEventListener('input', e => { e.target.dataset.typed = 'yes' })
  const forget = () => { typed = { at: '', values: [] }; main.dataset.spot = '' }
  const locked = () => {
    remember(); main.dataset.spot = ''
    desk = null; ready = null; saved = {}; copies = null; toast.replaceChildren()
    const me = server.me()
    if (!me?.owner) { panel.close(); return false }
    nav.replaceChildren()
    main.replaceChildren(el('div', { class: 'login-gate' }, el('h2', { id: 'login-page', tabindex: '-1' }, 'Admin mode'), text('Type your password to go on. Admin mode locks itself when you have not used it for half an hour, and when you reload the page.'),
      form([el('input', { type: 'text', name: 'email', autocomplete: 'username', value: me.email, readonly: true, class: 'login-trap', tabindex: '-1', 'aria-hidden': 'true' }), password('Your password', 'password', 'current-password')], 'Open admin mode', async v => { await server.unlock(v.password); await enter() })))
    main.querySelector('input[type=password]').focus()
    return false
  }
  async function enter() {
    const fine = await load()
    if (!panel.open) { desk = null; return }
    if (!fine) { if (stuck) draw(true); return }
    admin = true; used = Date.now(); drawAll(); draw(true)
  }
  async function openAdmin() {
    if (!server.me()?.owner) return
    box.close()
    if (!panel.open) {
      forget(); page = 'requests'; open = ''; doing = ''; sure = ''; ready = null
      panel.replaceChildren(el('header', {}, el('b', {}, 'Admin mode'), row(tools && button(`Show ${name}`, () => { stay = true; panel.close() }), button(`Back to ${name}`, () => panel.close()))), nav, main, toast)
      main.replaceChildren(el('p', { class: 'login-none' }, 'Opening admin mode'))
      dress(panel); panel.showModal()
    }
    if (server.unlocked()) await enter(); else locked()
  }
  let stay = false
  panel.addEventListener('close', () => { admin = stay && Boolean(desk); stay = false; desk = null; saved = {}; copies = null; ready = null; toast.replaceChildren(); main.replaceChildren(); nav.replaceChildren(); tidy(); drawAll() })
  const go = (where, who = '') => { page = where; open = who; from = ''; doing = ''; sure = ''; ready = null; draw(true); main.scrollTop = 0; if (Date.now() - last > 20_000) void load().then(ok => ok && draw()) }

  /* Kept fresh while the owner is there. A page left open only watches, so it still locks. */
  const here = () => { used = Date.now() }
  for (const e of ['pointerdown', 'keydown', 'pointermove']) panel.addEventListener(e, here)
  setInterval(() => {
    if (!panel.open || !desk || document.visibilityState !== 'visible' || Date.now() - last < 30_000 || panel.dataset.busy) return
    // Never pull a page away from under someone who is typing.
    if (main.querySelector('form') || main.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return void (Date.now() - used < 60_000 && load())
    const before = JSON.stringify(desk)
    void load(Date.now() - used > 60_000).then(ok => { if (ok && JSON.stringify(desk) !== before) draw() })
  }, 10_000)

  /** Draws the page again and puts the focus back where it was. */
  const draw = (fresh = false) => {
    if (!panel.open) return
    remember()
    const active = document.activeElement, caret = active?.selectionStart, had = main.contains(active) || nav.contains(active), was = active?.closest?.('[data-at]')?.dataset.at, top = main.scrollTop
    nav.replaceChildren(...PAGES.map(([id, label]) => {
      const n = id === 'requests' ? desk?.waiting.filter(waits).length : 0
      return button([label, n > 0 && el('b', { class: 'login-count' }, String(n), el('span', { class: 'login-hidden' }, ' waiting'))], () => go(id), '', { 'aria-current': page === id ? 'page' : undefined, 'data-at': `nav-${id}` })
    }))
    nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const body = !desk ? [heading('Admin mode did not open'), text(stuck), row(button('Try again', () => void enter(), 'login-main'))] : views[page]()
    main.replaceChildren(...[stuck && desk && el('p', { class: 'login-note' }, `This page may be out of date. ${stuck}`), ...body].flat(Infinity).filter(Boolean))
    main.dataset.spot = desk ? spot() : ''
    if (desk && typed.at === spot()) for (const [name, v] of typed.values) for (const e of main.querySelectorAll('form [name]')) if (e.name === name) { if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dataset.typed = 'yes' }
    if (!fresh) main.scrollTop = top
    const back = was && [...panel.querySelectorAll('[data-at]')].find(e => e.dataset.at === was && !e.disabled)
    if (had || fresh || main.querySelector('[data-focus]')) (main.querySelector('[data-focus]') ?? (fresh ? main.querySelector('#login-page') : back) ?? main.querySelector('#login-page'))?.focus({ preventScroll: true })
    if (back && back === document.activeElement && typeof caret === 'number') try { back.setSelectionRange(caret, caret) } catch { /* Email fields have no caret to set. */ }
  }
  const heading = t => el('h2', { id: 'login-page', tabindex: '-1' }, t)
  const part = (title, ...c) => el('section', {}, title && el('h3', {}, title), ...c)
  /** A button that does something at once. `at` lets the focus find it again. */
  const does = (at, label, work, said, undo, kind = '') => button(label, () => act(work, said, undo), kind, { 'data-at': at })
  /** A button that opens a form or a question below it. */
  const opens = (what, label, kind = '') => button(label, () => { ready = null; doing = doing === what ? '' : what; draw() }, kind, { 'aria-expanded': String(doing === what), 'data-at': `do-${what}` })
  const shut = () => button('Cancel', () => { forget(); doing = ''; sure = ''; draw() })
  const asks = (what, words, yes, work, said) => sure === what && el('div', { class: 'login-sure' }, el('p', { tabindex: '-1', 'data-focus': '' }, words), row(button(yes, () => { sure = ''; void act(work, said) }, 'login-bad'), shut()))
  const flip = (at, label, about, on, change) => el('div', { class: 'login-flip' }, el('div', {}, el('b', { id: `login-f-${at}` }, label), about && el('small', {}, about)), el('button', { type: 'button', role: 'switch', class: 'login-switch', 'aria-checked': String(on), 'aria-labelledby': `login-f-${at}`, 'data-at': `flip-${at}`, onclick: change }, el('i')))
  /** Inside a page of admin mode: a form that says what went wrong next to its button. */
  const small = (children, label, work, said) => { const f = form(children, label, async v => { await work(v); forget(); doing = ''; if (said) say(said); await load(); draw() }, shut()); if (typed.at !== spot()) setTimeout(() => f.querySelector('input:not([type=checkbox]), textarea')?.focus()); return f }

  /** The email for an invite. The owner sends it from their own address, so nothing here can send mail. */
  const letter = at => {
    if (ready?.at !== at) return null
    const i = ready.invite, hello = first(i.name), url = `${i.url || location.href.split('#')[0]}${i.token ? `#${i.kind}=${i.token}` : ''}`, what = i.app ? appName(i.app) : 'your apps'
    const subject = i.granted ? `You can use ${what} now` : i.kind === 'join' ? `Your invite to ${what}` : 'Your new password'
    const words = i.granted ? `Hi ${hello},\n\nYou're in. ${what} opens with the account you already have:\n\n${url}`
      : i.kind === 'join' ? `Hi ${hello},\n\nYou're in. Open this link to choose a password and start using ${what}:\n\n${url}\n\nIt works once, for 7 days, and it is only for you.`
        : `Hi ${hello},\n\nOpen this link to choose a new password:\n\n${url}\n\nIt works once, for 7 days, and it is only for you. If you did not ask for this, tell me and do not open it.`
    const copy = button('Copy the message', async () => { try { await navigator.clipboard.writeText(words); copy.textContent = 'Copied' } catch { plain.hidden = false; plain.select() } })
    const plain = el('textarea', { rows: 6, readOnly: true, hidden: true, 'aria-label': 'The message' }); plain.value = words
    const [to, s, b] = [i.email, subject, words].map(encodeURIComponent), out = { target: '_blank', rel: 'noopener noreferrer' }
    return el('div', { class: 'login-ready' }, el('p', { tabindex: '-1', 'data-focus': ready.new ? '' : undefined }, el('b', {}, `The email to ${i.name} is ready.`), i.granted ? ` They can use ${what} already. This only lets them know.` : ` Send it to ${i.email} and nobody else, because whoever opens the link first gets the account.`),
      row(el('a', { class: 'login-main', href: `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${s}&body=${b}`, ...out }, 'Open in Gmail'), el('a', { href: `mailto:${to}?subject=${s}&body=${b}` }, 'Other email app'), copy, button('Done', () => { ready = null; draw() })), plain)
  }
  const makes = (at, label, work, kind) => button(label, async () => { if (await act(async () => { ready = { at, invite: await work(), new: true } }) && ready) ready.new = false }, kind, { 'data-at': `make-${at}` })
  const who = (p, ...about) => el('div', { class: 'login-who' }, el('b', {}, p.name), el('span', {}, p.email), ...about.filter(Boolean).map(a => el('small', {}, a)))

  /** Everything that needs the owner, most serious first. */
  const problems = () => {
    const { copy, apps } = desk, all = [], left = copy.keyEnds === null ? Infinity : Math.floor((copy.keyEnds - Date.now()) / DAY)
    if (!copy.ready) all.push(['Backups are not set up. The owner code or the GitHub token is missing in Cloudflare, so everything lives in one place.', 'safety', 'See more'])
    else if (copy.trouble) all.push([`The last backup did not work. ${copy.trouble}.`, 'safety', 'Look'])
    else if (!copy.at) all.push(['There is no backup yet.', 'safety', 'Make the first one'])
    else if (Date.now() - copy.at > 2 * DAY) all.push([`The last backup was ${ago(copy.at)}. There should be one every day.`, 'safety', 'Make one now'])
    if (left < 0) all.push(['The GitHub token has expired, so backups and emails about requests have stopped.', 'safety', 'What to do'])
    else if (left <= 14) all.push([`The GitHub token expires on ${date(copy.keyEnds)}. Backups and emails about requests stop then.`, 'safety', 'What to do'])
    if (copy.noticeTrouble && left >= 0) all.push(['GitHub did not take the last notice, so an email may be missing. Requests still appear here.', 'safety', 'What to do'])
    if (copy.noticesToday >= 20) all.push(['There were so many requests today that emails about new ones have stopped until tomorrow. They still appear here.', 'requests', 'See them'])
    if (copy.bytes > 0.8e9) all.push(['The database is close to the 1 GB that Cloudflare gives for free.', 'safety', 'Details'])
    for (const a of apps) { if (!a.saving) all.push([`Saving to accounts is off for ${a.name || 'all apps'}.`, 'apps', 'Change', a.id || 'all']); if (!a.open) all.push([`${a.name || 'Every app'} is not taking new people.`, 'apps', 'Change', a.id || 'all']) }
    return all
  }
  const alerts = () => { const all = problems(); return all.length > 0 && el('ul', { class: 'login-alerts' }, all.map(([words, to, label, which]) => el('li', {}, el('span', {}, words), link(label, () => go(to, which))))) }

  const HAPPENED = {
    asked: (w, a) => `${w} asked to use ${a}`, 'asked-again': (w, a) => `${w} asked again${a && ` to use ${a}`}`, forgot: w => `${w} forgot their password`, approved: (w, a) => `You approved ${w}${a && ` for ${a}`}`, invited: (w, a) => `You invited ${w} to ${a}`,
    declined: w => `You declined ${w}`, 'declined-all': () => 'You declined everyone who was waiting', blocked: w => `You blocked ${w}`, waiting: w => `You put ${w} back in the list`, joined: w => `${w} made an account`, 'new-password': w => `${w} chose a new password`,
    'reset-link': w => `You made a new password link for ${w}`, 'app-open': (w, a) => `You opened ${a} for ${w}`, 'app-shut': (w, a) => `You closed ${a} for ${w}`, paused: w => `You paused ${w}`, resumed: w => `You let ${w} back in`, 'signed-out': w => `You signed ${w} out everywhere`,
    renamed: w => `You changed a name to ${w}`, moved: w => `You changed the address of ${w}`, removed: () => 'You removed an account', left: () => 'Someone deleted their own account', 'brought-back': w => `You brought back ${w}`, restored: () => 'Everything was brought back from a safe copy',
    'owner-made': () => 'The owner account was set up', 'owner-code': () => 'The owner code was used to set a new password', 'wrong-code': () => 'Someone typed a wrong owner code', 'wrong-admin': () => 'Someone typed a wrong password for admin mode', guessing: w => `Someone was guessing the password of ${w}`,
    'copy-failed': () => 'A backup did not work', 'door-open': (w, a) => `You let new people ask for ${a || 'every app'} again`, 'door-shut': (w, a) => `You stopped taking new people for ${a || 'every app'}`, 'saving-on': (w, a) => `You turned saving on for ${a || 'every app'}`, 'saving-off': (w, a) => `You turned saving off for ${a || 'every app'}`,
    notice: (w, a) => `You put up a message in ${a || 'every app'}`, 'notice-off': (w, a) => `You took down the message in ${a || 'every app'}`, 'everyone-out': () => 'You signed out every other device',
  }
  const LOOK = ['wrong-code', 'wrong-admin', 'copy-failed', 'owner-code', 'guessing']
  const lines = list => el('ul', { class: 'login-lines' }, list.map(h => { const words = (HAPPENED[h.what]?.(h.who || 'someone who has left since', h.app && appName(h.app)) ?? h.what); return el('li', { class: LOOK.includes(h.what) && 'login-look' }, el('span', {}, words[0].toUpperCase() + words.slice(1)), el('time', { datetime: new Date(h.at).toISOString() }, time(h.at))) }))

  const views = {
    requests: () => {
      const by = s => desk.waiting.filter(w => w.state === s), here = desk.waiting.filter(w => waits(w) || ready?.at === w.id), n = by('waiting').length
      const about = w => w.kind === 'join' ? `Wants to use ${appName(w.app)}, ${ago(w.at)}` : `Forgot their password, ${ago(w.at)}`
      const card = w => el('li', {}, who(w, about(w), w.has && !w.known && w.kind === 'join' && 'This address has an account, but whoever asked was not signed in to it. Approving is safe. Do not act on the note alone.'), w.note && el('blockquote', {}, w.note),
        waits(w) && row(makes(w.id, w.kind === 'join' ? 'Approve' : 'Make a new link', () => server.answer(w.id, 'approve'), 'login-main'), does(`no-${w.id}`, 'Decline', () => server.answer(w.id, 'decline'), `Declined ${w.name}. They are not told.`, () => server.answer(w.id, 'reopen')),
          !w.has && does(`block-${w.id}`, 'Block', () => server.answer(w.id, 'block'), `Blocked ${w.email}. They are not told, and you will not hear from them again.`, () => server.answer(w.id, 'reopen'), 'login-quiet')), letter(w.id))
      const old = (title, list, about, back) => list.length > 0 && el('details', { open: from === title, ontoggle: e => { from = e.target.open ? title : from === title ? '' : from } }, el('summary', {}, `${title} (${list.length})`), text(about), el('ul', {}, list.map(w => el('li', { class: 'login-line' }, who(w, w.app && appName(w.app)), does(`back-${w.id}`, back, () => server.answer(w.id, 'reopen'), `${w.name} is waiting for your answer again.`)))))
      return [heading(n ? `${many(n, 'person is', 'people are')} waiting for you` : 'Nobody is waiting'), alerts(),
        // Someone with an account leaves the list as soon as they are approved, so their email is shown on its own.
        ready?.invite.granted && letter(ready.at),
        here.length ? el('ul', { class: 'login-cards' }, here.map(card)) : !ready && text('New requests appear here on their own, and GitHub emails you about them.'),
        n > 10 && row(button(`Decline all ${n}`, () => { sure = 'flood'; draw() }, 'login-quiet', { 'data-at': 'flood' })), asks('flood', `Decline all ${n}? Nobody is told, and you can put any of them back for 30 days.`, `Decline all ${n}`, server.declineAll, 'Declined everyone who was waiting.'),
        el('section', {}, row(opens('invite', 'Invite someone')), doing === 'invite' && small([field('Their name', 'name', { autocomplete: 'off', maxLength: 80 }), mail('Their email', { autocomplete: 'off' }),
          el('div', { class: 'login-field' }, el('label', { for: 'login-which' }, 'App'), el('select', { id: 'login-which', name: 'app' }, desk.apps.filter(a => a.id).map(a => el('option', { value: a.id, selected: a.id === app }, a.name)))), tick('of16', 'They are 16 or older.')],
        'Make their invite', async v => { ready = { at: 'new', invite: await server.invite(v.name, v.email, v.app, v.of16 === 'on'), new: true } }), letter('new')),
        by('invited').filter(w => ready?.at !== w.id).length > 0 && part('Approved, not signed in yet', el('ul', { class: 'login-cards' }, by('invited').filter(w => ready?.at !== w.id).map(w => el('li', {}, who(w, w.kind === 'join' ? `Has not chosen a password yet. ${appName(w.app)}` : 'Has not chosen a new password yet', w.again > 0 && `Asked again ${ago(w.again)}, so your email may not have reached them.`),
          row(makes(`again-${w.id}`, 'Make a new link', () => server.answer(w.id, 'approve')), does(`stop-${w.id}`, 'Cancel it', () => server.answer(w.id, 'decline'), `Cancelled. The link for ${w.name} no longer works.`, null, 'login-quiet')), letter(`again-${w.id}`))))),
        old('Declined', by('declined'), 'Kept for 30 days in case you change your mind.', 'Put back'), old('Blocked', by('blocked'), 'They can ask again and again, and you will never hear about it.', 'Unblock')]
    },
    people: () => {
      const p = desk.people.find(p => p.id === open)
      if (p) return person(p)
      const list = el('ul', { class: 'login-deck' }), fill = () => {
        const seek = find.trim().toLowerCase(), some = desk.people.filter(p => p.name.toLowerCase().includes(seek) || p.email.includes(seek)).sort((a, b) => b.seen - a.seen)
        list.replaceChildren(...some.map(p => el('li', {}, button([el('span', { class: 'login-who' }, el('b', {}, p.name, p.owner ? ' (you)' : p.paused ? ' (paused)' : ''), el('span', {}, p.email)), el('small', { class: 'login-when' }, `Here ${day(p.seen)}`)], () => go('people', p.id), '', { 'data-at': `p-${p.id}` }))))
        if (!some.length) list.append(el('li', { class: 'login-none' }, `Nobody matches “${find.trim()}”.`))
      }
      fill()
      return [heading('People'), desk.people.length > 6 && el('div', { class: 'login-field' }, el('label', { for: 'login-find' }, 'Find someone'), el('input', { id: 'login-find', type: 'search', value: find, 'data-at': 'find', oninput: e => { find = e.target.value; fill() } })), list,
        desk.people.length < 2 && text('People you approve show up here once they choose a password.')]
    },
    apps: () => {
      const a = desk.apps.find(a => a.id === (open === 'all' ? '' : open))
      const inside = id => desk.people.filter(p => !p.owner && p.apps.includes(id)).length
      if (open && a) {
        const label = a.name || 'All apps', it = a.name || 'every app'
        return [link('Back to all apps', () => go('apps')), heading(label), a.id ? text(many(inside(a.id), 'person', 'people'), ' let in. ', el('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer', class: 'login-link' }, `Open ${a.name}`)) : text('These settings count for every app, on top of each app\'s own.'),
          part('', flip('open', 'Take new people', 'When this is off, asking for access says that you are not taking new people right now. You can still invite someone yourself.', a.open, () => act(() => server.place(a.id, { open: !a.open }), a.open ? `${label}: not taking new people.` : `${label}: taking new people.`, () => server.place(a.id, { open: a.open }))),
            a.saves ? flip('saving', 'Save work to accounts', 'Turn this off if something is wrong. People keep working on their own devices, and what is saved here stays as it is.', a.saving, () => { if (a.saving) { sure = 'saving'; draw() } else void act(() => server.place(a.id, { saving: true }), `${label}: saving is on.`) }) : text(`${a.name} never saves anyone's work here. It stays on their device.`),
            asks('saving', `Turn saving off for ${it}? Nothing is lost, and you can turn it on again at any time.`, 'Turn saving off', () => server.place(a.id, { saving: false }), `${label}: saving is off.`)),
          part('Message', text(`Shown in ${it} to everyone who is signed in, until they close it or you take it down.`), (() => {
            const f = form([el('div', { class: 'login-field' }, el('label', { for: 'login-notice' }, 'Your message'), el('textarea', { id: 'login-notice', name: 'notice', 'data-at': 'field-notice', rows: 2, maxLength: 300, required: true }))], a.notice ? 'Update it' : 'Put it up', async v => { await server.place(a.id, { notice: v.notice }); forget(); say('Your message is up.'); await load(); draw() }, a.notice && button('Take it down', () => { forget(); void act(() => server.place(a.id, { notice: '' }), 'The message is down.') }))
            f.elements.notice.value = a.notice
            return f
          })())]
      }
      return [heading('Apps'), el('ul', { class: 'login-deck' }, desk.apps.map(a => { const off = [!a.open && 'not taking new people', !a.saving && 'saving is off', a.notice && 'has a message'].filter(Boolean).join(', '); return el('li', {}, button([el('span', { class: 'login-who' }, el('b', {}, a.name || 'All apps at once'), el('span', {}, off ? off[0].toUpperCase() + off.slice(1) : a.id ? 'Open' : 'Settings and a message for everyone')), a.id && el('small', {}, many(inside(a.id), 'person', 'people'))], () => go('apps', a.id || 'all'), '', { 'data-at': `a-${a.id}` })) }))]
    },
    safety: () => {
      const { copy } = desk, days = copy.keyEnds === null ? null : Math.floor((copy.keyEnds - Date.now()) / DAY), low = (days !== null && days <= 14) || copy.noticeTrouble || !copy.ready
      if (copy.ready && !copies) { copies = { list: null, open: '', missing: null, wrong: '' }; void server.copies().then(v => { copies.list = v.days }, e => { copies.wrong = e.message }).then(() => page === 'safety' && !main.contains(document.activeElement?.closest?.('form')) && draw()) }
      const look = d => act(async () => { if (copies.open === d) { copies.open = ''; return } copies.missing = null; copies.missing = (await server.missing(d)).people; copies.open = d })
      return [heading('Safety'), alerts(),
        part('Backups', text(!copy.ready ? 'Not set up yet.' : copy.at ? `Last made ${ago(copy.at)}. ` : 'None made yet. ', copy.ready && 'Once a day everything is copied to your private GitHub repository, locked with your owner code. The last seven days are kept.'),
          copy.ready && row(does('copy', 'Copy now', async () => { await server.backup(); copies = null }, 'Backup made.', null, 'login-main')),
          copies && el('details', { open: from === 'days', ontoggle: e => { from = e.target.open ? 'days' : '' } }, el('summary', {}, 'Bring back someone who was removed'), text('Open a day to see who is in that copy and missing now. It only adds people, so nobody else\'s work changes.'), copies.wrong ? text(copies.wrong) : !copies.list ? text('Looking') : !copies.list.length ? text('There are no copies yet.') : el('ul', { class: 'login-deck' }, copies.list.map(d => el('li', {},
            button([el('span', {}, new Date(`${d}T12:00:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }))], () => look(d), '', { 'aria-expanded': String(copies.open === d), 'data-at': `d-${d}` }),
            copies.open === d && el('div', { class: 'login-in' }, !copies.missing?.length ? text('Nobody in this copy is missing.') : el('ul', {}, copies.missing.map(m => el('li', { class: 'login-line' }, who(m), does(`b-${m.id}`, 'Bring back', async () => { await server.bringBack(d, m.id); copies.missing = copies.missing.filter(x => x !== m) }, `${m.name} is back, with their work and their password.`))))))))),
          text('Your owner code is the only key to these copies. Keep it in a password manager. If you change it, press Copy now straight away.')),
        part('Emails and GitHub', el('dl', {}, el('div', {}, el('dt', {}, 'Emails about requests'), el('dd', {}, copy.noticeTrouble ? 'GitHub did not take the last one' : !copy.ready ? 'Not set up' : `Working, ${copy.noticesToday} of 20 today`)), el('div', {}, el('dt', {}, 'GitHub token'), el('dd', {}, days === null ? 'No end date known' : days < 0 ? 'Expired' : `Works until ${date(copy.keyEnds)}`)), el('div', {}, el('dt', {}, 'Database'), el('dd', {}, `${size(copy.bytes)} of 1 GB free`))),
          low && el('p', { class: 'login-note' }, 'To renew the token, make a new one on GitHub under Settings, Developer settings, Personal access tokens, Fine-grained tokens. Give it only the repository Pythecs-Data, with Contents and Issues set to read and write. Then paste it in Cloudflare over the secret GitHub_Token.')),
        part('Devices', el('div', { class: 'login-flip' }, el('div', {}, el('b', {}, 'Lock admin mode'), el('small', {}, 'Asks for your password the next time. It also locks itself after half an hour without use.')), button('Lock now', async () => { await server.lock().catch(() => {}); locked() })),
          el('div', { class: 'login-flip' }, el('div', {}, el('b', {}, 'Sign everyone out'), el('small', {}, 'Every device but this one has to sign in again, yours too. Use it if you think someone got into an account.')), button('Sign out all', () => { sure = 'out'; draw() }, '', { 'data-at': 'out' })),
          asks('out', 'Sign out every other device now? People need their passwords to come back. No work is lost.', 'Sign everyone out', server.everyoneOut, 'Every other device is signed out.'))]
    },
    history: () => {
      const days = new Map()
      for (const h of desk.history.slice(0, older)) { const d = new Date(h.at).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }); days.set(d, [...(days.get(d) ?? []), h]) }
      return [heading('History'), text(desk.history.length ? 'Newest first. When an account goes, its name goes from here too.' : 'Nothing has happened yet.'), ...[...days].map(([d, list]) => part(d, lines(list))), desk.history.length > older && row(button('Show older', () => { older += 75; draw() }, '', { 'data-at': 'older' }))]
    },
  }
  const person = p => {
    const n = first(p.name), kept = saved[p.id], to = (what, more) => () => server.person(p.id, what, undefined, more)
    if (!kept) { saved[p.id] = {}; void server.saved(p.id).then(v => { saved[p.id] = v; if (page === 'people' && open === p.id && !main.querySelector('form')) draw() }, () => {}) }
    return [link('Back to everyone', () => { const id = p.id; go('people'); main.querySelector(`[data-at="p-${id}"]`)?.focus() }), heading(p.name), text(p.email, p.owner && '. This is you.'),
      p.paused && el('p', { class: 'login-note' }, 'Paused. They cannot sign in. Their work is kept.'),
      el('dl', {}, [['Joined', date(p.joined)], ['Last here', day(p.seen)], ['Signed in on', p.devices ? many(p.devices, 'device') : 'no devices'], ['Saved work', p.away ? 'Stored on GitHub while they are away' : !p.bytes ? 'Nothing' : kept?.apps?.length ? kept.apps.map(a => `${appName(a.app)} ${size(a.bytes)}`).join(', ') : size(p.bytes)]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
      letter(p.id),
      !p.owner && part('Apps they can use', el('div', { class: 'login-apps' }, desk.apps.filter(a => a.id).map(a => { const on = p.apps.includes(a.id); return flip(`${p.id}-${a.id}`, a.name, '', on, () => act(() => server.person(p.id, on ? 'shut' : 'open', a.id), on ? `Closed ${a.name} for ${n}. Their work in it is kept.` : `Opened ${a.name} for ${n}.`, () => server.person(p.id, on ? 'open' : 'shut', a.id))) }))),
      part('Account', el('div', { class: 'login-acts' },
        opens('rename', 'Change name'), doing === 'rename' && small([field('Name', 'name', { autocomplete: 'off', maxLength: 80, value: p.name })], 'Save', v => server.person(p.id, 'rename', undefined, { name: v.name }), 'Name changed.'),
        !p.owner && !p.paused && [opens('move', 'Change email address'), doing === 'move' && small([mail('New address', { autocomplete: 'off', hint: `${n} is signed out and chooses a new password from a link you send there. Their work stays.` })], 'Change it', async v => { ready = { at: p.id, invite: await server.person(p.id, 'move', undefined, { email: v.email }), new: true } }),
          makes(p.id, 'Make a new password link', to('reset')), p.devices > 0 && does('signout', 'Sign out everywhere', to('signout'), `Signed ${n} out everywhere.`)],
        !p.owner && (p.paused ? does('resume', 'Let them back in', to('resume'), `${n} can sign in again.`) : does('pause', 'Pause account', to('pause'), `Paused ${n}. Their work is kept.`, to('resume'))),
        !p.owner && button('Remove account', () => { sure = 'remove'; draw() }, 'login-bad', { 'data-at': 'remove' }),
        asks('remove', `This deletes ${n}'s account and all their work, for every app. If it was a mistake, you can bring them back under Safety for about a week, as long as a backup was made while they were here.`, `Remove ${n}`, async () => { await to('remove')(); open = '' }, 'Account removed.'))),
      p.owner && text('Your account cannot be paused or removed, so you can never lock yourself out. Change your password in your normal account, outside admin mode.')]
  }

  /* What the app itself shows. */
  const mainButton = button('', () => (server.sync(), server.me() ? screens.account() : screens.signIn()), 'login-open')
  const adminButton = button('Admin', () => { if (admin) { admin = false; drawAll() } else void openAdmin() }, 'login-admin')
  const waitingNow = el('span', { class: 'login-count', 'aria-hidden': 'true' }), told = el('span', { class: 'login-hidden', id: `login-told-${++count}` })
  adminButton.append(waitingNow); adminButton.setAttribute('aria-describedby', told.id)
  slot.append(mainButton, adminButton, told)
  const drawButtons = () => {
    const { me } = state(), n = me?.owner ? news.waiting : 0
    mainButton.textContent = me ? me.name : 'Sign in'
    adminButton.hidden = !me?.owner
    adminButton.setAttribute('aria-pressed', String(state().admin))
    waitingNow.textContent = n ? String(n) : news.trouble ? '!' : ''; waitingNow.hidden = !n && !news.trouble
    told.textContent = [n && `${many(n, 'person is', 'people are')} waiting`, news.trouble && 'something needs you'].filter(Boolean).join(', ')
    const words = me ? news.notices.filter(t => !server.seen(t)) : []
    if (board.dataset.now !== JSON.stringify(words)) {
      board.dataset.now = JSON.stringify(words)
      board.replaceChildren(...words.map(t => el('div', {}, el('p', {}, t), button('×', () => { server.see(t); drawButtons() }, 'login-link', { 'aria-label': 'Close this message' }))))
      if (words.length) dress(board)
    }
  }
  const drawAll = () => { if (!server.me()?.owner) { admin = false; if (panel.open) panel.close() } drawButtons(); onChange?.(state()) }
  server.onChange(drawAll)
  drawAll()
  // Being offline or unlucky must not sign anyone out. Only the server can do that, with a 401.
  let asked = 0
  const hear = async () => { asked = Date.now(); const said = await server.news(app).catch(() => null); if (said) { news = { notices: said.notices ?? [], waiting: said.waiting ?? 0, trouble: Boolean(said.trouble) }; drawButtons() } }
  if (server.me()) void hear()
  let was = server.me()?.id
  server.onChange(me => { if (bound && bound !== me?.id) box.close(); if (me?.id !== was) { was = me?.id; news = { notices: [], waiting: 0, trouble: false }; if (me) void hear() } })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && server.me() && Date.now() - asked > 10 * 60_000) void hear() })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { for (const b of [box, panel, board]) if (b.open || b === board) dress(b) })
  const visit = () => {
    const [, kind, token] = /^#(join|reset)=([\w-]+)$/.exec(location.hash) ?? []
    if (kind) void screens.join(token)
    else if (location.hash === '#owner') screens.owner()
    else if (location.hash === '#admin') { if (server.me()?.owner) void openAdmin(); else if (server.me()) screens.account(); else { next = 'admin'; screens.signIn() } }
  }
  addEventListener('hashchange', visit)
  visit()
  return { on: true, state, open: () => mainButton.click(), work: server.work(app), clubs: server.clubs }
}
