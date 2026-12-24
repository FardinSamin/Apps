// The demo. Every word under "What was found" comes from demo.json, which the Windows program wrote (web/demo/make_demo.py).
import { DATA } from './demo-data.js'
import { el, fold, mark } from './dom.js'

const NUMBERS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']
const upper = s => s.replace(/^./, c => c.toUpperCase())
const RESULT = { MET: 'found', UNMET: 'not as you asked', UNKNOWN: 'can’t tell' }

export function mountDemo(rows, tally) {
  const changed = new Set()
  let openId = 'lantern'
  const now = p => changed.has(p.id) ? p.change : p.now

  function inside(p) {
    const s = now(p)
    return [
      el('p', { class: 'about' }, `${p.about}.`),
      el('ul', { class: 'asked' }, s.tasks.map(t => t.asked.length
        ? t.asked.map(a => el('li', {}, mark(s.kind === 'your_word' ? 'm-your_word your_word' : t.kind === 'stale' ? 'm-stale stale' : `m-${a.result}`, `${a.title}: ${t.kind === 'stale' ? 'out of date' : RESULT[a.result]}`), el('p', {}, `${upper(a.why)}.`)))
        : el('li', {}, mark(t.done ? 'm-only_said only_said' : 'm-open open', `${t.title}: ${t.done ? 'you said it is done' : 'still open'}`), t.done && el('p', {}, 'Nothing was named that would show it.')))),
      el('p', { class: 'next' }, el('b', {}, 'Next: '), s.next === 'Nothing' ? 'nothing.' : `${s.next}.`),
      p.change && el('div', { class: 'btns' }, el('button', { type: 'button', class: changed.has(p.id) ? '' : 'main', 'data-focus': `demo-${p.id}-do`, onclick: () => { if (!changed.delete(p.id)) changed.add(p.id); draw() } }, changed.has(p.id) ? 'Put it back' : p.change.label)),
    ]
  }
  function draw() {
    const focus = document.activeElement?.dataset?.focus
    const all = DATA.projects.map(now), said = all.filter(s => s.said === 'Finished').length, shown = all.filter(s => s.said === 'Finished' && s.kind === 'shown').length
    const text = `${NUMBERS[said]} are said to be finished. ${NUMBERS[shown]} ${shown < 2 ? 'is' : 'are'} shown to be.`
    if (tally.textContent !== text) tally.textContent = text
    rows.replaceChildren(...DATA.projects.map(p => {
      const s = now(p), id = `demo-${p.id}`
      return el('li', {}, fold({
        id, isOpen: openId === p.id, onToggle: () => { openId = openId === p.id ? null : p.id; draw() },
        cells: [el('b', {}, p.title), el('span', { class: 'saidword' }, s.said), mark(s.kind, s.found === '—' ? 'Nothing to check yet' : s.kind === 'open' ? `Still open, ${s.found}` : s.found)], inside: () => inside(p),
      }))
    }))
    if (focus) rows.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true })
  }
  draw()
}
