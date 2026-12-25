// Copies what the apps saved in this browser, and puts it back. Knows no app from the inside: whatever starts with an app's id is that app's.
import { readZip, writeZip } from './zip.js'

const asked = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const ended = t => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error ?? new Error('stopped')) })
const owns = (id, name) => name.startsWith(id + ':') || name.startsWith(id + '-')

/** Databases of one app. Opening one to look would create it, so only the browser's own list is used. */
export const databases = async id => ((await indexedDB.databases?.()) ?? []).filter(d => d.name && owns(id, d.name))
export const keys = id => { try { return Object.keys(localStorage).filter(k => owns(id, k)) } catch { return [] } }
/** Whether something is there. Never what it says. */
export const has = async id => keys(id).length > 0 || (await databases(id)).length > 0

/* Values. JSON knows no dates, files or binary data, so those get a tag of their own. */
const VIEWS = ['Uint8Array', 'Int8Array', 'Uint8ClampedArray', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array', 'DataView']
export async function pack(v, file) {
  if (v === undefined) return { $: 'none' }
  if (typeof v === 'number' && !Number.isFinite(v) || Object.is(v, -0)) return { $: 'number', v: Object.is(v, -0) ? '-0' : String(v) }
  if (typeof v === 'bigint') return { $: 'big', v: String(v) }
  if (v === null || typeof v !== 'object') { if (typeof v === 'symbol' || typeof v === 'function') throw new Error('kind'); return v }
  if (Array.isArray(v)) { const out = []; for (const x of v) out.push(await pack(x, file)); return out }
  const kind = Object.prototype.toString.call(v).slice(8, -1)
  if (kind === 'Date') return { $: 'date', v: v.getTime() }
  if (kind === 'ArrayBuffer') return { $: 'bytes', as: kind, f: file(new Uint8Array(v)) }
  if (VIEWS.includes(kind)) return { $: 'bytes', as: kind, f: file(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }
  if (kind === 'Blob' || kind === 'File') return { $: 'blob', type: v.type, ...(kind === 'File' && { name: v.name, at: v.lastModified }), f: file(new Uint8Array(await v.arrayBuffer())) }
  if (kind === 'Map') return { $: 'map', v: await pack([...v], file) }
  if (kind === 'Set') return { $: 'set', v: await pack([...v], file) }
  if (kind !== 'Object') throw new Error('kind')
  const out = []; for (const [k, x] of Object.entries(v)) out.push([k, await pack(x, file)])
  return Object.hasOwn(v, '$') || Object.hasOwn(v, '__proto__') ? { $: 'object', v: out } : Object.fromEntries(out)
}
export function unpack(v, file) {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(x => unpack(x, file))
  switch (v.$) {
    case undefined: return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, file)]))
    case 'none': return undefined
    case 'number': return Number(v.v)
    case 'big': return BigInt(v.v)
    case 'date': return new Date(v.v)
    case 'map': return new Map(unpack(v.v, file))
    case 'set': return new Set(unpack(v.v, file))
    case 'object': return Object.fromEntries(v.v.map(([k, x]) => [k, unpack(x, file)]))
    case 'bytes': { const b = file(v.f).slice().buffer; if (v.as === 'ArrayBuffer') return b; if (!VIEWS.includes(v.as)) throw new Error('kind'); return new globalThis[v.as](b) }
    case 'blob': { const b = file(v.f); return v.name === undefined ? new Blob([b], { type: v.type }) : new File([b], v.name, { type: v.type, lastModified: v.at }) }
    default: throw new Error('kind')
  }
}

/* One app */
/** Everything one app saved, as it is now: { storage, databases: [{ name, version, stores: [{ name, keyPath, auto, indexes, rows }] }] }. */
export async function take(id) {
  const out = { storage: Object.fromEntries(keys(id).map(k => [k, localStorage.getItem(k)])), databases: [] }
  for (const { name } of await databases(id)) {
    const db = await asked(indexedDB.open(name))
    try {
      const stores = [...db.objectStoreNames], t = stores.length ? db.transaction(stores) : null
      out.databases.push({ name, version: db.version, stores: await Promise.all(stores.map(async s => { const o = t.objectStore(s), [ks, vs] = await Promise.all([asked(o.getAllKeys()), asked(o.getAll())]); return { name: s, keyPath: o.keyPath, auto: o.autoIncrement, indexes: [...o.indexNames].map(i => { const x = o.index(i); return { name: x.name, keyPath: x.keyPath, unique: x.unique, multi: x.multiEntry } }), rows: ks.map((k, i) => [k, vs[i]]) } })) })
    } finally { db.close() }
  }
  return out
}
const put = (o, rows) => { for (const [k, v] of rows) o.keyPath === null ? o.put(v, k) : o.put(v) }
const shape = d => JSON.stringify(d.stores.map(s => [s.name, s.keyPath]).sort())
async function putDatabase(d, here) {
  const now = here.find(x => x.name === d.name)
  if (!now) {
    // Made and filled in one step, so it is either whole or not there at all.
    const r = indexedDB.open(d.name, d.version)
    r.onupgradeneeded = () => { for (const s of d.stores) { const o = r.result.createObjectStore(s.name, { keyPath: s.keyPath, autoIncrement: s.auto }); for (const i of s.indexes) o.createIndex(i.name, i.keyPath, { unique: i.unique, multiEntry: i.multi }); put(o, s.rows) } }
    ;(await asked(r)).close(); return
  }
  const db = await asked(indexedDB.open(d.name))
  try {
    if (db.version !== d.version || JSON.stringify([...db.objectStoreNames].map(s => [s, db.transaction(s).objectStore(s).keyPath]).sort()) !== shape(d)) throw new Error(db.version < d.version ? 'version-new' : 'version-old')
    if (!d.stores.length) return
    const t = db.transaction(d.stores.map(s => s.name), 'readwrite', { durability: 'strict' }), end = ended(t)
    try { for (const s of d.stores) { const o = t.objectStore(s.name); o.clear(); put(o, s.rows) } } catch (e) { t.abort(); await end.catch(() => {}); throw e }
    await end
  } finally { db.close() }
}
/** Makes one app exactly as it was in `state`. */
async function apply(id, state) {
  const here = await databases(id)
  for (const d of state.databases) await putDatabase(d, here)
  // What the backup does not have was made later. Replacing means that it goes.
  for (const x of here) if (!state.databases.some(d => d.name === x.name)) { const db = await asked(indexedDB.open(x.name)); try { const names = [...db.objectStoreNames]; if (names.length) { const t = db.transaction(names, 'readwrite'), end = ended(t); for (const n of names) t.objectStore(n).clear(); await end } } finally { db.close() } }
  const old = keys(id); for (const [k, v] of Object.entries(state.storage)) localStorage.setItem(k, v)
  for (const k of old) if (!Object.hasOwn(state.storage, k)) localStorage.removeItem(k)
}
const WHY = {
  'version-new': name => `This backup comes from a newer ${name}. Open ${name} once with a connection, so that it updates, then try again.`,
  'version-old': name => `This backup comes from an older ${name}, which kept its work in another way. Open ${name} and restore one of its own backups there.`,
}
/** Puts one app back. If anything fails, what was there before returns. Gives a function that undoes it. */
export async function putBack({ id, name }, state) {
  const before = await take(id)
  try { await apply(id, state) } catch (e) {
    let kept = true; await apply(id, before).catch(() => { kept = false })
    if (!kept) throw new Error(`${name} could not be put back, and what was there may be incomplete. Do not close this page. Save a backup of it now.`)
    throw new Error(WHY[e.message]?.(name) ?? (e.name === 'QuotaExceededError' ? `There is no room left for ${name}. What was there is still there.` : `${name} could not be put back. What was there is still there.`))
  }
  return () => apply(id, before)
}

/* All of them, as one file */
const json = x => new TextEncoder().encode(JSON.stringify(x))
/** Gives { file, apps: [{ id, size }], left: [names that could not be copied] }. */
export async function makeBackup(apps, onApp = () => {}, now = new Date()) {
  const files = [], list = [], left = []
  for (const a of apps) {
    if (!await has(a.id)) continue
    onApp(a)
    try {
      const state = await take(a.id), own = []; let n = 0
      const file = b => { const f = `${a.id}/files/${++n}`; own.push([f, b]); return f }
      own.push([`${a.id}/storage.json`, json(state.storage)])
      const names = []
      for (const [i, d] of state.databases.entries()) { const f = `${a.id}/database-${i + 1}.json`; names.push(f); own.push([f, json({ ...d, stores: await Promise.all(d.stores.map(async s => ({ ...s, rows: await pack(s.rows, file) }))) })]) }
      list.push({ id: a.id, name: a.name, databases: names, size: own.reduce((x, [, b]) => x + b.length, 0) }); files.push(...own)
    } catch { left.push(a.name) }
  }
  return { file: list.length ? writeZip([['backup.json', json({ app: 'home', format: 1, made: now.toISOString(), apps: list })], ...files]) : null, apps: list, left }
}
/** Reads a whole backup and checks it. Nothing is changed. Throws a sentence that a person can act on, with `.app` when the file belongs to one app. */
export async function readBackup(file, apps) {
  const b = new Uint8Array(await file.arrayBuffer()), named = apps.find(a => new RegExp(`^${a.id}-(?:backup|handover)-`).test(file.name))
  const alone = a => Object.assign(new Error(`This is a backup of ${a.name} alone. Open ${a.name} and restore it there.`), { app: a })
  let files
  try { files = readZip(b) } catch (e) {
    let who; try { who = apps.find(a => a.id === JSON.parse(new TextDecoder().decode(b.subarray(0, 50_000_000))).app) } catch { /* Not one of ours in plain text. */ }
    if (who ?? named) throw alone(who ?? named)
    throw b[0] === 0x50 && b[1] === 0x4b ? e : new Error('This is not a backup of these apps. Nothing was changed.')
  }
  const read = name => { const x = files.get(name); if (!x) throw new Error('This file is damaged. Nothing was changed.'); return JSON.parse(new TextDecoder().decode(x)) }
  if (!files.has('backup.json')) throw named ? alone(named) : new Error('This is not a backup of these apps. Nothing was changed.')
  try {
    const head = read('backup.json')
    if (head.app !== 'home' || !Array.isArray(head.apps)) throw new Error('This is not a backup of these apps. Nothing was changed.')
    if (head.format !== 1) throw new Error('This backup was made by a newer version of this page. Reload the page with a connection, then try again.')
    const found = [], unknown = []
    for (const x of head.apps) {
      const a = apps.find(y => y.id === x.id); if (!a) { unknown.push(String(x.name).slice(0, 40)); continue }
      const storage = read(`${a.id}/storage.json`), bytes = f => { const d = files.get(f); if (!d || !f.startsWith(a.id + '/files/')) throw new Error('part'); return d }
      const databases = x.databases.map(read).map(d => ({ ...d, stores: d.stores.map(s => ({ ...s, rows: unpack(s.rows, bytes) })) }))
      // A backup of one app may never write into another one.
      if (Object.entries(storage).some(([k, v]) => !owns(a.id, k) || typeof v !== 'string') || databases.some(d => !owns(a.id, d.name) || !Number.isInteger(d.version) || d.version < 1)) throw new Error('part')
      found.push({ app: a, size: x.size, state: { storage, databases }, here: await has(a.id) })
    }
    if (!found.length) throw new Error('There is nothing in this backup that belongs to these apps.')
    return { made: new Date(head.made), found, unknown }
  } catch (e) { throw /[.!]$/.test(e.message) && !(e instanceof SyntaxError) ? e : new Error('This file is damaged. Nothing was changed.') }
}
