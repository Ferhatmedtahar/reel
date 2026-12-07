import { z } from 'zod';

export const createTagBodySchema = z.object({ name: z.string().trim().min(1).max(40) });

export interface Tag {
  id: string;
  projectId: string;
  name: string;
  createdAt: number;
}
