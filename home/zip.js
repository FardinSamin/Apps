// An ordinary zip file, without packing. Nothing in a file is ever run, and names in it are never used as paths.
const LIMITS = { entries: 60000, total: 1.5 * 1024 ** 3 }
const DAMAGED = 'This file is damaged. Nothing was changed.'
const fail = (why = DAMAGED) => { throw new Error(why) }
const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

export function writeZip(files) {
  const text = new TextEncoder(), parts = [], index = []; let at = 0
  if (files.length > LIMITS.entries || files.reduce((n, [, d]) => n + d.length, 0) > LIMITS.total) fail('There is too much here for one file. Save a backup inside each app instead.')
  for (const [name, data] of files) {
    const n = text.encode(name), crc = crc32(data), head = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46))
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x800, true); head.setUint16(12, 33, true); head.setUint32(14, crc, true); head.setUint32(18, data.length, true); head.setUint32(22, data.length, true); head.setUint16(26, n.length, true)
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true)
    parts.push(new Uint8Array(head.buffer), n, data); index.push(new Uint8Array(c.buffer), n); at += 30 + n.length + data.length
  }
  const size = index.reduce((n, p) => n + p.length, 0), e = new DataView(new ArrayBuffer(22))
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true)
  return new Blob([...parts, ...index, new Uint8Array(e.buffer)], { type: 'application/octet-stream' })
}
/** Reads and checks everything at once, so that a damaged file is refused before anything is changed. Unpacked ones only, as written above. */
export function readZip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), text = new TextDecoder(), files = new Map(); let end = -1, total = 0
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break }
  if (end < 0) fail()
  const count = v.getUint16(end + 10, true); let at = v.getUint32(end + 16, true)
  for (let n = 0; n < count; n++) {
    if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50) fail()
    const method = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), size = v.getUint32(at + 24, true), long = v.getUint16(at + 28, true), start = v.getUint32(at + 42, true), name = text.decode(b.subarray(at + 46, at + 46 + long))
    at += 46 + long + v.getUint16(at + 30, true) + v.getUint16(at + 32, true)
    if (method !== 0) fail('This file was packed again by another program. Use the original file.')
    if ((total += size) > LIMITS.total || files.has(name) || start + 30 > b.length || v.getUint32(start, true) !== 0x04034b50) fail()
    const from = start + 30 + v.getUint16(start + 26, true) + v.getUint16(start + 28, true), data = b.subarray(from, from + size)
    if (data.length !== size || crc32(data) !== crc) fail()
    files.set(name, data)
  }
  return files
}
