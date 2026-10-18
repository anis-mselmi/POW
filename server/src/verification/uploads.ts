import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sha256 } from '../lib/crypto.js'
import type { Db } from '../database/db.js'

export type AllowedMime = 'application/pdf' | 'image/png' | 'image/jpeg'

/** Detects type from file content, never from the client-supplied name or Content-Type. */
export function sniffMime(buf: Buffer): AllowedMime | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf'
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  return null
}

export function safeFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? 'document'
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '_').slice(0, 120) || 'document'
}

export interface StorageTarget {
  driver: 'fs' | 'db'
  dir: string
  db: Db
}

/** Stores a private document. Keys are random; nothing is reachable without the access-checked download route. */
export async function storePrivateFile(t: StorageTarget, buf: Buffer) {
  const key = `${randomUUID()}.bin`
  if (t.driver === 'db') {
    await t.db.query('insert into evidence_blobs (storage_key, data) values ($1, $2)', [key, buf])
  } else {
    await mkdir(t.dir, { recursive: true })
    await writeFile(join(t.dir, key), buf, { mode: 0o600 })
  }
  return { key, sha256: sha256(buf) }
}

export async function readPrivateFile(t: StorageTarget, key: string): Promise<Buffer> {
  if (!/^[0-9a-f-]{36}\.bin$/.test(key)) throw new Error('Invalid storage key')
  if (t.driver === 'db') {
    const { rows } = await t.db.query<{ data: Uint8Array }>('select data from evidence_blobs where storage_key = $1', [key])
    if (!rows[0]) throw new Error('Document not found in storage')
    return Buffer.from(rows[0].data)
  }
  const root = resolve(t.dir)
  const path = resolve(root, key)
  if (!path.startsWith(root)) throw new Error('Path traversal blocked')
  return readFile(path)
}
