import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sha256 } from '../lib/crypto'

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

export async function storePrivateFile(dir: string, buf: Buffer) {
  await mkdir(dir, { recursive: true })
  const key = `${randomUUID()}.bin`
  await writeFile(join(dir, key), buf, { mode: 0o600 })
  return { key, sha256: sha256(buf) }
}

export async function readPrivateFile(dir: string, key: string) {
  if (!/^[0-9a-f-]{36}\.bin$/.test(key)) throw new Error('Invalid storage key')
  const root = resolve(dir)
  const path = resolve(root, key)
  if (!path.startsWith(root)) throw new Error('Path traversal blocked')
  return readFile(path)
}
