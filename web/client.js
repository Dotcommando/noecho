import { encrypt } from './crypto.js';

export async function request(path, data) {
  const response = await fetch('/api/' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {});

  if (!response.ok && response.status !== 409) {
    throw Error('Request failed');
  }

  return response.json();
}

export async function create(text, ttl, send = request) {
  for (let attempt = 0;attempt < 3;attempt++) {
    const { length } = await send('length');

    if (!Number.isSafeInteger(length) || length < 24) {
      throw Error('Invalid length');
    }

    const { secret, data } = await encrypt(text, length, ttl);
    const { status } = await send('messages', data);

    if (status === 'created') {
      return secret;
    }
    if (status !== 'stale' && status !== 'collision') {
      break;
    }
  }
  throw Error('Creation failed');
}
