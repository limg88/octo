import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const IV_BYTES = 12
const FORMAT = 1
/** Initialization vector, authentication tag and text, twice: of the key and of the secret. */
const PARTS = 6

type Sealed = { iv: Buffer; tag: Buffer; text: Buffer }

/** Seals and opens a secret; what is sealed says nothing of it to who lacks the main key. */
export type EnvelopeCipher = { seal(secret: string): string; open(sealed: string): string }

function encrypt(key: Buffer, plain: Buffer): Sealed {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const text = Buffer.concat([cipher.update(plain), cipher.final()])
  return { iv, tag: cipher.getAuthTag(), text }
}

function decrypt(key: Buffer, sealed: Sealed): Buffer {
  const decipher = createDecipheriv(ALGORITHM, key, sealed.iv)
  decipher.setAuthTag(sealed.tag)
  return Buffer.concat([decipher.update(sealed.text), decipher.final()])
}

const packed = (part: Sealed): string[] =>
  [part.iv, part.tag, part.text].map((bytes) => bytes.toString('base64'))

function unpacked(parts: readonly string[]): Sealed {
  const [iv = '', tag = '', text = ''] = parts
  return {
    iv: Buffer.from(iv, 'base64'),
    tag: Buffer.from(tag, 'base64'),
    text: Buffer.from(text, 'base64'),
  }
}

/**
 * Envelope encryption with AES-256-GCM: each secret is sealed with a key of its own, and that
 * key with the main key, which comes from the environment or from the secret store of the host
 * and is never written beside what it protects. Throws for a main key that is not 32 bytes, and
 * when what is opened was changed or sealed with another key.
 */
export function createEnvelopeCipher(mainKey: Uint8Array): EnvelopeCipher {
  if (mainKey.length !== KEY_BYTES) throw new Error('The main key must be 32 bytes')
  const main = Buffer.from(mainKey)
  return {
    seal(secret) {
      const key = randomBytes(KEY_BYTES)
      const sealed = [...packed(encrypt(main, key)), ...packed(encrypt(key, Buffer.from(secret)))]
      return `${FORMAT}.${sealed.join('.')}`
    },
    open(sealed) {
      const [format, ...parts] = sealed.split('.')
      if (Number(format) !== FORMAT || parts.length !== PARTS)
        throw new Error('Not a sealed secret')
      const half = PARTS / 2
      const key = decrypt(main, unpacked(parts.slice(0, half)))
      return decrypt(key, unpacked(parts.slice(half))).toString('utf8')
    },
  }
}
