import { z } from 'zod';

const origin = z
  .string()
  .max(200)
  .regex(/^https?:\/\/[^\s/]+$/, 'must be an origin like https://example.com (no path)');

const fields = {
  name: z.string().trim().min(1).max(80),
  allowedOrigins: z.array(origin).max(20),
  retentionDaysEvents: z.number().int().min(1).max(3650),
  retentionDaysReplay: z.number().int().min(1).max(3650),
  sampleRate: z.number().min(0).max(1),
};

export const createProjectBodySchema = z.object({
  name: fields.name,
  allowedOrigins: fields.allowedOrigins.default([]),
  retentionDaysEvents: fields.retentionDaysEvents.default(90),
  retentionDaysReplay: fields.retentionDaysReplay.default(30),
  sampleRate: fields.sampleRate.default(1),
});
export type CreateProjectBody = z.input<typeof createProjectBodySchema>;

/** Built from the fields without defaults: an update only changes what it sends. */
export const updateProjectBodySchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field');
export type UpdateProjectBody = z.input<typeof updateProjectBodySchema>;

export interface Project {
  id: string;
  name: string;
  publicKey: string;
  allowedOrigins: string[];
  retentionDaysEvents: number;
  retentionDaysReplay: number;
  sampleRate: number;
  createdAt: number;
}

/** Returned once, at creation. The secret key is stored hashed and cannot be shown again. */
export interface CreatedProject extends Project {
  secretKey: string;
}
