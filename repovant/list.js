// The rules of "Your own projects", without any screen. Everything here is plain data in and plain data out.
//
// What a person says about a project is one thing, and whether they looked is another. `mark` never turns one into the other.

export const APP = 'repovant', FORMAT = 1, MOST = 200, LONGEST = 200
const ANSWERS = ['done', 'open', 'dropped']

/** One line of text, without the characters that break lines or hide things. Emoji keep the invisible parts they need. Nothing visible: empty. */
export function clean(v, max = LONGEST) {
  if (typeof v !== 'string') return ''
  const line = v.replace(/(\u{1F3F4}[\u{E0020}-\u{E007F}]+)|[\p{Cc}\p{Cf}\u2028\u2029]+/gu, (m, flag) => flag ?? (/^[\u200c\u200d]+$/.test(m) ? m : ' ')).replace(/\s+/gu, ' ').trim()
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(line) ? [...line].slice(0, max).join('') : ''
}
const time = v => typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null

/** A stored or restored entry, checked field by field. Anything unusable is null. */
export function entry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = clean(raw.name), id = typeof raw.id === 'string' && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : null
  if (!name || !id) return null
  const answer = ANSWERS.includes(raw.answer) ? raw.answer : null
  const looked = answer === 'done' ? time(raw.looked) : null
  return { id, name, answer, proof: clean(raw.proof), step: clean(raw.step), looked, before: looked ? null : time(raw.before), edited: time(raw.edited) ?? '1970-01-01T00:00:00.000Z' }
}

/** checked: you looked at it. only_said: you said so, nobody looked. */
export const mark = p => p.answer === 'done' ? (p.looked ? 'checked' : 'only_said') : p.answer ?? 'unsorted'
export const count = list => list.reduce((n, p) => { n[mark(p)]++; return n }, { checked: 0, only_said: 0, open: 0, dropped: 0, unsorted: 0 })

/** New projects from typed or pasted lines. List marks in front of a name are dropped, and so are names that are there already. */
export function add(list, text, now, newId) {
  const have = new Set(list.map(p => p.name.toLowerCase())), out = [...list]
  const left = []                                        // names that did not fit, so that they can be given back
  for (const line of String(text).split(/\r\n|[\n\r]/)) {
    const name = clean(line.replace(/^\s*(?:[-*•+]\s+(?:\[[ xX]\]\s*)?|\d+[.)]\s+)/, ''))
    if (!name || have.has(name.toLowerCase())) continue
    if (out.length >= MOST) { left.push(name); have.add(name.toLowerCase()); continue }
    have.add(name.toLowerCase())
    out.push({ id: newId(), name, answer: null, proof: '', step: '', looked: null, before: null, edited: now })
  }
  return { list: out, added: out.length - list.length, left }
}

const change = (list, id, now, f) => list.map(p => p.id === id ? { ...p, ...f(p), edited: now } : p)
/** "It is finished", with what would show it, and whether the person looked at it as it is now. */
export const finished = (list, id, now, { proof, looked }) => change(list, id, now, p => ({ answer: 'done', proof: clean(proof), step: '', looked: looked ? now : null, before: looked ? null : p.looked ?? p.before }))
export const looked = (list, id, now) => change(list, id, now, () => ({ answer: 'done', looked: now, before: null }))
/** The project changed after it was checked, so the check no longer says anything about it. Its date is kept. */
export const changed = (list, id, now) => change(list, id, now, p => ({ looked: null, before: p.looked ?? p.before }))
export const open = (list, id, now, step) => change(list, id, now, p => ({ answer: 'open', step: clean(step), looked: null, before: p.looked ?? p.before }))
export const drop = (list, id, now) => change(list, id, now, p => ({ answer: 'dropped', looked: null, before: p.looked ?? p.before }))
export const rename = (list, id, now, name) => clean(name) ? change(list, id, now, () => ({ name: clean(name) })) : list
export const remove = (list, id) => list.filter(p => p.id !== id)

/** Things worth doing, best first. Looking at something takes minutes, so it comes before work that takes days. */
export function suggestions(list) {
  const rank = p => mark(p) === 'only_said' ? (p.before ? 0 : 1) : mark(p) === 'open' ? (p.step ? 2 : 3) : 9
  return list.map((p, i) => ({ p, i, r: rank(p) })).filter(x => x.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).map(({ p, r }) => ({
    id: p.id, kind: ['look', 'look', 'step', 'choose'][r],
    what: r < 2 ? (p.proof ? `Look at it: ${p.proof}` : 'Look at it, as a stranger would') : r === 2 ? p.step : 'Choose the very next step',
    why: r === 0 ? `You checked ${p.name} once, but not since it changed or you answered again.` : r === 1 ? `You said ${p.name} is finished. You have not looked at it yet.` : r === 2 ? `${p.name} is open, and this is the step you chose.` : `${p.name} is open, and it has no next step.`,
  }))
}

export const pack = (list, now) => JSON.stringify({ app: APP, format: FORMAT, saved: now, list })
/** Reads saved data or a backup. `why` says what is wrong in words that can be shown. */
export function unpack(text) {
  let d
  try { d = JSON.parse(text) } catch { return { why: 'This is not a REPovant backup. It could not be read.' } }
  if (!d || typeof d !== 'object' || typeof d.app !== 'string') return { why: 'This is not a REPovant backup.' }
  if (d.app !== APP) return { why: `This backup belongs to another app (${clean(d.app, 30) || 'no name'}).` }
  if (d.format > FORMAT) return { newer: true, why: 'This was saved by a newer version of this page. Reload the page and try again.' }
  if (d.format !== FORMAT || !Array.isArray(d.list)) return { why: 'This backup is damaged.' }
  const seen = new Set(), list = []
  for (const raw of d.list.slice(0, MOST)) { const p = entry(raw); if (p && !seen.has(p.id)) { seen.add(p.id); list.push(p) } }
  if (d.list.length && !list.length) return { why: 'This backup is damaged.' }
  return { list, lost: d.list.length - list.length }
}

const same = (a, b) => ['name', 'answer', 'proof', 'step', 'looked', 'before'].every(k => a[k] === b[k])
/** Puts a backup into a list. Nothing newer is replaced by something older. */
export function merge(mine, theirs) {
  const out = [...mine]
  let added = 0, updated = 0, left = 0
  for (const t of theirs) {
    const i = out.findIndex(p => p.id === t.id)
    if (i >= 0) { if (t.edited > out[i].edited && !same(t, out[i])) { out[i] = t; updated++ } continue }
    const twin = p => p.name.toLowerCase() === t.name.toLowerCase()
    if (out.some(p => same(p, t)) || (t.answer === null && out.some(twin))) continue
    const plain = out.findIndex(p => twin(p) && p.answer === null)           // the same name without an answer yet: the backup has the answer
    if (plain >= 0) { out[plain] = t; updated++; continue }
    if (out.length >= MOST) { left++; continue }
    out.push(t); added++
  }
  return { list: out, added, updated, left }
}

/** The list as plain text, for a note or a README. `day` turns a saved time into a date. */
export function asText(list, day = iso => iso.slice(0, 10)) {
  const part = (title, items, line) => items.length ? [`${title}`, ...items.map(p => `- ${p.name}${line(p)}`), ''] : []
  const of = m => list.filter(p => mark(p) === m)
  return [
    ...part('You checked', of('checked'), p => ` (${p.proof ? `${p.proof}, ` : ''}checked ${day(p.looked)})`),
    ...part('Only said to be finished', of('only_said'), p => `${p.proof ? `. To look at: ${p.proof}` : ''}${p.before ? `. Last checked ${day(p.before)}` : ''}`),
    ...part('Still open', of('open'), p => p.step ? `. Next: ${p.step}` : ''),
    ...part('Let go', of('dropped'), () => ''),
    ...part('Not sorted yet', of('unsorted'), () => ''),
  ].join('\n').trim() + '\n'
}
