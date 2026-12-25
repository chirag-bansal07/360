// How keys and passwords are kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { checkPassword, hashPassword, oldHash } from '../lib/auth';
import { isSealed, seal, unseal } from '../lib/seal';
import { googleTile } from '../lib/google';

test('a password is stored in the strong form and only the right one fits', async () => {
  const h = await hashPassword('Correct-horse-1');
  assert.ok(h.startsWith('s2$') && !h.includes('Correct') && !oldHash(h));
  assert.notEqual(h, await hashPassword('Correct-horse-1')); // never the same twice
  assert.equal(await checkPassword('Correct-horse-1', h), true);
  assert.equal(await checkPassword('Correct-horse-2', h), false);
});

test('a password stored in the older form still works and is marked for renewal', async () => {
  const salt = randomBytes(16), h = `s1$${salt.toString('base64url')}$${scryptSync('Correct-horse-1', salt, 64).toString('base64url')}`;
  assert.equal(await checkPassword('Correct-horse-1', h), true);
  assert.equal(await checkPassword('wrong', h), false);
  assert.equal(oldHash(h), true);
  for (const bad of ['', 's3$a$b', 'constructor$a$b', h.replace('s1$', 's2$')]) assert.equal(await checkPassword('Correct-horse-1', bad), false);
});

test('a locked key opens only with the same DATA_KEY, unaltered and under its own name', () => {
  process.env.DATA_KEY = randomBytes(32).toString('base64');
  const v = seal('googleMapsKey', 'AIza-example');
  assert.ok(isSealed(v) && !v.includes('AIza'));
  assert.equal(unseal('googleMapsKey', v), 'AIza-example');
  assert.equal(unseal('other', v), null);
  assert.equal(unseal('googleMapsKey', v.slice(0, -3) + (v.endsWith('AAA') ? 'BBB' : 'AAA')), null);
  process.env.DATA_KEY = randomBytes(32).toString('base64');
  assert.equal(unseal('googleMapsKey', v), null);
  process.env.DATA_KEY = '';
  assert.throws(() => seal('googleMapsKey', 'x'));
});

test('the Google key is never part of an address', async () => {
  const real = globalThis.fetch, seen: string[] = [], keys: (string | null)[] = [];
  globalThis.fetch = (async (u: any, o: any) => { seen.push(String(u)); keys.push(new Headers(o?.headers).get('x-goog-api-key')); return Response.json({ session: 's', expiry: '9999999999' }); }) as any;
  try { await googleTile('SECRET-KEY', 20, 1, 2, 1000); } finally { globalThis.fetch = real; }
  assert.equal(seen.length, 2);
  assert.ok(seen.every((u) => !u.includes('SECRET-KEY')) && keys.every((k) => k === 'SECRET-KEY'));
});
