// Types for payloads.mjs, so the server test that checks these payloads typechecks.
type Rand = () => number;
type Body = Record<string, unknown> & { batch_id: string; session_id: string };
export const UA: string;
export function rng(seed: number): Rand;
export function eventBatch(o: {
  visitor: number;
  session: string;
  n: number;
  rand: Rand;
  now?: number;
}): Body & {
  events: { type: string }[];
};
export function replayFirstChunk(o: {
  visitor: number;
  session: string;
  rand: Rand;
  now?: number;
}): Body;
export function replayChunk(o: {
  visitor: number;
  session: string;
  seq: number;
  rand: Rand;
  now?: number;
}): Body;
export function visitorIp(v: number): string;
export function anonId(v: number): string;
export function sessionId(v: number, s: number): string;
