import demo from './demo.js';

// Shows what the app's own rules wrote about the invented afternoon. Nothing is worked out here.
const END = 1800, KIND = { Thread: 'Line', Note: 'Note', Pin: 'Saved source', Layout: 'Window layout', Interruption: 'Interruption' };
export const clock = s => `2:${String(Math.floor(s / 60)).padStart(2, '0')} PM`;
const pct = s => `${s / END * 100}%`;
let built = false;

export function rewind(stage, el) {
  if (built) return;
  built = true;
  let minute = 30, asked = 0, forgot = false, asking = false;
  const place = (n, from, to) => { n.style.left = pct(from); n.style.width = pct(to - from); return n; };
  const lane = el('div', { class: 'lane', role: 'img' }), veil = el('div', { class: 'veil' }), track = el('div', { class: 'track' }, lane, veil);
  const now = el('output', { for: 'scrub', id: 'nowAt' }), slider = el('input', { id: 'scrub', type: 'range', min: 0, max: 30, step: 1, value: 30, 'aria-describedby': 'scrubHelp' });
  const known = el('p', { class: 'known' }), cards = el('div', { class: 'cards' }), answer = el('div', { class: 'answer', role: 'status' }), forget = el('div', { class: 'forget' });
  const asks = el('fieldset', { class: 'asks' }, el('legend', {}, 'Ask about it'), demo.questions.map((q, i) => el('label', {}, el('input', { type: 'radio', name: 'ask', value: i, ...(i === 0 && { checked: true }) }), el('span', {}, q))));
  stage.replaceChildren(
    el('div', { class: 'lanes' }, track, el('div', { class: 'ticksRow', 'aria-hidden': 'true' }, [0, 600, 1200, 1800].map(s => el('span', {}, clock(s))))),
    el('ul', { class: 'legend', 'aria-label': 'Colors' }, [['atlas', 'Atlas'], ['birch', 'Birch'], ['none', 'No project'], ['idle', 'No input'], ['gap', 'Nothing recorded']].map(([c, n]) => el('li', {}, el('i', { class: c }), n))),
    el('div', { class: 'scrubber' }, el('label', { for: 'scrub' }, 'You come back at ', now), slider, el('p', { id: 'scrubHelp', class: 'help' }, 'Drag back. Only what was saved by that moment is used.')),
    known, el('div', { class: 'halves' }, el('section', { 'aria-labelledby': 'resumeTitle' }, el('h3', { id: 'resumeTitle' }, 'What the app shows you'), cards), el('section', { 'aria-label': 'Questions' }, asks, answer)), forget);

  function drawLane() {
    const v = forgot ? demo.after : demo.before;
    lane.replaceChildren(...v.gaps.map(g => place(el('i', { class: 'gap' }), g[0], g[1])),
      ...v.spans.map(s => place(el('i', { class: s.idle ? 'idle' : s.project ? s.project.toLowerCase() : 'none', 'data-id': s.id }), s.from, s.to)),
      ...v.markers.map(m => { const n = el('b', { class: 'pin', 'data-id': m.id, 'data-at': m.at }); n.style.left = pct(m.at); return n; }));
    lane.setAttribute('aria-label', 'Timeline. ' + [...v.spans.map(s => [s.from, `${clock(s.from)}: ${s.idle ? 'no input' : `${s.app}, ${s.project ?? 'no project'}`}`]), ...v.gaps.map(g => [g[0], `${clock(g[0])}: nothing recorded`]), ...v.markers.map(m => [m.at, `${clock(m.at)}: ${KIND[m.kind]}${m.text ? `, ${m.text}` : ''}`])].sort((a, b) => a[0] - b[0]).map(x => x[1]).join('. '));
  }
  function draw() {
    const v = forgot ? demo.after : demo.before, m = v.moments[minute], s = minute * 60, at = i => demo.pool[i];
    now.textContent = clock(s); slider.setAttribute('aria-valuetext', clock(s)); veil.style.left = pct(s); veil.style.width = pct(END - s); slider.style.setProperty('--at', pct(s));
    const k = at(m.known);
    known.textContent = minute === 0 ? 'Nothing is recorded yet.' : [`${k.recorded} recorded`, k.idle && `${k.idle} without input`, k.nothing && `${k.nothing} with nothing recorded`].filter(Boolean).join(' · ');
    const list = at(m.cards);
    cards.replaceChildren(...(list.length ? list.map(c => el('article', { class: `project ${c.project.toLowerCase()}` }, el('h4', {}, c.project),
      c.next ? el('p', { class: 'step' }, c.next) : el('p', { class: 'help' }, 'You left no line.'),
      c.blocker && el('p', {}, el('b', {}, 'In the way: '), c.blocker), c.next && el('p', { class: 'help' }, `Your words, ${clock(c.left)}`),
      c.last != null && el('p', { class: 'fact' }, tag('Recorded'), ` ${clock(c.last)}. ${c.lastText}`), ...c.trail.map(t => el('p', { class: 'fact' }, tag(KIND[t.kind]), ` ${clock(t.at)}. ${t.text}`)))) : [el('p', { class: 'help' }, 'Nothing to come back to yet.')]));
    const a = at(m.answers[asked]);
    answer.replaceChildren(el('h4', {}, a.headline), ...a.lines.map(l => el('p', { class: 'fact' }, tag(l.basis), ` ${l.at == null ? '' : `${clock(l.at)}. `}${l.text}`)));
    const used = new Set(a.lines.flatMap(l => l.evidence));
    for (const n of lane.children) { n.classList.toggle('used', used.has(n.dataset.id)); if (n.dataset.at) n.hidden = Number(n.dataset.at) > s; }
    lane.classList.toggle('has', used.size > 0);
  }
  const tag = words => el('span', { class: `tag ${words === 'Unknown' ? 'unknown' : words === 'Recorded' || words === 'Grouped' ? '' : 'yours'}` }, words);
  function drawForget(focus) {
    const f = demo.forgotten, span = `${clock(f.from)} to ${clock(f.to)}`;
    const b = (words, run, cls = 'plain') => el('button', { type: 'button', class: cls, onclick: run }, words);
    forget.replaceChildren(...(forgot ? [el('p', {}, `${span} is forgotten. Every answer above was worked out again without it.`), b('Bring the example back', () => { forgot = false; drawLane(); draw(); drawForget(true); })]
      : asking ? [el('p', {}, `This removes ${f.time} of recorded time and ${f.items.length} saved things: ${f.items.map(i => KIND[i].toLowerCase()).join(', ')}. In the app it cannot be undone.`), b(`Forget ${span}`, () => { forgot = true; asking = false; drawLane(); draw(); drawForget(true); }, 'button red'), b('Keep it', () => { asking = false; drawForget(true); }, 'quiet')]
      : [el('p', {}, 'Some of it is nobody’s business? Make the app forget it.'), b(`Forget ${span}…`, () => { asking = true; drawForget(true); })]));
    if (focus) forget.querySelector('button').focus();
  }
  slider.addEventListener('input', () => { minute = Number(slider.value); draw(); });
  asks.addEventListener('change', e => { asked = Number(e.target.value); draw(); });
  drawLane(); draw(); drawForget();
}
