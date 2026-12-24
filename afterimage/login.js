// The shared sign-in for every app. One file, nothing to install, and it works in any page.
//
//   import { mountLogin } from './login.js'
//   const login = mountLogin({ app: 'proof', name: 'Proof', api: '', slot: document.querySelector('#account') })
//
// While `api` is empty, sign-in is OFF: nothing is shown, nothing is sent and nothing is stored.
// Text from the server or from a stranger is only ever set as text, never as HTML.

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
  let held = null
  const listeners = new Set()
  const read = () => { try { held = JSON.parse(localStorage.getItem(PASS) ?? 'null') } catch { /* Storage is off, so it lasts until the page closes. */ } return held }
  const keep = v => {
    held = v
    try { if (v) localStorage.setItem(PASS, JSON.stringify(v)); else localStorage.removeItem(PASS) } catch { /* As above. */ }
    for (const f of listeners) f(v?.me ?? null)
    return v?.me ?? null
  }
  async function ask(method, path, body) {
    const used = held?.token
    let r
    try {
      r = await fetch(api + path, {
        method, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(used && { authorization: `Bearer ${used}` }) },
      })
    } catch { throw new Trouble(0, 'We could not reach the server. Check your connection and try again.') }
    const said = await r.json().catch(() => ({}))
    if (r.ok) return said
    if (r.status === 401 && used && used === held?.token) keep(null)
    throw new Trouble(r.status, said.error ?? (r.status === 429 ? 'The free limit for today has been reached. Try again tomorrow.' : 'Something went wrong on our side. Try again in a minute.'))
  }
  const post = (path, body = {}) => ask('POST', path, body)
  const prove = async (email, password) => stretch(password, (await post('/salt', { email })).salt)
  read()
  // Another tab, or another app at the same address, signed in or out.
  addEventListener('storage', e => { if (e.key === PASS || e.key === null) { read(); for (const f of listeners) f(held?.me ?? null) } })
  return {
    me: () => held?.me ?? null,
    onChange: f => { listeners.add(f); return () => listeners.delete(f) },
    /** Asks the server who this is, because access can change while someone is signed in. */
    refresh: async () => { const token = held?.token; if (!token) return null; const { me } = await ask('GET', '/me'); return held?.token === token ? keep({ token, me }) : held?.me ?? null },
    request: (kind, app, email, name = '', note = '', website = '', of16 = false) => post('/ask', { kind, app, email, name, note, website, of16 }),
    signIn: async (email, password) => keep(await post('/enter', { email, proof: await prove(email, password) })),
    link: link => post('/link', { link }),
    join: async (link, email, password) => keep(await post('/join', { link, proof: await prove(email, password) })),
    owner: async (code, name, email, password) => keep(await post('/owner', { code, name, email, proof: await prove(email, password) })),
    leave: async () => { await post('/leave').catch(() => {}); keep(null) },
    password: async (old, next) => { const { email } = held.me; keep(await post('/password', { old: await prove(email, old), proof: await prove(email, next) })) },
    close: async password => { await post('/close', { proof: await prove(held.me.email, password) }); keep(null) },
    people: () => ask('GET', '/people'),
    backup: () => post('/backup'),
    restore: code => post('/restore', { code }),
    answer: (id, what) => post(`/requests/${id}`, { do: what }),
    person: (id, what, app) => post(`/people/${id}`, { do: what, app }),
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
const date = at => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })

/**
 * Puts a sign-in button in `slot` and handles everything behind it.
 * @param {{ app: string, name: string, api?: string, slot: Element, onChange?: (state: { me: object | null, allowed: boolean, admin: boolean }) => void }} o
 */
export function mountLogin({ app, name, api = '', slot, onChange }) {
  const off = { on: false, state: () => ({ me: null, allowed: false, admin: false }), open() {} }
  if (!api) return off
  const server = connect(api.replace(/\/$/, ''))
  let admin = false, count = 0
  const state = () => { const me = server.me(); return { me, allowed: Boolean(me?.apps.includes(app)), admin: Boolean(me?.owner && admin) } }

  const box = el('dialog', { class: 'login', 'aria-labelledby': 'login-title' })
  // The link in the address must not stay in the history or be sent on to another page.
  box.addEventListener('close', () => { if (/^#(?:join|reset|owner)\b/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search) })
  document.body.append(box)

  const field = (label, name, more = {}) => {
    const id = `login-${name}-${++count}`, { hint, optional, area, ...rest } = more
    const input = el(area ? 'textarea' : 'input', { id, name, required: !optional, maxLength: 200, ...(hint && { 'aria-describedby': `${id}-hint` }), ...rest })
    return el('div', { class: 'login-field' }, el('label', { for: id }, label, optional && ' (optional)'), input, hint && el('small', { id: `${id}-hint` }, hint))
  }
  const password = (label, name, complete, hint) => field(label, name, { type: 'password', autocomplete: complete, hint })
  const text = (...t) => el('p', {}, ...t)
  const link = (label, f) => el('button', { type: 'button', class: 'login-link', onclick: f }, label)

  /** Runs work once at a time, and says what went wrong where the person is looking. */
  const run = (host, work) => async e => {
    e?.preventDefault()
    if (box.dataset.busy) return
    const alert = host().querySelector('[role=alert]')
    box.dataset.busy = 'yes'; alert.textContent = ''
    try { await work() } catch (err) { alert.textContent = err instanceof Error ? err.message : 'That did not work. Try again.' } finally { delete box.dataset.busy }
  }
  const show = (title, ...children) => {
    const heading = el('h2', { id: 'login-title', tabindex: '-1' }, title)
    box.replaceChildren(el('button', { type: 'button', class: 'login-close', 'aria-label': 'Close', onclick: () => box.close() }, '×'), heading, ...children.flat().filter(Boolean))
    if (!box.open) box.showModal()
    ;(box.querySelector('input:not([readonly])') ?? heading).focus()
  }
  const form = (children, label, work) => {
    const f = el('form', {}, children, el('p', { role: 'alert', class: 'login-wrong' }), el('button', { class: 'login-main' }, label))
    f.addEventListener('submit', run(() => f, () => work(Object.fromEntries(new FormData(f)), f)))
    return f
  }
  const strong = (p, email) => { const w = weak(p, email); if (w) throw new Error(w) }

  const screens = {
    signIn: () => show('Sign in', form([
      field('Email', 'email', { type: 'email', autocomplete: 'username' }), password('Password', 'password', 'current-password'),
    ], 'Sign in', async v => { await server.signIn(v.email, v.password); arrived() }),
    text(link('I forgot my password', screens.forgot)), text('No account yet? ', link('Ask for access', screens.ask))),
    ask: () => {
      const me = server.me()
      const trap = el('div', { class: 'login-trap', 'aria-hidden': 'true' }, el('label', {}, 'Website', el('input', { name: 'website', tabindex: '-1', autocomplete: 'off' })))
      show(`Ask to use ${name}`, form([
        field('Your name', 'name', { autocomplete: 'name', maxLength: 80, value: me?.name }),
        field('Email', 'email', { type: 'email', autocomplete: 'email', hint: me ? undefined : 'Your invite goes here.', value: me?.email, readOnly: Boolean(me) }),
        field('Anything to add', 'note', { area: true, optional: true, maxLength: 500, rows: 3 }), trap,
        el('label', { class: 'login-tick' }, el('input', { type: 'checkbox', name: 'of16', required: true }), 'I am 16 or older.'),
        el('small', {}, 'Only the owner sees what you write here. If you join, your name and email are kept so that you can sign in. You can delete your account at any time.'),
      ], 'Send request', async v => {
        await server.request('join', app, v.email, v.name, v.note, v.website, v.of16 === 'on')
        show('Your request is in', text(me ? 'A person reads each request, so it can take a day or two. The app opens here once you are let in.' : `If you are let in, you will get an email at ${v.email} with a link to choose your password. A person reads each request, so it can take a day or two.`))
      }))
    },
    forgot: () => show('Get a new password', form([field('Email', 'email', { type: 'email', autocomplete: 'username' })], 'Ask for a link', async v => {
      await server.request('reset', app, v.email)
      show('Request sent', text(`If ${v.email} has an account, you will get an email with a link to choose a new password. A person sends it, so it can take a day or two.`))
    })),
    join: async token => {
      show('Checking your link')
      let who
      try { who = await server.link(token) } catch (e) { return show('This link did not work', text(e.message)) }
      const joins = who.kind === 'join'
      show(joins ? `Welcome, ${who.name}` : 'Choose a new password', text(joins ? 'Choose a password and you are in.' : 'Your old password will stop working, and other devices will be signed out.'), form([
        field('Email', 'email', { type: 'email', autocomplete: 'username', value: who.email, readOnly: true }), password('Password', 'password', 'new-password', LONG),
      ], joins ? 'Create my account' : 'Save and sign in', async v => { strong(v.password, who.email); await server.join(token, who.email, v.password); arrived() }))
    },
    owner: () => {
      const f = form([
        password('Owner code', 'code', 'off', 'The one you saved in Cloudflare as Owner_Code.'), field('Your name', 'name', { autocomplete: 'name', maxLength: 80 }),
        field('Email', 'email', { type: 'email', autocomplete: 'username' }), password('New password', 'password', 'new-password', LONG),
      ], 'Save and sign in', async v => { strong(v.password, v.email); await server.owner(v.code, v.name, v.email, v.password); arrived() })
      const back = run(() => f, async () => {
        const { people } = await server.restore(f.elements.code.value)
        show('Everything is back', text(`${people} ${people === 1 ? 'person' : 'people'} came back from the safe copy. Sign in with your usual password.`), el('button', { type: 'button', class: 'login-main', onclick: screens.signIn }, 'Sign in'))
      })
      show('Set up the owner account', text('For the person who runs these apps. If you forget your password, come back here to set a new one.'), f,
        el('details', {}, el('summary', {}, 'Starting again after losing the database?'), text('Type the owner code above, then bring back the newest safe copy. This only works while the server is empty.'), el('button', { type: 'button', onclick: back }, 'Bring everything back')))
    },
    account: () => {
      const { me, allowed } = state()
      if (!me) return screens.signIn()
      show('Your account', text('Signed in as ', el('b', {}, me.name), `, ${me.email}.`),
        !allowed && text(`Your account does not include ${name} yet. `, link('Ask for access', screens.ask)),
        el('div', { class: 'login-row' },
          me.owner && el('button', { type: 'button', class: 'login-main', onclick: () => screens.people() }, 'People'),
          el('button', { type: 'button', onclick: async () => { await server.leave(); box.close() } }, 'Sign out')),
        el('details', {}, el('summary', {}, 'Change password'), form([password('Current password', 'old', 'current-password'), password('New password', 'next', 'new-password', LONG)], 'Change password',
          async v => { strong(v.next, me.email); await server.password(v.old, v.next); show('Password changed', text('Other devices have been signed out.')) })),
        !me.owner && el('details', {}, el('summary', {}, 'Delete my account'), text('This deletes your account and everything saved in it, for every app. It cannot be undone.'),
          form([password('Your password', 'confirm', 'current-password')], 'Delete my account', async v => { await server.close(v.confirm); show('Your account is gone', text('Everything saved in it has been deleted.')) })))
    },
    people: async invite => {
      let all
      try { all = await server.people() } catch (e) { return show('People', text(e.message)) }
      const body = el('div', { class: 'login-people' }, el('p', { role: 'alert', class: 'login-wrong' }))
      const act = (label, work, kind = '') => el('button', { type: 'button', class: kind, onclick: run(() => body, async () => { const r = await work(); await screens.people(r?.token ? r : undefined) }) }, label)
      const appName = id => ({ secondself: 'Second Self', learnmath: 'LearnMath', crossexam: 'CrossExam', 'read-it-to-me': 'Read it to me' })[id] ?? id.replace(/^./, c => c.toUpperCase())
      const row = (who, about, ...buttons) => el('li', {}, el('div', {}, el('b', {}, who.name), ` ${who.email}`, el('small', {}, about), who.note && el('blockquote', {}, who.note)), el('div', { class: 'login-row' }, buttons))
      const about = w => `${w.kind === 'join' ? `Wants to use ${appName(w.app)}` : 'Forgot their password'}, ${date(w.at)}`
      const part = (title, rows, none) => (rows.length || none) && el('section', {}, el('h3', {}, title), rows.length ? el('ul', {}, rows) : text(none))
      const by = s => all.waiting.filter(w => w.state === s)
      body.append(...[
        invite && ready(invite),
        part('Waiting for you', by('waiting').map(w => row(w, about(w), act(w.kind === 'join' ? 'Approve' : 'Make a link', () => server.answer(w.id, 'approve'), 'login-main'), act('Decline', () => server.answer(w.id, 'decline')))), 'Nobody is waiting.'),
        part('Approved, not signed in yet', by('invited').map(w => row(w, about(w), act('Make a new link', () => server.answer(w.id, 'approve')), act('Cancel', () => server.answer(w.id, 'decline'))))),
        part('Have an account', all.people.map(p => row(p, p.owner ? 'You, the owner' : `${p.apps.map(appName).join(', ') || 'No apps'}. Last here ${date(p.seen)}`,
          !p.owner && [
            p.apps.includes(app) ? act(`Close ${name}`, () => server.person(p.id, 'shut', app)) : act(`Open ${name}`, () => server.person(p.id, 'open', app)),
            act('New password link', () => server.person(p.id, 'reset')),
            el('details', {}, el('summary', {}, 'Remove'), text(`This deletes ${p.name}'s account and everything saved in it, for every app.`), act(`Remove ${p.name}`, () => server.person(p.id, 'remove'), 'login-bad')),
          ]))),
        el('section', {}, el('h3', {}, 'Safe copy'), text(!all.copy.ready ? 'The daily copy is not set up yet, so everything lives only on Cloudflare.' : `Copied to your private repository once a day, locked with your owner code. ${all.copy.at ? `Last copy: ${new Date(all.copy.at).toLocaleString()}.` : 'No copy has been made yet.'}`),
          all.copy.trouble && text(`The last copy did not work. ${all.copy.trouble}.`), all.copy.ready && act('Copy now', () => server.backup())),
      ].filter(Boolean))
      show('People', body)
    },
  }
  /** The email for an invite. The owner sends it from their own address, so nothing here can send mail. */
  const ready = i => {
    const url = `${i.url || location.href.split('#')[0]}#${i.kind}=${i.token}`, hello = i.name.split(' ')[0]
    const subject = i.kind === 'join' ? 'Your invite' : 'Your new password'
    const words = i.kind === 'join'
      ? `Hi ${hello},\n\nYou're in. Open this link to choose a password and start:\n\n${url}\n\nIt works once, for 7 days, and it is only for you.`
      : `Hi ${hello},\n\nOpen this link to choose a new password:\n\n${url}\n\nIt works once, for 7 days, and it is only for you. If you did not ask for this, tell me and do not open it.`
    const copy = el('button', { type: 'button', onclick: async () => { await navigator.clipboard.writeText(words); copy.textContent = 'Copied' } }, 'Copy the message')
    return el('section', { class: 'login-ready', role: 'status' }, text(el('b', {}, `The email to ${i.name} is ready.`), ` Send it to ${i.email} and nobody else, because whoever opens the link first gets the account.`),
      el('div', { class: 'login-row' }, el('a', { href: `mailto:${encodeURIComponent(i.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(words)}` }, 'Open in your email app'), copy))
  }
  const arrived = () => { box.close(); if (!state().allowed) screens.account() }

  const button = el('button', { type: 'button', class: 'login-open', onclick: () => (server.me() ? screens.account() : screens.signIn()) })
  const adminButton = el('button', { type: 'button', class: 'login-admin', onclick: () => { admin = !admin; draw() } }, 'Admin')
  slot.append(button, adminButton)
  const draw = () => {
    const s = state()
    if (!s.me?.owner) admin = false
    button.textContent = s.me ? s.me.name : 'Sign in'
    adminButton.hidden = !s.me?.owner
    adminButton.setAttribute('aria-pressed', String(admin))
    onChange?.(state())
  }
  server.onChange(draw)
  draw()
  // Being offline or unlucky must not sign anyone out. Only the server can do that, with a 401.
  void server.refresh().catch(() => {})
  const visit = () => {
    const [, kind, token] = /^#(join|reset)=([\w-]+)$/.exec(location.hash) ?? []
    if (kind) void screens.join(token)
    else if (location.hash === '#owner') screens.owner()
  }
  addEventListener('hashchange', visit)
  visit()
  return { on: true, state, open: () => button.click(), work: server.work(app) }
}
