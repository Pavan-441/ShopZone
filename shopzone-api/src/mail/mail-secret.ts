import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

/**
 * Encrypts a store mailbox's app password for storage (AES-256-GCM). The key comes from `MAIL_SECRET_KEY`, or from
 * `JWT_SECRET` when that is not set; changing the key makes saved mailbox passwords unreadable, so they must be
 * entered again. Stored as `v1:<iv>:<tag>:<ciphertext>`, all base64.
 */
const keyFrom = (secret: string): Buffer =>
  createHash('sha256').update(`${secret}:store-mailbox`).digest();

export function encryptMailSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64')))
    .join(':');
}

/** The app password, or `null` when the stored value was made with another key or has been tampered with. */
export function decryptMailSecret(
  stored: string,
  secret: string,
): string | null {
  const [version, iv, tag, data] = stored.split(':');
  if (version !== 'v1' || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      keyFrom(secret),
      Buffer.from(iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}
