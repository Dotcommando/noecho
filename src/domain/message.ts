export const lifetimes = [300, 1800, 3600, 86400, 259200, 604800, 1209600, 2592000];

export const limit = 131072;

export const initialLength = 24;

export type State = 'available' | 'consumed' | 'expired';

export type Status = State | 'not_found';

export interface Envelope {
  version: 1;
  iv: string;
  payload: string;
}

export interface Submission extends Envelope {
  id: string;
  length: number;
  ttl: number;
}

export function valid(message: Submission): boolean {
  return message.version === 1 && lifetimes.includes(message.ttl)
 && Number.isSafeInteger(message.length) && message.length >= initialLength
 && /^[a-f0-9]{24}$/.test(message.iv) && message.payload.length >= 34
 && message.payload.length <= (limit + 16) * 2 && message.payload.length % 2 === 0
 && /^[a-f0-9]+$/.test(message.payload);
}

export function transition(state: State, expires: number, now: number, consume: boolean): State {
  if (state !== 'available') {
    return state;
  }
  if (now >= expires) {
    return 'expired';
  }

  return consume ? 'consumed' : 'available';
}

export function nextLength(length: number, count: bigint): number {
  return count * 100n >= 64n ** BigInt(length) ? length + 1 : length;
}
