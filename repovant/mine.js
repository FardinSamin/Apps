// "Now your own": the list, its questions and its saving. The rules are in list.js; this file only draws and stores.
import * as L from './list.js'
import { el, fold, mark } from './dom.js'

const KEY = 'repovant:list', DRAFT = 'repovant:draft'
const WORDS = { checked: 'You checked', only_said: 'Only said', open: 'Still open', dropped: 'Let go', unsorted: 'Not sorted yet' }
const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('')
const now = () => new Date().toISOString()
const day = iso => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
const stamp = (iso = now()) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const NO_ROOM = `The list holds ${L.MOST} projects.`

export function mountMine(desk, said, signedIn = () => false) {
  let list = [], trouble = '', full = false      // trouble: saving does not work, and why. full: only for lack of room, so it is tried again.
  let asking = null                            // { id, step: 'is' | 'proof' | 'next' }
  let openId = null, adding = false, passed = new Set(), later = new Set(), wiping = false, timer = 0
  let draft = {}
  try { draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}') ?? {} } catch { /* Half-typed words then last until the page closes. */ }
  const keepDraft = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify(draft)) } catch { /* As above. */ } }
  const forget = id => { for (const k in draft) if (k.endsWith(`:${id}`)) delete draft[k]; keepDraft() }
  const start = a => { asking = a; adding = false }

  // ---- saving
  function read() {
    let text
    try { text = localStorage.getItem(KEY) } catch { trouble = 'This browser does not let the page save anything.'; return false }
    if (text === null) { list = []; return true }
    const r = L.unpack(text)
    if (r.newer) { trouble = 'The saved list was made by a newer version of this page. Reload the page to use it. Changes made here are not saved.'; return false }
    if (r.list && !r.lost) { list = r.list; return true }
    try { localStorage.setItem(`repovant:unreadable-${Date.now()}`, text); if (r.list) { list = r.list; localStorage.setItem(KEY, L.pack(list, now())) } else { list = []; localStorage.removeItem(KEY) } } catch { trouble = 'The saved list could not be read, and this browser has no room to put it aside. Nothing was changed.'; return false }
    return true
  }
  /** Every change starts from the newest saved list, because another tab may have changed it. Answers whether it is really saved. */
  function save(f, words, undo) {
    const before = list
    if (!trouble) { const had = list; if (!read()) list = had }
    list = f(list)
    if (!trouble || full) try {
      if (list.length) localStorage.setItem(KEY, L.pack(list, now())); else localStorage.removeItem(KEY)
      trouble = ''; full = false
    } catch { trouble = 'This browser has no room left, so the last changes are not saved.'; full = true }
    if (words) say(words, undo && (() => save(undo(before), 'Put back.')))
    draw()
    return !trouble
  }
  function say(words, undo, toUndo) {
    clearTimeout(timer)
    said.replaceChildren(words, undo ? el('button', { type: 'button', onclick: undo }, 'Undo') : '')
    if (undo && toUndo) said.querySelector('button').focus({ preventScroll: true })
    timer = setTimeout(function hide() { if (said.contains(document.activeElement)) timer = setTimeout(hide, 4000); else said.replaceChildren() }, undo ? 15000 : 5000)
  }
  function download(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type })), a = el('a', { href: url, download: name })
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000)
  }

  // ---- pieces
  const btn = (label, onclick, main, key) => el('button', { type: 'button', class: main ? 'main' : '', 'data-focus': key ?? `b-${label}`, onclick }, label)
  const quiet = (label, onclick) => el('button', { type: 'button', class: 'link', 'data-focus': `q-${label}`, onclick }, label)
  const field = (name, label, { hint, area, value = '', of = '' } = {}) => {
    const at = of ? `${name}:${of}` : name                     // half-typed words belong to one project
    const input = el(area ? 'textarea' : 'input', { id: `f-${name}`, 'data-focus': `f-${name}`, maxLength: area ? 20000 : L.LONGEST, autocomplete: 'off', 'aria-describedby': hint ? `f-${name}-hint` : undefined, ...(area ? { rows: 5 } : { type: 'text' }) })
    input.value = draft[at] ?? value
    input.addEventListener('input', () => { draft[at] = input.value; keepDraft() })
    return el('div', { class: 'field' }, el('label', { for: `f-${name}` }, label), hint && el('small', { id: `f-${name}-hint` }, hint), input)
  }
  const value = name => desk.querySelector(`#f-${name}`)?.value ?? ''
  const form = (work, ...inside) => { const f = el('form', { class: 'sheet card' }, inside); f.addEventListener('submit', e => { e.preventDefault(); work() }); return f }
  const go = f => () => { f(); draw(true) }
  const find = id => list.find(p => p.id === id)

  function addCard() {
    return form(() => {
      let r, old = []
      const typed = value('names')
      save(l => (old = l, r = L.add(l, typed, now(), newId)).list)
      if (!r.added) return say(r.left.length ? NO_ROOM : L.clean(typed) ? 'Those are in the list already.' : 'Type at least one name first.')
      draft.names = r.left.join('\n'); keepDraft(); adding = r.left.length > 0
      const had = new Set(old.map(p => p.id)), fresh = new Set(r.list.filter(p => !had.has(p.id)).map(p => p.id))
      say(`${plural(r.added, 'project', 'projects')} added.${r.left.length ? ` ${r.left.length} did not fit and are still in the box. ${NO_ROOM}` : ''}`, () => { draft.names = typed; keepDraft(); save(l => l.filter(p => !fresh.has(p.id) || p.answer !== null), 'Taken out again.'); asking = null; adding = list.length > 0; draw(true) })
      draw(true)
    }, el('h3', { tabindex: '-1' }, list.length ? 'Add projects' : 'Which projects do you have?'), field('names', 'One name per line', { area: true, hint: 'You can paste a list.' }),
    el('div', { class: 'btns' }, el('button', { class: 'main', 'data-focus': 'add' }, list.length ? 'Add' : 'Start sorting'), list.length ? btn('Cancel', go(() => { adding = false; delete draft.names; keepDraft() })) : btn('Restore a backup', restore)))
  }

  function ask(p, position) {
    const { step } = asking, back = () => { asking = asking.direct || step === 'is' ? null : { id: p.id, step: 'is', edit: asking.edit }; forget(p.id) }
    const head = [position && el('p', { class: 'small' }, position), el('h3', { tabindex: '-1' }, p.name)]
    const close = words => { asking = null; forget(p.id); openId = null; say(words) }
    if (step === 'is') return el('div', { class: 'sheet card' }, head, el('p', {}, 'Is it finished?'), el('div', { class: 'btns' },
      btn('Yes, finished', go(() => { asking = { ...asking, step: 'proof' } })), btn('Not yet', go(() => { asking = { ...asking, step: 'next' } })),
      btn('Let it go', () => { save(l => L.drop(l, p.id, now())); close(`${p.name}: let go.`); draw(true) })),
    asking.edit ? quiet('Cancel', go(back)) : quiet('Ask me later', go(() => { later.add(p.id); asking = null })))
    if (step === 'proof') {
      const done = looked => () => { const proof = value('proof'); save(l => L.finished(l, p.id, now(), { proof, looked })); close(looked ? `${p.name}: you checked.` : `${p.name}: only said, for now.`); draw(true) }
      return el('div', { class: 'sheet card', onkeydown: e => { if (e.key === 'Enter' && e.target.id === 'f-proof') { e.preventDefault(); desk.querySelector('[data-focus="b-Yes, I looked"]').focus() } } }, head, field('proof', 'What would show a stranger that it is finished?', { hint: 'Optional. For example: the page opens on my phone.', value: p.proof, of: p.id }),
        el('p', {}, 'Have you looked at that yourself, as it is now?'), el('div', { class: 'btns' }, btn('Yes, I looked', done(true)), btn('Not yet', done(false), false, 'b-notlooked')), quiet('Back', go(back)))
    }
    if (step === 'name') return form(() => {
      const name = L.clean(value('name'))
      if (!name) return say('Type a name first.')
      save(l => L.rename(l, p.id, now(), name)); close('Renamed.'); draw(true)
    }, head, field('name', 'New name', { value: p.name, of: p.id }), el('div', { class: 'btns' }, el('button', { class: 'main', 'data-focus': 'keep' }, 'Save'), quiet('Cancel', go(back))))
    return form(() => { const s = value('step'); save(l => L.open(l, p.id, now(), s)); close(`${p.name}: still open.`); draw(true) }, head,
      field('step', 'What is the very next step?', { hint: 'Optional. Something small you could start today.', value: p.step, of: p.id }), el('div', { class: 'btns' }, el('button', { class: 'main', 'data-focus': 'keep' }, 'Save'), quiet('Back', go(back))))
  }

  function suggestion() {
    const all = L.suggestions(list), s = all.find(x => !passed.has(x.id + x.kind)) ?? (passed.clear(), all[0])
    const off = list.filter(p => p.answer === null).length
    if (!s && off) return el('div', { class: 'sheet card' }, el('h3', { tabindex: '-1' }, `${plural(off, 'project has', 'projects have')} no answer yet`), el('div', { class: 'btns' }, btn('Sort now', go(() => later.clear()), true)))
    if (!s) return list.length ? el('div', { class: 'sheet card' }, el('h3', { tabindex: '-1' }, 'Nothing to do here'), el('p', {}, L.count(list).checked ? 'You have looked at everything you call finished. Come back when one of them changes.' : 'Everything here has been let go.')) : ''
    const p = find(s.id)
    const answers = {
      look: () => [btn('I looked, and it is finished', () => { save(l => L.looked(l, p.id, now()), `${p.name}: you checked.`); draw(true) }, true, 's-1'), btn('It is not finished', go(() => { start({ id: p.id, step: 'next', edit: true, direct: true }) }))],
      step: () => [btn('Done', go(() => { start({ id: p.id, step: 'is', edit: true }); draft[`step:${p.id}`] = ''; keepDraft() }), true, 's-1')],
      choose: () => [btn('Choose it', go(() => { start({ id: p.id, step: 'next', edit: true, direct: true }) }), true, 's-1')],
    }[s.kind]()
    return el('div', { class: 'sheet card suggest' }, el('p', { class: 'small' }, 'Do this next'), el('h3', { tabindex: '-1' }, s.what), el('p', {}, s.why),
      el('div', { class: 'btns' }, answers, all.length > 1 && btn('Something else', go(() => passed.add(s.id + s.kind)))))
  }

  function row(p) {
    const m = L.mark(p), id = `mine-${p.id}`
    return el('li', { class: 'mineRow' }, fold({
      id, isOpen: openId === p.id, onToggle: () => { openId = openId === p.id ? null : p.id; draw() },
      cells: [el('b', {}, p.name), mark(m, WORDS[m])],
      inside: () => [
        m === 'checked' && el('p', {}, `You looked at it on ${day(p.looked)}${p.proof ? `: ${p.proof}` : ''}.`),
        m === 'only_said' && el('p', {}, p.before ? `You checked it on ${day(p.before)}, but not since you changed it or answered again.` : 'You said it is finished. You have not looked yet.', p.proof && ` To look at: ${p.proof}.`),
        m === 'open' && el('p', {}, p.step ? `Next: ${p.step}` : 'No next step yet.'),
        m === 'dropped' && el('p', {}, 'You let it go. That is an answer too.'),
        el('div', { class: 'btns' },
          m === 'checked' && btn('I changed it since', () => save(l => L.changed(l, p.id, now()), `${p.name}: only said, until you look again.`)),
          m === 'only_said' && btn('I looked, and it is finished', () => save(l => L.looked(l, p.id, now()), `${p.name}: you checked.`)),
          btn(m === 'unsorted' ? 'Sort it' : 'Answer again', go(() => { start({ id: p.id, step: 'is', edit: true }) })),
          btn('Rename', go(() => { start({ id: p.id, step: 'name', edit: true, direct: true }) })),
          btn('Remove', () => { const at = list.findIndex(x => x.id === p.id), old = find(p.id); openId = null; if (asking?.id === p.id) asking = null
            save(l => L.remove(l, p.id)); say(`${p.name} removed.`, () => { save(l => l.some(x => x.id === old.id) ? l : [...l.slice(0, at), old, ...l.slice(at)], 'Put back.'); openId = p.id; draw(`mine-${p.id}`) }, true) })),
      ],
    }))
  }

  function restore() {
    const pick = el('input', { type: 'file', accept: '.json,application/json' })
    pick.addEventListener('change', async () => {
      const file = pick.files[0]
      if (!file) return
      if (file.size > 2_000_000) return say('That file is too large to be a backup of this list.')
      let text
      try { text = await file.text() } catch { return say('That file could not be read.') }
      const r = L.unpack(text)
      if (r.why) return say(r.why)
      let m
      save(l => (m = L.merge(l, r.list)).list)
      asking = null; adding = false
      const parts = [m.added && `${plural(m.added, 'project', 'projects')} added`, m.updated && `${plural(m.updated, 'project', 'projects')} updated`].filter(Boolean)
      say(`${parts.length ? `${parts.join(', ')}.` : 'Nothing to add. Your list has all of it already.'}${r.lost ? ` ${plural(r.lost, 'entry', 'entries')} could not be read.` : ''}${m.left ? ` ${m.left} did not fit. ${NO_ROOM}` : ''}`)
      draw(true)
    })
    pick.click()
  }
  async function copy() {
    const text = L.asText(list, stamp)
    try { await navigator.clipboard.writeText(text); say('Copied as text.') } catch { download(text, `repovant-list-${stamp()}.txt`, 'text/plain'); say('Copying is blocked here, so the text was saved as a file.') }
  }

  /** `waiting`: projects whose question is on its way. They are counted, and listed once they have an answer or are put off. */
  function board(waiting) {
    const listed = list.filter(p => !waiting.includes(p))
    const n = L.count(list), sum = ['checked', 'only_said', 'open', 'dropped', 'unsorted'].filter(k => n[k]).map(k => `${n[k]} ${k === 'checked' ? 'checked by you' : WORDS[k].toLowerCase()}`).join(', ')
    const order = ['only_said', 'open', 'unsorted', 'checked', 'dropped']
    return [
      listed.length > 0 && el('div', { class: 'sheet' }, el('div', { class: 'sheethead' }, el('h3', {}, plural(list.length, 'project', 'projects')), el('p', {}, sum)),
        el('ul', { class: 'rows' }, order.flatMap(k => listed.filter(p => L.mark(p) === k)).map(row))),
      el('div', { class: 'tools' }, quiet('Add projects', go(() => { adding = true })), quiet('Copy as text', copy), quiet('Save a backup', () => { download(L.pack(list, now()), `repovant-backup-${stamp()}.json`, 'application/json'); say('Backup saved.') }), quiet('Restore a backup', restore),
        quiet('Delete the list', go(() => { wiping = true }))),
      wiping && el('div', { class: 'sheet card wipe' }, el('h3', { tabindex: '-1' }, 'Delete the whole list?'), el('div', { class: 'btns' }, btn('Delete it', () => {
        const old = list, words = draft; wiping = false; asking = null; openId = null; adding = false; draft = {}; keepDraft()
        const gone = save(() => [])
        say(gone ? 'The list is deleted.' : 'The list could not be deleted from this browser. Reload the page to see what is still saved.', gone && (() => { draft = words; keepDraft(); save(l => L.merge(l, old).list, 'Put back.'); draw(true) }))
        draw(true)
      }), btn('Keep it', () => { wiping = false; draw('q-Delete the list') }))),
    ]
  }

  /** Saved data that could not be read. It is the person's, so they decide what happens to it. */
  function putAside() {
    let keys = []
    try { keys = Object.keys(localStorage).filter(k => k.startsWith('repovant:unreadable-')) } catch { /* Then there is nothing to show. */ }
    return keys.length > 0 && el('div', { class: 'trouble' }, el('p', {}, 'Part of the saved list could not be read. The original is still in this browser.'), el('div', { class: 'tools' },
      quiet('Save it as a file', () => { for (const k of keys) download(localStorage.getItem(k), `${k.replace(':', '-')}.txt`, 'text/plain') }), quiet('Delete it', () => { for (const k of keys) localStorage.removeItem(k); say('The unreadable copy is deleted.'); draw(true) })))
  }

  /** Draws everything from the state. Focus stays where it was, goes to the new question when `move` is true, or to the part that `move` names. */
  function draw(move) {
    const focus = desk.contains(document.activeElement) ? document.activeElement : null, key = focus?.dataset?.focus, at = focus?.selectionStart, to = focus?.selectionEnd
    if (asking && !find(asking.id)) { asking = null; say('That project was removed in another tab.') }
    const left = list.filter(p => p.answer === null && !later.has(p.id))
    if (!asking && !adding && left.length) asking = { id: left[0].id, step: 'is' }
    const top = !list.length || adding ? addCard() : asking ? ask(find(asking.id), !asking.edit && left.length > 1 ? `${left.length} left to sort` : '') : suggestion()
    const notes = [trouble && el('p', { class: 'trouble', role: 'alert' }, `${trouble} What you do here lasts until you close the page. Save a backup to keep it.`), putAside()]
    desk.replaceChildren(...[notes, top, list.length ? board(asking && !asking.edit ? left : []) : '',
      list.length && !trouble ? el('p', { class: 'where' }, `Saved only in this browser. Clearing the browser’s data deletes it, and Safari may do so after seven days of use without a visit here. A backup is a file you keep.${signedIn() ? ' Signing in does not copy this list.' : ''}`) : ''].flat(Infinity).filter(Boolean))
    if (move === true) {
      const h = desk.querySelector('.wipe h3') ?? desk.querySelector('.card h3')
      h?.focus({ preventScroll: true })
      const r = h?.getBoundingClientRect()
      if (r && (r.top < 0 || r.bottom > innerHeight)) h.scrollIntoView({ block: 'center' })
    } else if (typeof move === 'string') {
      desk.querySelector(`[data-focus="${CSS.escape(move)}"]`)?.focus({ preventScroll: true })
    } else if (key) {
      // The button that was pressed may be gone. Then the line it belonged to is the nearest place.
      const n = desk.querySelector(`[data-focus="${CSS.escape(key)}"]`) ?? desk.querySelector(`[data-focus="${CSS.escape(`mine-${openId}`)}"]`) ?? desk.querySelector('.card h3')
      n?.focus({ preventScroll: true })
      if (n && at !== null && at !== undefined && 'setSelectionRange' in n) n.setSelectionRange(at, to)
    }
  }
  addEventListener('pageshow', e => { if (e.persisted) { if (!trouble) read(); draw() } })
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) { if (!trouble) read(); draw() } })
  read()
  draw()
  return { draw }
}
