// Locks a secret before it goes into the database, so a copy of the database alone does not give it away.
// AES-256-GCM with DATA_KEY (32 random bytes, base64), which is kept only in the hosting settings, never with the data.
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const MARK = 'enc1:';
const lock = (): Buffer | null => { const k = Buffer.from(process.env.DATA_KEY || '', 'base64'); return k.length === 32 ? k : null; };

export const canSeal = () => !!lock();
export const isSealed = (v: string) => v.startsWith(MARK);

// name: what the secret is. It is part of the lock, so one locked value cannot be put in the place of another.
export function seal(name: string, text: string): string {
  const k = lock();
  if (!k) throw new Error('DATA_KEY is not set');
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv).setAAD(Buffer.from(name));
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return MARK + [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}

// Gives null when the value was altered or was locked with another key.
export function unseal(name: string, value: string): string | null {
  const k = lock();
  if (!k || !isSealed(value)) return null;
  try {
    const [iv, tag, body] = value.slice(MARK.length).split('.').map((s) => Buffer.from(s, 'base64url'));
    if (tag.length !== 16) return null;
    const d = createDecipheriv('aes-256-gcm', k, iv).setAAD(Buffer.from(name)).setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString('utf8');
  } catch { return null; }
}
