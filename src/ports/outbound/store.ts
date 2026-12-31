import type { Envelope, Status } from '../../domain/message.ts';

export interface RecordInput extends Envelope {
  hash: string;
  length: number;
  expires: number;
}

export interface Registry {
  length(): number;
  reserve(input: RecordInput): 'created' | 'collision' | 'stale';
  access(hash: string, consume: boolean, clock: Clock): { status: Status }|(Envelope & { status: 'delivered' });
  expire(now: number): void;
}

export type Clock = () => number;

export type Digest = (id: string) => string;

export interface Recovery {
  verify(): void;
}
