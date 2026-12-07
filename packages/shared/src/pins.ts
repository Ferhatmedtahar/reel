import { z } from 'zod';

export const PIN_KINDS = ['session', 'user', 'route', 'issue'] as const;
export type PinKind = (typeof PIN_KINDS)[number];

export const createPinBodySchema = z.object({
  kind: z.enum(PIN_KINDS),
  refId: z.string().min(1).max(500),
  note: z.string().max(2000).default(''),
});
export const updatePinBodySchema = z.object({ note: z.string().max(2000) });
export const listPinsQuerySchema = z.object({ kind: z.enum(PIN_KINDS).optional() });

export interface Pin {
  id: string;
  kind: PinKind;
  refId: string;
  note: string;
  createdAt: number;
}
