import type { Envelope, Status, Submission } from '../../domain/message.ts';

export type Creation = 'created' | 'collision' | 'stale';

export type Result = { status: Status }|(Envelope & { status: 'delivered' });

export interface Messages {
  length(): number;
  create(input: Submission): Creation | 'invalid';
  inspect(id: string, consume: boolean): Result;
  sweep(): void;
}
