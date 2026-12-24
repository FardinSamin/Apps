import * as R from './rules.js';
import { rewind } from './rewind.js';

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
let tasks = [], mode = null, calendarFor = null, stuck = false;
function load() {
  let raw;
  try { raw = localStorage.getItem(KEY); } catch { trouble('This browser does not let the page save anything, so lines cannot be kept here. A private window or a strict setting can cause this.'); return []; }
  if (raw === null) return [];
  const r = R.read(raw);
  if (r.tasks) return r.tasks;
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
  if (keys.length) trouble('Some saved lines could not be read. They were set aside and nothing was deleted.', 'Save them as a file', () => download('afterimage-unreadable.json', keys.map(k => localStorage.getItem(k)).join('\n')), 'Remove them', () => { keys.forEach(k => localStorage.removeItem(k)); $('trouble').hidden = true; heading().focus(); });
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
const cannotSave = fields => trouble('This could not be saved. The browser’s storage is full or blocked. What you wrote is still here.', 'Copy it', () => copy(fields));

// Messages. One with Undo stays until it is used, closed or replaced.
let toastTimer, clearing = false;
function toast(words, undo) {
  clearing = false;
  clearTimeout(toastTimer);
  $('toast').hidden = false; $('toastText').textContent = words; $('undo').hidden = !undo; $('undo').onclick = undo ? () => { hideToast(); undo(); } : null;
  if (!undo) toastTimer = setTimeout(hideToast, 7000);
}
function hideToast() { $('toast').hidden = true; $('toastText').textContent = ''; }
$('closeToast').onclick = () => { hideToast(); heading().focus(); };

/** Puts one task back as it was, unless something else has changed it since. */
function undoer(before, id) {
  const now = tasks.find(t => t.id === id)?.changed ?? null;
  return () => {
    const current = load().find(t => t.id === id);
    if ((current?.changed ?? null) !== now) { toast('This changed in the meantime, so it was left alone.'); draw(); return; }
    const old = before.find(t => t.id === id);
    if (!store(list => old ? (list.some(t => t.id === id) ? list.map(t => t.id === id ? { ...old, changed: Math.max(Date.now(), t.changed + 1) } : t) : [...list, old]) : R.remove(list, id))) { trouble('This could not be undone. The browser’s storage is full or blocked.'); return; }
    draw(); toast('Undone.'); focusCard(id);
  };
}
function act(id, f, words, then) {
  const before = load();
  if (!before.some(t => t.id === id)) { tasks = before; draw(); toast('This line is no longer here.'); return; }
  if (!store(f)) { trouble('This change could not be saved. The browser’s storage is full or blocked.'); return; }
  draw(); toast(words, undoer(before, id)); then?.();
}

// Files and text that leave the page.
function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type })), a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function copy(words) {
  try { await navigator.clipboard.writeText(words); toast('Copied.'); } catch {
    const t = el('textarea', { 'aria-hidden': 'true', class: 'off' }); t.value = words; document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); toast(ok ? 'Copied.' : 'The browser did not allow copying.');
  }
}

// The form.
const form = $('form'), values = () => Object.fromEntries(FIELDS.map(f => [f, $(f).value]));
let typed = false; // Whether the words in the form were typed in this tab.
const fill = v => { typed = false; for (const f of FIELDS) $(f).value = v?.[f] ?? ''; $('more').open = !!(v?.blocker || v?.where); };
const asText = v => [v.name, v.next, v.blocker && `In the way: ${v.blocker}`, v.where].filter(Boolean).join('\n');
// What is being typed is kept too, apart for each task, until it is left or dropped.
const draftKey = (m = mode) => m?.id ? `${DRAFT}:${m.kind}:${m.id}` : DRAFT;
function readDraft(m = mode) { try { const d = JSON.parse(localStorage.getItem(draftKey(m)) ?? 'null'); return d && FIELDS.every(f => typeof d[f] === 'string') ? d : null; } catch { return null; } }
const dropDraft = (m = mode) => { try { localStorage.removeItem(draftKey(m)); } catch { /* Nothing was kept. */ } };
const starting = m => { const t = tasks.find(x => x.id === m?.id), l = t?.lines.find(x => x.at === m.at) ?? t?.lines[0]; return !t ? {} : m.kind === 'edit' ? { ...l, name: t.name } : { name: t.name, where: l.where }; };
/** An empty form drops the draft only when someone emptied it here. Another tab may be writing. */
function saveDraft(emptied = false) {
  const v = values(), from = starting(mode), any = FIELDS.some(f => v[f].trim() !== (from[f] ?? ''));
  $('clear').hidden = !!mode?.id || !any;
  if (!any) { if (emptied) dropDraft(); return; }
  try { localStorage.setItem(draftKey(), JSON.stringify({ ...v, at: mode?.at })); } catch { /* The words are still in the form. */ }
}
function label() {
  const kind = mode?.kind, name = tasks.find(t => t.id === mode?.id)?.name;
  $('formTitle').textContent = kind === 'edit' ? 'Correct this line' : kind === 'again' ? `Leave a new line${name ? ` on ${name}` : ''}` : '';
  $('formTitle').hidden = !mode?.id; $('save').textContent = kind === 'edit' ? 'Save' : 'Leave it here';
}
/** Back to the plain form, with whatever was started there. */
function reset() { mode = null; label(); fill(readDraft()); saveDraft(); error(false); }
function openForm(kind, id) {
  if (!form.hidden) saveDraft();
  const t = tasks.find(x => x.id === id);
  mode = { kind, id, at: t?.lines[0].at };
  const d = readDraft();
  if (d?.at && kind === 'edit') mode.at = d.at;
  label(); fill(d ?? starting(mode)); saveDraft(); draw(); error(false); $('next').focus({ preventScroll: true }); form.scrollIntoView({ block: 'nearest' });
}
function closeForm() { const id = mode?.id; if (mode?.kind === 'edit') dropDraft(); else saveDraft(); reset(); draw(); id ? focusCard(id) : ($('start').hidden ? $('next') : $('start')).focus(); }
/** The task under an open form is gone. The words stay, as a new line. */
function orphan() { dropDraft(); mode = { kind: 'new' }; label(); if (!readDraft()) saveDraft(); }
const error = on => { $('nextError').hidden = !on; on ? $('next').setAttribute('aria-invalid', 'true') : $('next').removeAttribute('aria-invalid'); };
form.addEventListener('input', () => { if ($('next').value.trim()) error(false); if (clearing) hideToast(); typed = true; saveDraft(true); });
form.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  if (e.key === 'Escape' && !$('cancel').hidden) { e.preventDefault(); closeForm(); }
});
form.addEventListener('submit', e => {
  e.preventDefault();
  const v = values(), now = Date.now();
  if (!v.next.trim()) { error(true); $('next').focus(); return; }
  const before = load(), kind = mode?.kind ?? 'new', id = mode?.id ?? R.newId();
  const target = before.find(t => t.id === id), at = mode?.at;
  if (mode?.id && (!target || (kind === 'edit' && !target.lines.some(l => l.at === at)))) { tasks = before; orphan(); draw(); trouble('The line you were changing is no longer here. You can leave this as a new one.'); return; }
  if (!store(list => kind === 'edit' ? R.edit(list, id, v, now, at) : kind === 'again' ? R.again(list, id, v, now) : R.leave(list, v, now, id))) { cannotSave(asText(v)); return; }
  $('trouble').hidden = true;
  const d = readDraft();
  if (d && FIELDS.every(f => d[f] === v[f])) dropDraft(); // Otherwise it holds words from another tab.
  reset(); $('find').value = ''; draw(id);
  if (kind === 'new') toast('Left here. You can let go of it now.'); else toast(kind === 'edit' ? (target.lines[0].at === at ? 'Saved.' : 'Saved. A newer line is above it.') : 'Left here. The earlier line is kept below it.', undoer(before, id));
  focusCard(id); askToKeep();
});
$('start').onclick = () => openForm('new');
$('cancel').onclick = () => closeForm();
$('clear').onclick = () => { const old = values(); fill(null); saveDraft(true); $('next').focus(); toast('Cleared.', () => { fill(old); saveDraft(); $('next').focus(); }); clearing = true; };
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
    button('Correct it', () => openForm('edit', t.id), 'item'), button('Add to calendar', () => askWhen(t), 'item'),
    button('Copy as text', () => { menu.open = false; copy(R.plain(t)); }, 'item'),
    button('Delete', () => act(t.id, list => R.remove(list, t.id), 'Deleted.', () => heading().focus()), 'item danger')));
  return el('li', { class: `card${fresh ? ' fresh' : ''}`, 'data-id': t.id },
    ageLine(l.at),
    titled ? el('h3', { tabindex: '-1', dir: 'auto' }, t.name) : null, titled ? el('p', { class: 'step', dir: 'auto' }, l.next) : el('h3', { tabindex: '-1', class: 'step', dir: 'auto' }, l.next), details(l),
    t.lines.length > 1 && el('details', { class: 'earlier' }, el('summary', {}, `Earlier on this task (${t.lines.length - 1})`), el('ol', { reversed: true }, t.lines.slice(1).map(x => el('li', {}, el('p', { class: 'help' }, date(x.at)), el('p', { dir: 'auto' }, x.next), details(x))))),
    el('div', { class: 'row' }, button('Done', () => act(t.id, list => R.finish(list, t.id, Date.now()), 'Finished.', () => heading().focus())), button(readDraft({ kind: 'again', id: t.id }) ? 'Finish your line' : 'New line', () => openForm('again', t.id)), menu));
}
function doneRow(t) {
  const label = t.name || t.lines[0].next;
  return el('li', { 'data-id': t.id }, el('div', {}, el('h3', { tabindex: '-1', dir: 'auto' }, label), el('p', { class: 'help' }, `Finished ${R.age(t.doneAt, Date.now())}`)),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'quiet', 'aria-label': `Put back: ${label}`, onclick: () => act(t.id, list => R.putBack(list, t.id, Date.now()), 'Back on your list.', () => focusCard(t.id)) }, 'Put back'),
      el('button', { type: 'button', class: 'quiet danger', 'aria-label': `Delete: ${label}`, onclick: () => act(t.id, list => R.remove(list, t.id), 'Deleted.', () => heading().focus()) }, 'Delete')));
}
function draw(fresh) {
  const words = $('find').value, open = R.open(tasks), done = R.done(tasks), any = open.length > 0, some = tasks.length > 0;
  const shown = R.find(open, words), shownDone = R.find(done, words), editing = !!mode;
  $('linesTitle').textContent = any && mode?.kind !== 'new' ? 'Pick up where you left off.' : some && !any ? 'Nothing is waiting for you.' : 'Leave yourself a line before you go.';
  $('intro').hidden = any; $('intro').textContent = some ? 'Leave a line the next time you put something down.' : 'You will be back in a day or a week, and the thread will be gone. Write down what you will do first. It will be here.';
  $('start').hidden = !any || editing; $('start').textContent = readDraft(null) ? 'Finish your line' : 'Put a task down'; form.hidden = any && !editing; $('cancel').hidden = !any;
  $('lines').classList.toggle('first', !some); $('example').hidden = some; $('have').hidden = !some; $('keep').hidden = !some; $('restoreOnly').hidden = some;
  $('finder').hidden = tasks.length < 6 && !words;
  $('count').textContent = words ? (shown.length + shownDone.length ? `${shown.length + shownDone.length} found` : 'Nothing found. Try fewer words.') : '';
  $('open').replaceChildren(...shown.map(t => card(t, t.id === fresh)));
  $('doneBox').hidden = !shownDone.length; $('doneTitle').textContent = `Finished (${shownDone.length})`; if (words && shownDone.length) $('doneBox').open = true;
  $('done').replaceChildren(...shownDone.map(doneRow));
}
$('find').addEventListener('input', () => draw());
document.addEventListener('click', e => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false; });
document.addEventListener('keydown', e => { const m = e.key === 'Escape' && document.querySelector('.menu[open]'); if (m) { m.open = false; m.querySelector('summary').focus(); } });
addEventListener('storage', e => {
  if (e.key === KEY || e.key === null) { tasks = load(); if (mode?.id && !tasks.some(t => t.id === mode.id)) orphan(); else if (!mode && !form.hidden && typed) mode = { kind: 'new' }; draw(); }
  // Another tab went on with the draft. Follow it, unless something was typed here.
  if (e.key === draftKey() && !typed) { fill(JSON.parse(e.newValue ?? 'null') ?? starting(mode)); $('clear').hidden = !!mode?.id || !e.newValue; }
});
const freshen = () => { for (const li of $('open').children) { const t = tasks.find(x => x.id === li.dataset.id); if (t) li.querySelector('.age').replaceWith(ageLine(t.lines[0].at)); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) freshen(); });
setInterval(freshen, 60000);

// Calendar.
function askWhen(t) { calendarFor = t; $('when').value = R.nextMorning(Date.now()); $('when').min = R.stamp(Date.now()); $('whenError').hidden = true; for (const m of document.querySelectorAll('.menu[open]')) m.open = false; $('calDialog').showModal(); }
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
  if (!store(() => m.tasks)) { trouble('There is not enough room to restore this backup. Nothing was changed.'); return; }
  const mark = R.write(m.tasks);
  draw(); heading().focus(); askToKeep();
  toast([m.added && `${m.added} added`, m.updated && `${m.updated} updated`].filter(Boolean).join(', ') + '.', () => { if (R.write(load()) !== mark) { toast('Something changed in the meantime, so it was left alone.'); return; } store(() => before); draw(); toast('Undone.'); });
});
$('erase').onclick = askErase;
function askErase() { $('eraseText').textContent = `${tasks.length === 1 ? 'One task' : tasks.length ? `All ${tasks.length} tasks` : 'Everything this page saved'} will be gone from this browser, and this cannot be undone. Backups and calendar entries you made stay where they are.`; $('eraseDialog').returnValue = ''; $('eraseDialog').showModal(); }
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
  first = false;
}
addEventListener('hashchange', go);
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); $('main').focus(); });

tasks = load(); reset(); draw(); go(); keepText(false); showAside();
// Words started on a task that has since been deleted are not kept.
try { for (const k of Object.keys(localStorage)) if (k.startsWith(DRAFT + ':') && !stuck && !tasks.some(t => k.endsWith(':' + t.id))) localStorage.removeItem(k); } catch { /* Nothing was kept. */ }
navigator.storage?.persisted?.().then(keepText, () => {});
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});
