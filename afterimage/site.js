import * as R from './rules.js';
import { rewind } from './rewind.js';
import { LOGIN_SERVER } from './settings.js';

const $ = id => document.getElementById(id);
const KEY = 'afterimage:lines', DRAFT = 'afterimage:draft', ASIDE = 'afterimage:unreadable-', FIELDS = ['next', 'name', 'blocker', 'where'];
/** Makes an element. Text is always text, never HTML. */
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}

// Storage. Every change starts from what is saved now, so two tabs do not overwrite each other.
let tasks = [], mode = null, calendarFor = null, stuck = false, setAside = false;
function load() {
  let raw;
  try { raw = localStorage.getItem(KEY); } catch { trouble('This browser does not let the page save anything, so lines cannot be kept here. A private window or a strict setting can cause this.'); return []; }
  if (raw === null) return [];
  const r = R.read(raw);
  if (r.tasks) return r.tasks;
  // A later version of this page saved it. It is sound, so leave it alone.
  if (r.newer) { stuck = true; trouble('Your lines were saved by a newer version of this page. They are safe. Reload the page to see them.', 'Reload', () => location.reload()); return []; }
  // Never overwrite what cannot be read. Set it aside, or save nothing at all.
  try { localStorage.setItem(ASIDE + Date.now(), raw); localStorage.removeItem(KEY); showAside(); } catch {
    stuck = true;
    trouble('Your saved lines could not be read, and there is no room to set them aside. Until you save them as a file and erase everything, nothing new can be kept.', 'Save them as a file', () => download('afterimage-unreadable.json', raw), 'Erase everything', askErase);
  }
  return [];
}
/** Data that could not be read stays reachable until the person removes it. */
function showAside() {
  let keys = [];
  try { keys = Object.keys(localStorage).filter(k => k.startsWith(ASIDE)); } catch { /* Said already. */ }
  setAside = keys.length > 0;
  if (setAside) trouble('Some saved lines could not be read. They were set aside and nothing was deleted.', 'Save them as a file', () => download('afterimage-unreadable.json', keys.map(k => localStorage.getItem(k)).join('\n')), 'Remove them', () => {
    const kept = keys.map(k => [k, localStorage.getItem(k)]);
    keys.forEach(k => localStorage.removeItem(k)); $('trouble').hidden = true; heading().focus();
    toast('Removed.', () => { try { for (const [k, v] of kept) localStorage.setItem(k, v); } catch { /* Shown below, as far as it went. */ } showAside(); });
  });
}
function store(f) {
  const before = load(), after = f(before);
  if (stuck) return false;
  try { localStorage.setItem(KEY, R.write(after)); } catch { return false; }
  tasks = after;
  return true;
}
function trouble(words, ...actions) {
  const box = $('trouble'), row = el('div', { class: 'row' });
  for (let i = 0; i < actions.length; i += 2) row.append(el('button', { type: 'button', class: 'plain', onclick: actions[i + 1] }, actions[i]));
  box.replaceChildren(el('p', {}, words), row); box.hidden = false; box.scrollIntoView({ block: 'nearest' });
}
/** When nothing at all can be saved, the page has already said why. */
const cannotSave = fields => stuck || trouble('This could not be saved. The browser’s storage is full or blocked. What you wrote is still here.', 'Copy it', () => copy(fields));

// Messages. One with a button stays until it is used, closed or replaced.
let toastTimer, clearing = false, tied = false; // Tied to a form: gone when one opens.
function toast(words, undo, does = 'Undo') {
  clearing = tied = false;
  clearTimeout(toastTimer);
  $('undo').textContent = does; $('say').textContent = ''; setTimeout(() => { $('say').textContent = words; }, 50);
  $('toast').hidden = false; $('toastText').textContent = words; $('undo').hidden = !undo; $('undo').onclick = undo ? () => { hideToast(); undo(); } : null;
  if (!undo) toastTimer = setTimeout(hideToast, 7000);
}
function hideToast() { $('toast').hidden = true; $('toastText').textContent = ''; }
$('closeToast').onclick = () => { hideToast(); heading().focus(); };

/** Puts one task back as it was, unless something else has changed it since. `after` runs once that has worked. */
function undoer(before, id, after) {
  const now = tasks.find(t => t.id === id)?.changed ?? null;
  return () => {
    const current = load().find(t => t.id === id);
    if ((current?.changed ?? null) !== now) { toast('This changed in the meantime, so it was left alone.'); draw(); return; }
    const old = before.find(t => t.id === id);
    if (!store(list => old ? (list.some(t => t.id === id) ? list.map(t => t.id === id ? { ...old, changed: Math.max(Date.now(), t.changed + 1) } : t) : [...list, old]) : R.remove(list, id))) { trouble('This could not be undone. The browser’s storage is full or blocked.'); return; }
    const said = after?.(); draw(); toast(said || 'Undone.'); focusCard(id);
  };
}
function act(id, f, words, then) {
  const before = load();
  if (!before.some(t => t.id === id)) { tasks = before; draw(); toast('This line is no longer here.'); return; }
  const held = mode?.id === id && touched();
  if (!store(f)) { stuck || trouble('This change could not be saved. The browser’s storage is full or blocked.'); return; }
  const at = [...$('open').children].findIndex(li => li.dataset.id === id);
  if (mode?.id === id && !tasks.some(t => t.id === id)) held ? orphan() : reset(); // What was typed in its open form stays.
  draw(); toast(words, undoer(before, id)); then ? then() : focusNear(at);
}
/** Stays where the person was: the card that moved up, or the one before it. */
function focusNear(at) { const cards = $('open').children; (cards.length && at >= 0 ? cards[Math.min(at, cards.length - 1)].querySelector('h3') : at < 0 && !$('doneBox').hidden ? $('doneTitle') : heading()).focus(); }

// Files and text that leave the page.
function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type })), a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function copy(words) {
  try { await navigator.clipboard.writeText(words); toast('Copied.'); } catch {
    const on = document.activeElement, t = el('textarea', { 'aria-hidden': 'true', class: 'off' }); t.value = words; document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); on?.focus({ preventScroll: true }); toast(ok ? 'Copied.' : 'The browser did not allow copying.');
  }
}

// The form.
const form = $('form'), values = () => Object.fromEntries(FIELDS.map(f => [f, $(f).value]));
let typed = false; // Whether the words in the form were typed in this tab.
const fill = v => { typed = false; for (const f of FIELDS) $(f).value = v?.[f] ?? ''; $('more').open = !!(v?.blocker || v?.where); };
const asText = v => [v.name, v.next, v.blocker && `In the way: ${v.blocker}`, v.where].filter(Boolean).join('\n');
// What is being typed is kept too, apart for each task, until it is left or dropped.
// A second plain line, from another tab or a deleted task, gets a place of its own. So does each correction.
let plain = DRAFT, held = null;
const draftKey = (m = mode) => m?.spare ?? (m?.id ? `${DRAFT}:${m.kind}:${m.kind === 'edit' ? m.at + ':' : ''}${m.id}` : plain);
const ownPlace = () => { const k = `${DRAFT}:new:${R.newId()}`; if (mode?.id) mode.spare = k; else plain = k; held = null; };
function plains() { try { return Object.keys(localStorage).filter(k => k === DRAFT || k.startsWith(DRAFT + ':new:')).sort(); } catch { return []; } }
const nextPlain = () => { plain = plains()[0] ?? DRAFT; };
function readDraft(m = mode) { try { const raw = localStorage.getItem(draftKey(m)), d = JSON.parse(raw ?? 'null'); if (m === mode) held = raw; return d && FIELDS.every(f => typeof d[f] === 'string') ? d : null; } catch { return null; } }
const dropDraft = (m = mode) => { try { localStorage.removeItem(draftKey(m)); if (m === mode) held = null; } catch { /* Nothing was kept. */ } };
const starting = m => { const t = tasks.find(x => x.id === m?.id), l = t?.lines.find(x => x.at === m.at) ?? t?.lines[0]; return !t ? {} : m.kind === 'edit' ? { ...l, name: t.name } : { name: t.name, where: l.where }; };
/** An empty form drops the draft only when someone emptied it here. Another tab may be writing. Returns whether the words are safe. */
function saveDraft(emptied = false) {
  const v = values(), from = starting(mode), any = FIELDS.some(f => v[f].trim() !== (from[f] ?? ''));
  $('clear').hidden = mode?.kind === 'edit' || !any; hint();
  if (!any) { if (emptied) dropDraft(); return true; }
  try {
    const there = localStorage.getItem(draftKey()), mine = JSON.stringify({ ...v, at: mode?.at, was: mode?.was, named: mode?.named });
    if (there !== null && there !== held && there !== mine) {
      const other = JSON.parse(there);
      if (mine === held && FIELDS.every(f => other[f].includes(v[f].trim()))) return true; // Another tab went on from these words and still has them all.
      ownPlace();
    }
    localStorage.setItem(draftKey(), held = mine); return true;
  } catch { return false; }
}
/** Whether another tab has put its own words where this form keeps its draft. */
const plainTaken = () => { try { const there = localStorage.getItem(draftKey()); return there !== null && there !== held; } catch { return false; } };
/** Before a form closes. Stays open when its words could not be kept anywhere else. */
function letGo() {
  if (saveDraft()) return true;
  trouble('There is no room to keep these words, so the form stays open. The browser’s storage is full or blocked.', 'Copy them', () => copy(asText(values())), 'Close without them', () => { $('trouble').hidden = true; dropDraft(); reset(); draw(); heading().focus(); });
  return false;
}
/** Whether the form holds anything that was not put there by the page. */
const touched = () => { const v = values(), from = starting(mode); return FIELDS.some(f => v[f].trim() !== (from[f] ?? '')); };
/** A line as it is now, field by field. */
const wording = (t, at) => { const l = t?.lines.find(x => x.at === at); return l && { next: l.next, name: t.name, blocker: l.blocker, where: l.where }; };
function label() {
  const kind = mode?.kind, name = tasks.find(t => t.id === mode?.id)?.name;
  $('formTitle').textContent = kind === 'edit' ? 'Correct this line' : kind === 'again' ? `Leave a new line${name ? ` on ${name}` : ''}` : '';
  $('formTitle').hidden = !mode?.id; $('save').textContent = kind === 'edit' ? 'Save' : 'Leave it here';
}
/** Back to the plain form, with whatever was started there. */
function reset() { mode = null; nextPlain(); label(); fill(readDraft()); saveDraft(); error(false); if (clearing) hideToast(); }
function openForm(kind, id, line) {
  if (!form.hidden && !letGo()) return;
  if (clearing || tied) hideToast();
  const t = tasks.find(x => x.id === id);
  mode = { kind, id, at: line ?? t?.lines[0].at };
  if (!id) nextPlain();
  const d = readDraft();
  if (kind === 'edit') mode.was = d?.was ?? wording(t, mode.at);
  // The task may have a new name since these words were begun.
  if (kind === 'again') { if (d?.named !== undefined && d.name.trim() === d.named) d.name = t.name; mode.named = t.name; }
  label(); fill(d ?? starting(mode)); saveDraft(); draw(); error(false); $('next').focus({ preventScroll: true });
  const box = form.getBoundingClientRect(); if (box.top < 0 || box.bottom > innerHeight) form.scrollIntoView({ block: 'start' });
}
function closeForm() {
  if (mode?.kind !== 'edit' && !letGo()) return;
  const id = mode?.id, old = values(), from = starting(mode), dropped = mode?.kind === 'edit' && FIELDS.some(f => old[f].trim() !== (from[f] ?? '')) && { ...old, at: mode.at, was: mode.was };
  if (mode?.kind === 'edit') dropDraft();
  reset(); draw();
  if (dropped) toast('Your correction was not saved.', () => {
    if (readDraft({ kind: 'edit', id, at: dropped.at })) { try { localStorage.setItem(`${DRAFT}:new:${R.newId()}`, JSON.stringify(dropped)); } catch { return; } draw(); toast('Another tab is correcting this line. Your words are under Finish your line.'); return; }
    try { localStorage.setItem(draftKey({ kind: 'edit', id, at: dropped.at }), JSON.stringify(dropped)); } catch { /* It is put in the form below. */ } openForm('edit', id, dropped.at); fill(dropped); }, 'Go on with it'), tied = true;
  id ? focusCard(id) : ($('start').hidden ? $('next') : $('start')).focus();
}
/** The task under an open form is gone. The words stay, as a new line. */
function orphan() { dropDraft(); mode = { kind: 'new' }; if (plains().length) ownPlace(); else plain = DRAFT; label(); saveDraft(); }
const error = on => { $('nextError').hidden = !on; on ? $('next').setAttribute('aria-invalid', 'true') : $('next').removeAttribute('aria-invalid'); if (!on) long([]); };
const CALLED = { next: 'Your line', name: 'The task', blocker: '“In the way”', where: '“Where things are”' }, size = n => n.toLocaleString();
/** Says which field holds too much, instead of cutting it off. */
function long(fields) {
  for (const f of FIELDS) if (fields.includes(f)) { $(f).setAttribute('aria-invalid', 'true'); $(f).setAttribute('aria-errormessage', 'longError'); } else if ($(f).hasAttribute('aria-errormessage')) { $(f).removeAttribute('aria-invalid'); $(f).removeAttribute('aria-errormessage'); }
  const words = fields.map(f => `${CALLED[f]} can hold ${size(R.MAX[f])} characters and has ${size($(f).value.trim().length)}.`).join(' ');
  $('longError').hidden = !words; if ($('longError').textContent !== words) $('longError').textContent = words;
}
/** A task that is already open gets the line on top of its earlier ones. */
const joins = () => mode?.id ? undefined : R.named(tasks, $('name').value);
const hint = () => { const words = joins() ? 'You already have this task. Your new line goes on top of the earlier one.' : ''; if ($('nameHelp').textContent !== words) $('nameHelp').textContent = words; };
form.addEventListener('input', () => { if ($('next').value.trim()) { $('nextError').hidden = true; if (!$('next').hasAttribute('aria-errormessage')) $('next').removeAttribute('aria-invalid'); } if (!$('longError').hidden) long(R.tooLong(values())); if (clearing) hideToast(); typed = true; saveDraft(true); });
form.addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  if (e.key === 'Escape' && !$('cancel').hidden) { e.preventDefault(); closeForm(); }
});
form.addEventListener('submit', e => {
  e.preventDefault();
  const v = values(), now = Date.now();
  if (!v.next.trim()) { error(true); $('next').focus(); return; }
  const over = R.tooLong(v);
  if (over.length) { if (over.some(f => f === 'blocker' || f === 'where')) $('more').open = true; long(over); $(FIELDS.find(f => over.includes(f))).focus(); return; }
  const before = load(), same = mode?.id ? undefined : R.named(before, v.name), kind = same ? 'again' : mode?.kind ?? 'new', id = mode?.id ?? same?.id ?? R.newId();
  const target = before.find(t => t.id === id), at = mode?.at;
  if (mode?.id && (!target || (kind === 'edit' && !target.lines.some(l => l.at === at)))) { tasks = before; orphan(); draw(); trouble('The line you were changing is no longer here. You can leave this as a new one.'); return; }
  // A known task keeps its name, unless this form gave it another one.
  if (kind === 'again' && (!mode?.id || v.name.trim() === mode.named)) v.name = target?.name ?? same.name;
  if (kind === 'edit') {
    // Someone may have changed the line since this correction began. Take over what they changed, and ask where both did.
    const now = wording(target, at), was = mode.was ?? now, mine = f => v[f].trim() !== was[f], theirs = f => now[f] !== was[f];
    for (const f of FIELDS) if (theirs(f) && !mine(f)) $(f).value = v[f] = now[f];
    const both = FIELDS.filter(f => theirs(f) && mine(f) && v[f].trim() !== now[f]);
    mode.was = now;
    if (both.length) { tasks = before; saveDraft(); draw(); trouble(`This was also changed since you began. ${both.map(f => `${CALLED[f]} ${now[f] ? `now says “${now[f]}”` : 'is now empty'}.`).join(' ')} Save again to replace it with your words.`); return; }
  }
  if (!store(list => kind === 'edit' ? R.edit(list, id, v, now, at) : kind === 'again' ? R.again(list, id, v, now) : R.leave(list, v, now, id))) { cannotSave(asText(v)); return; }
  $('trouble').hidden = true;
  if (!plainTaken()) dropDraft(); // Otherwise it holds words from another tab.
  reset(); $('find').value = ''; draw(id);
  if (kind === 'new') toast('Left here. You can let go of it now.', () => askWhen(id), 'Remind me'); else toast(kind === 'edit' ? (target.lines[0].at === at ? 'Saved.' : 'Saved. A newer line is above it.') : 'Left here. The earlier line is kept below it.', undoer(before, id, () => {
    // Undo takes the line off the task, but never throws away what was written.
    const m = { kind: 'again', id };
    if (kind === 'again') try { localStorage.setItem(readDraft(m) ? `${DRAFT}:new:${R.newId()}` : draftKey(m), JSON.stringify({ ...v, named: target?.name ?? same.name })); return 'Undone. Your words are under Finish your line.'; } catch { /* No room for it. */ }
  })), tied = kind === 'again';
  focusCard(id); askToKeep();
});
$('start').onclick = () => openForm('new');
$('cancel').onclick = () => closeForm();
$('clear').onclick = () => { const old = values(); fill(starting(mode)); saveDraft(true); $('next').focus(); toast('Cleared.', () => { fill(old); typed = true; saveDraft(); $('next').focus(); }); clearing = true; };
addEventListener('pagehide', () => { if (!form.hidden && typed) saveDraft(); });

// The list.
const heading = () => $({ lines: 'linesTitle', windows: 'winTitle', about: 'aboutTitle' }[view]);
const focusCard = id => (document.querySelector(`[data-id="${CSS.escape(id)}"] h3`) ?? heading()).focus();
const date = at => new Date(at).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }), hour: 'numeric', minute: '2-digit' });
const details = l => l.blocker || l.where ? el('dl', {}, l.blocker && [el('dt', {}, 'In the way'), el('dd', { dir: 'auto' }, l.blocker)],
  l.where && [el('dt', {}, 'Where things are'), ...R.places(l.where).map(p => el('dd', { dir: 'auto' }, p.href ? el('a', { href: p.href, target: '_blank', rel: 'noopener noreferrer' }, p.text, el('span', { class: 'sr' }, ' (opens in a new tab)')) : p.text))]) : null;
const ageLine = at => el('p', { class: 'age' }, el('i', { class: `mark d${Math.min(7, R.daysAgo(at, Date.now()))}`, 'aria-hidden': 'true' }), `Left ${R.age(at, Date.now())}`, el('time', { datetime: new Date(at).toISOString() }, date(at)));
function card(t, fresh) {
  const l = t.lines[0], label = t.name || l.next, titled = !!t.name;
  const button = (words, run, cls = 'plain') => el('button', { type: 'button', class: cls, onclick: run, 'aria-label': `${words}: ${label}` }, words);
  const menu = el('details', { class: 'menu' }, el('summary', { 'aria-label': `More for ${label}` }, 'More'), el('div', {},
    button('Correct it', () => openForm('edit', t.id), 'item'), button('Remind me', () => askWhen(t.id), 'item'),
    button('Copy as text', () => { menu.open = false; menu.firstChild.focus(); copy(R.plain(t)); }, 'item'),
    button('Delete', () => act(t.id, list => R.remove(list, t.id), 'Deleted.'), 'item danger')));
  menu.addEventListener('toggle', () => { if (menu.open) menu.lastChild.scrollIntoView({ block: 'nearest' }); });
  const fixing = l => readDraft({ kind: 'edit', id: t.id, at: l.at }) && button('Finish your correction', () => openForm('edit', t.id, l.at));
  return el('li', { class: `card${fresh ? ' fresh' : ''}`, 'data-id': t.id },
    ageLine(l.at),
    titled ? el('h3', { tabindex: '-1', dir: 'auto' }, t.name) : null, titled ? el('p', { class: 'step', dir: 'auto' }, l.next) : el('h3', { tabindex: '-1', class: 'step', dir: 'auto' }, l.next), details(l),
    t.lines.length > 1 && el('details', { class: 'earlier' }, el('summary', {}, `Earlier on this task (${t.lines.length - 1})`), el('ol', { reversed: true }, t.lines.slice(1).map(x => el('li', {}, el('p', { class: 'help' }, date(x.at)), el('p', { dir: 'auto' }, x.next), details(x), fixing(x))))),
    el('div', { class: 'row' }, button('Done', () => act(t.id, list => R.finish(list, t.id, Date.now()), 'Finished.')), button(readDraft({ kind: 'again', id: t.id }) ? 'Finish your line' : 'New line', () => openForm('again', t.id)), fixing(l), menu));
}
function doneRow(t) {
  const label = t.name || t.lines[0].next;
  return el('li', { 'data-id': t.id }, el('div', {}, el('h3', { tabindex: '-1', dir: 'auto' }, label), el('p', { class: 'help' }, `Finished ${R.age(t.doneAt, Date.now())}`)),
    el('div', { class: 'row' }, readDraft({ kind: 'again', id: t.id }) && el('button', { type: 'button', class: 'quiet', 'aria-label': `Finish your line: ${label}`, onclick: () => openForm('again', t.id) }, 'Finish your line'), el('button', { type: 'button', class: 'quiet', 'aria-label': `Put back: ${label}`, onclick: () => act(t.id, list => R.putBack(list, t.id, Date.now()), 'Back on your list.', () => focusCard(t.id)) }, 'Put back'),
      el('button', { type: 'button', class: 'quiet danger', 'aria-label': `Delete: ${label}`, onclick: () => act(t.id, list => R.remove(list, t.id), 'Deleted.') }, 'Delete')));
}
function draw(fresh) {
  const on = document.activeElement, from = on.closest?.('[data-id]')?.dataset.id, unfolded = [...document.querySelectorAll('.earlier[open]')].map(e => e.closest('[data-id]').dataset.id);
  const words = $('find').value, open = R.open(tasks), done = R.done(tasks), any = open.length > 0, some = tasks.length > 0;
  const shown = R.find(open, words), shownDone = R.find(done, words), editing = !!mode;
  $('linesTitle').textContent = any && mode?.kind !== 'new' ? 'Pick up where you left off.' : some && !any ? 'Nothing is waiting for you.' : 'Leave yourself a line before you go.';
  $('intro').hidden = any; $('intro').textContent = some ? 'Leave a line the next time you put something down.' : 'Stopping partway through something? Write down the first thing to do when you come back. It waits here, with the day you left it.';
  $('start').hidden = !any || editing; $('start').textContent = plains().length ? 'Finish your line' : 'Put a task down'; form.hidden = any && !editing; $('cancel').hidden = !any;
  $('lines').classList.toggle('first', !some); $('example').hidden = some; $('have').hidden = !some; $('keep').hidden = !some; $('restoreOnly').hidden = some;
  hint(); $('finder').hidden = tasks.length < 6 && !words && on !== $('find');
  $('count').textContent = words ? (shown.length + shownDone.length ? `${shown.length + shownDone.length} found` : 'Nothing found. Try fewer words.') : '';
  $('open').replaceChildren(...shown.map(t => card(t, t.id === fresh)));
  $('doneBox').hidden = !shownDone.length; $('doneTitle').textContent = `Finished (${shownDone.length})`; if (words && shownDone.length) $('doneBox').open = true;
  $('done').replaceChildren(...shownDone.map(doneRow));
  for (const e of document.querySelectorAll('.earlier')) if (unfolded.includes(e.closest('[data-id]').dataset.id)) e.open = true;
  // Someone on a button of a card stays on it when the list is drawn again.
  if (from && !on.isConnected) { const li = document.querySelector(`[data-id="${CSS.escape(from)}"]`), same = on.getAttribute('aria-label'); ([...li?.querySelectorAll('[aria-label]') ?? []].find(e => same && e.getAttribute('aria-label') === same) ?? li?.querySelector('h3'))?.focus({ preventScroll: true }); if (document.activeElement === document.body) heading().focus({ preventScroll: true }); }
}
$('find').addEventListener('input', () => draw());
document.addEventListener('click', e => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false; });
document.addEventListener('keydown', e => { const m = e.key === 'Escape' && document.querySelector('.menu[open]'); if (m) { m.open = false; m.querySelector('summary').focus(); } });
addEventListener('storage', e => {
  if (e.key === KEY || e.key === null) { const mine = touched(); tasks = load(); if (mode?.id && !tasks.some(t => t.id === mode.id)) mine ? orphan() : reset(); else if (!mode && !form.hidden && typed) mode = { kind: 'new' }; draw(); }
  // Another tab went on with the draft. Follow it, or keep what was typed here in a place of its own.
  if (e.key === draftKey() && typed && !mode?.id && !form.hidden && e.newValue !== held) saveDraft();
  if (e.key === draftKey() && !typed) { fill(readDraft() ?? starting(mode)); $('clear').hidden = mode?.kind === 'edit' || !e.newValue; }
});
const freshen = () => { for (const li of $('open').children) { const t = tasks.find(x => x.id === li.dataset.id); if (t) li.querySelector('.age').replaceWith(ageLine(t.lines[0].at)); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) freshen(); });
setInterval(freshen, 60000);

// Calendar.
function askWhen(id) {
  const t = load().find(x => x.id === id);
  if (!t) { toast('This line is no longer here.'); return; }
  calendarFor = t; $('when').value = R.nextMorning(Date.now()); $('when').min = R.stamp(Date.now()); $('whenError').hidden = true; $('when').removeAttribute('aria-invalid'); for (const m of document.querySelectorAll('.menu[open]')) m.open = false; $('calDialog').showModal(); }
$('calSave').addEventListener('click', e => {
  const when = $('when').value;
  if (!when || !(new Date(when) > new Date())) { e.preventDefault(); $('whenError').hidden = false; $('when').setAttribute('aria-invalid', 'true'); $('when').focus(); return; }
  $('when').removeAttribute('aria-invalid');
  download(`afterimage-${when.slice(0, 10)}.ics`, R.calendar(calendarFor, when, Date.now()), 'text/calendar'); toast('Saved. Open the file to add it to your calendar.');
});
$('calDialog').addEventListener('close', () => focusCard(calendarFor.id));

// Keeping lines safe.
async function askToKeep() { let kept = false; try { kept = await navigator.storage?.persisted?.() || await navigator.storage?.persist?.(); } catch { /* Not offered here. */ } keepText(kept); }
const keepText = kept => { $('keepText').textContent = kept ? 'They are only in this browser. It agreed not to clear them on its own, but clearing your browsing data still removes them.' : 'They are only in this browser, and it may clear them if you stay away for a while. Save a backup of anything that matters.'; };
$('backup').onclick = () => { tasks = load(); const now = Date.now(); download(R.backupName(now), R.write(tasks, { saved: new Date(now).toISOString() })); toast('Backup saved to your downloads. Anyone with the file can read it.'); };
$('restore').onclick = $('restore2').onclick = () => $('file').click();
$('file').addEventListener('change', async () => {
  const f = $('file').files[0]; $('file').value = '';
  if (!f) return;
  const r = f.size > 2e7 ? { error: 'This file is too large to be a backup.' } : R.read(await f.text());
  if (r.error) { trouble(r.error); $('trouble').scrollIntoView({ block: 'nearest' }); return; }
  $('trouble').hidden = true;
  const m = R.merge(load(), r.tasks), before = load();
  if (!m.added && !m.updated) { toast('Everything in this backup is already here.'); return; }
  if (!store(() => m.tasks)) { stuck || trouble('This backup could not be restored, and nothing was changed. The browser’s storage is full or blocked.'); return; }
  const mark = R.write(m.tasks);
  draw(); heading().focus(); askToKeep();
  toast([m.added && `${m.added} added`, m.updated && `${m.updated} updated`].filter(Boolean).join(', ') + '.', () => { if (R.write(load()) !== mark) { toast('Something changed in the meantime, so it was left alone.'); return; } store(() => before); draw(); toast('Undone.'); });
});
$('erase').onclick = askErase;
function askErase() { $('eraseText').textContent = `${tasks.length === 1 ? 'One task, and anything half-written or set aside,' : tasks.length ? `All ${tasks.length} tasks, and anything half-written or set aside,` : 'Everything this page saved'} will be gone from this browser, and this cannot be undone. Backups and calendar entries you made stay where they are.`; $('eraseDialog').returnValue = ''; $('eraseDialog').showModal(); }
$('eraseDialog').addEventListener('close', () => {
  if ($('eraseDialog').returnValue !== 'erase') { ($('keep').hidden ? heading() : $('erase')).focus(); return; }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('afterimage:')) localStorage.removeItem(k); } catch { trouble('The browser did not allow this. Clear this site’s data in its settings instead.'); return; }
  tasks = []; stuck = false; mode = null; fill(null); reset(); $('find').value = ''; $('trouble').hidden = true; draw(); toast('Everything is erased.'); heading().focus();
});

// Pages.
let view = 'lines', first = true;
function go() {
  const at = location.hash.replace(/^#\/?/, '');
  if (at === 'main' && !first) return;
  view = ['windows', 'about'].includes(at) ? at : 'lines';
  for (const v of ['lines', 'windows', 'about']) $(v).hidden = v !== view;
  for (const a of document.querySelectorAll('nav a')) a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.title = { lines: 'Afterimage', windows: 'Windows app · Afterimage', about: 'About · Afterimage' }[view];
  if (view === 'windows') rewind($('stage'), el);
  if (at === 'new') { history.replaceState(null, '', '#/'); openForm('new'); } else if (!first) { scrollTo(0, 0); heading().focus({ preventScroll: true }); }
  document.body.dataset.view = view; first = false;
}
addEventListener('hashchange', go);
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); $('main').focus(); });

// Version 1.0 kept one correction for each task. Now each line has its own.
try { for (const k of Object.keys(localStorage)) { const id = /^afterimage:draft:edit:([^:]+)$/.exec(k)?.[1], at = id && JSON.parse(localStorage.getItem(k))?.at; if (at) { localStorage.setItem(draftKey({ kind: 'edit', id, at }), localStorage.getItem(k)); localStorage.removeItem(k); } } } catch { /* It stays where it is. */ }
tasks = load(); reset(); draw(); go(); keepText(false); showAside();
// Words started on a task that has since been deleted are not kept.
try { for (const k of Object.keys(localStorage)) if (k.startsWith(DRAFT + ':') && !k.startsWith(DRAFT + ':new:') && !stuck && !setAside && !tasks.some(t => k.endsWith(':' + t.id))) localStorage.removeItem(k); } catch { /* Nothing was kept. */ }
navigator.storage?.persisted?.().then(keepText, () => {});
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});

// Sign-in is off while the address in settings.js is empty: its code is not even loaded.
if (LOGIN_SERVER) import('./login.js').then(({ mountLogin }) => {
  document.head.append(el('link', { rel: 'stylesheet', href: 'login.css' }));
  $('account').hidden = false; $('signedText').hidden = false;
  mountLogin({ app: R.ID, name: 'Afterimage', api: LOGIN_SERVER, slot: $('account') });
}).catch(() => { /* Lines never depend on it. */ });
