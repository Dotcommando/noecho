import { valid } from '../../domain/message.ts';
import type { Messages } from '../../ports/inbound/messages.ts';
import type { Clock, Digest, Registry } from '../../ports/outbound/store.ts';

export function messages(store: Registry, now: Clock, digest: Digest): Messages {
  return {
    length: () => store.length(),
    create: (input) => {
      if (!valid(input) || !/^[a-f0-9]{64}$/.test(input.id)) {
        return 'invalid';
      }

      const { id, ttl, ...data } = input;

      return store.reserve({ ...data, hash: digest(id), expires: now() + ttl * 1000 });
    },
    inspect: (id, consume) => store.access(digest(id), consume, now),
    sweep: () => store.expire(now()),
  };
}
