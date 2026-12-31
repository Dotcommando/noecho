const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-';

const encoder = new TextEncoder();

const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');

function unpack(text) {
  if (!/^(?:[a-f0-9]{2})+$/.test(text)) {
    throw Error('Invalid bytes');
  }

  return Uint8Array.from(text.match(/../g), b => parseInt(b, 16));
}

export function generate(length) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), byte => alphabet[byte & 63]).join('');
}

export async function derive(secret) {
  if (!/^[a-zA-Z0-9+-]{24,}$/.test(secret)) {
    throw Error('Invalid link');
  }

  const source = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF',
    false, ['deriveBits', 'deriveKey']);
  const params = name => ({
    name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode('noecho:v1:' + name),
  });
  const id = hex(await crypto.subtle.deriveBits(params('identifier'), source, 256));
  const key = await crypto.subtle.deriveKey(params('encryption'), source,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  return { id, key };
}

export async function encrypt(text, length, ttl) {
  const secret = generate(length);
  const { id, key } = await derive(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, encoder.encode(text));

  return { secret, data: { version: 1, length, ttl, id, iv: hex(iv), payload: hex(payload) } };
}

export async function decrypt({ iv, payload, version }, key) {
  if (version !== 1 || iv.length !== 24) {
    throw Error('Invalid envelope');
  }

  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unpack(iv), tagLength: 128 }, key, unpack(payload));

  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
