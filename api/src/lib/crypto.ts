// PBKDF2-SHA256 & HMAC-SHA256 helpers compatible with Cloudflare Workers Web Crypto
// Matches seed.sql format: pbkdf2_sha256$10000$<32-hex-char-salt>$<64-hex-char-hash>

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase()
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

async function derivePbkdf2Hex(secret: string, saltBytes: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    key,
    256
  )
  return bytesToHex(bits)
}

export async function hashSecret(secret: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16))
  const saltHex = bytesToHex(saltBytes)
  const hashHex = await derivePbkdf2Hex(secret, saltBytes, 10000)
  return `pbkdf2_sha256$10000$${saltHex}$${hashHex}`
}

export async function verifySecret(secret: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) return false
  const parts = storedHash.split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false

  const iterations = Number(parts[1])
  const saltRaw = parts[2]
  const expectedHex = parts[3].toLowerCase()
  if (!Number.isInteger(iterations) || iterations < 1000 || !saltRaw || !expectedHex) return false

  // Primary: hex-decoded bytes (matches Python seed.sql + hashSecret)
  if (/^[0-9a-fA-F]+$/.test(saltRaw) && saltRaw.length % 2 === 0) {
    const derived = await derivePbkdf2Hex(secret, hexToBytes(saltRaw), iterations)
    if (timingSafeEqual(derived, expectedHex)) return true
  }

  // Fallback: UTF-8 salt bytes (supports any rows hashed via TextEncoder on hex string)
  const derivedUtf8 = await derivePbkdf2Hex(secret, new TextEncoder().encode(saltRaw), iterations)
  return timingSafeEqual(derivedUtf8, expectedHex)
}

export function generateSafeCode(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const random = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(random)
    .map((b) => chars[b % chars.length])
    .join('')
}

// HMAC signing for zero-PII repeat-customer cookie per ClientID
export async function signCookieValue(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  const encoded = btoa(payload).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${encoded}.${bytesToHex(sig)}`
}

export async function verifyCookieValue(signed: string | undefined, secret: string): Promise<string | null> {
  if (!signed) return null
  const dotIdx = signed.indexOf('.')
  if (dotIdx <= 0) return null
  const encoded = signed.slice(0, dotIdx)
  const sigHex = signed.slice(dotIdx + 1).toLowerCase()

  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4)
    const payload = atob(padded)
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    )
    const expectedSig = bytesToHex(
      await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
    )
    return timingSafeEqual(sigHex, expectedSig) ? payload : null
  } catch {
    return null
  }
}
