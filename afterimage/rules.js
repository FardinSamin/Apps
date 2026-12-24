// What a line is, and everything that can happen to one. No page and no storage in here, so Node can test it.
export const ID = 'afterimage', FORMAT = 1;
export const MAX = { name: 100, next: 500, blocker: 300, where: 1000 };
const DAY = 86400000;
const text = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '';
const time = v => Number.isSafeInteger(v) && v > 0 && v < 8.64e15;
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

export function line(fields, at) {
  const l = { at, next: text(fields.next, MAX.next), blocker: text(fields.blocker, MAX.blocker), where: text(fields.where, MAX.where) };
  return l.next ? l : null;
}
export function leave(tasks, fields, now, id = newId()) {
  const l = line(fields, now);
  return l ? [{ id, name: text(fields.name, MAX.name), state: 'open', changed: now, doneAt: null, lines: [l] }, ...tasks] : tasks;
}
const change = (tasks, id, now, f) => tasks.map(t => t.id === id ? { ...t, ...f(t), changed: Math.max(now, t.changed + 1) } : t);
/** A new line on a task goes on top of the earlier ones. The newest 50 are kept. */
export function again(tasks, id, fields, now) {
  const l = line(fields, now);
  return l ? change(tasks, id, now, t => ({ name: text(fields.name, MAX.name), state: 'open', doneAt: null, lines: [l, ...t.lines].slice(0, 50) })) : tasks;
}
/** Corrects the line that was left at one moment, and no other, without changing that moment. */
export function edit(tasks, id, fields, now, at) {
  return line(fields, now) && tasks.some(t => t.id === id && t.lines.some(l => l.at === at)) ? change(tasks, id, now, t => ({ name: text(fields.name, MAX.name), lines: t.lines.map(l => l.at === at ? line(fields, at) : l) })) : tasks;
}
export const finish = (tasks, id, now) => change(tasks, id, now, () => ({ state: 'done', doneAt: now }));
export const putBack = (tasks, id, now) => change(tasks, id, now, () => ({ state: 'open', doneAt: null }));
export const remove = (tasks, id) => tasks.filter(t => t.id !== id);
export const open = tasks => tasks.filter(t => t.state === 'open').sort((a, b) => b.lines[0].at - a.lines[0].at);
export const done = tasks => tasks.filter(t => t.state === 'done').sort((a, b) => b.doneAt - a.doneAt);
export const find = (tasks, words) => {
  const all = words.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return tasks.filter(t => { const s = [t.name, ...t.lines.flatMap(l => [l.next, l.blocker, l.where])].join('\n').toLocaleLowerCase(); return all.every(w => s.includes(w)); });
};

function readTask(t) {
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !/^[\w-]{1,64}$/.test(t.id) || !time(t.changed) || !Array.isArray(t.lines) || !t.lines.length || t.lines.length > 50) return null;
  if (t.state !== 'open' && !(t.state === 'done' && time(t.doneAt))) return null;
  const lines = t.lines.map(l => l && typeof l === 'object' && time(l.at) ? line(l, l.at) : null);
  return lines.includes(null) ? null : { id: t.id, name: text(t.name, MAX.name), state: t.state, changed: t.changed, doneAt: t.state === 'done' ? t.doneAt : null, lines };
}
/** Reads saved or backed-up data. All of it has to be sound, otherwise nothing is used. */
export function read(json) {
  let d;
  try { d = JSON.parse(json); } catch { return { error: 'This file is not a backup, or it is damaged.' }; }
  if (!d || typeof d !== 'object' || typeof d.app !== 'string') return { error: 'This file is not an Afterimage backup.' };
  if (d.app !== ID) return { error: `This is a backup of another app (${d.app.slice(0, 40)}). Restore it there.` };
  if (typeof d.format !== 'number' || d.format > FORMAT) return { error: 'This backup was made by a newer version of this page. Reload the page and try again.' };
  const tasks = Array.isArray(d.tasks) ? d.tasks.map(readTask) : [null];
  if (tasks.includes(null) || new Set(tasks.map(t => t.id)).size !== tasks.length) return { error: 'Part of this backup is damaged, so nothing was restored.' };
  return { tasks };
}
export const write = (tasks, more = {}) => JSON.stringify({ app: ID, format: FORMAT, ...more, tasks });
/** Adds what is missing and keeps the newer version of what both have. */
export function merge(mine, theirs) {
  const all = new Map(mine.map(t => [t.id, t]));
  let added = 0, updated = 0;
  for (const t of theirs) {
    const own = all.get(t.id);
    if (!own) added++; else if (t.changed > own.changed) updated++; else continue;
    all.set(t.id, t);
  }
  return { tasks: [...all.values()], added, updated };
}
export const backupName = now => `${ID}-backup-${stamp(now).slice(0, 10)}.json`;
const two = n => String(n).padStart(2, '0');
/** Local date and time, as a date field wants it. */
export function stamp(at) {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Whole calendar days between two moments, here. Not 24-hour steps, which go wrong when the clocks change. */
export function daysAgo(at, now) {
  const day = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; };
  return Math.max(0, day(now) - day(at));
}
export function age(at, now) {
  const d = daysAgo(at, now);
  if (d === 0) { const m = Math.floor(Math.max(0, now - at) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} minute${m === 1 ? '' : 's'} ago` : 'earlier today'; }
  return d === 1 ? 'yesterday' : d < 14 ? `${d} days ago` : d < 60 ? `${Math.floor(d / 7)} weeks ago` : 'a long while ago';
}

/** Where things are, line by line. Only web addresses become links. */
export const places = where => where.split('\n').map(s => s.trim()).filter(Boolean).map(s => {
  if (!/^https?:\/\/\S+$/i.test(s)) return { text: s };
  try { const u = new URL(s); return u.username || u.password ? { text: s } : { text: s, href: u.href }; } catch { return { text: s }; }
});
export function plain(t) {
  const l = t.lines[0];
  return [t.name, `First: ${l.next}`, l.blocker && `In the way: ${l.blocker}`, l.where && `Where things are:\n${l.where}`].filter(Boolean).join('\n');
}
const escape = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
/** A calendar line holds at most 75 bytes. Longer ones continue after a space, never inside a character. */
function fold(s) {
  const size = c => new TextEncoder().encode(c).length;
  let out = '', used = 0;
  for (const c of s) { if (used + size(c) > 74) { out += '\r\n '; used = 1; } out += c; used += size(c); }
  return out;
}
/** A calendar file for one task at a local time, without a time zone, so it stays at that hour. */
export function calendar(t, when, now) {
  const local = s => s.replace(/[-:]/g, '') + '00';
  const end = stamp(new Date(when).getTime() + 15 * 60000);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Afterimage//Lines//EN', 'BEGIN:VEVENT', `UID:${t.id}-${local(when)}@afterimage`,
    `DTSTAMP:${new Date(now).toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${local(when)}`, `DTEND:${local(end)}`,
    `SUMMARY:${escape('Pick up: ' + (t.name || t.lines[0].next).replace(/\n/g, ' '))}`, `DESCRIPTION:${escape(plain(t))}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${escape((t.name || 'Pick this up').replace(/\n/g, ' '))}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '']
    .map(fold).join('\r\n');
}
/** Nine in the morning on the next working day. */
export function nextMorning(now) {
  const d = new Date(now);
  do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6);
  d.setHours(9, 0, 0, 0);
  return stamp(d.getTime());
}
