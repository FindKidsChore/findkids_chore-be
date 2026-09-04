import { z } from 'zod';

export const SendEmailPayloadSchema = z.object({
  to: z.string().email(),
  subject: z.string(),
  text: z.string().optional(),
  html: z.string().optional(),
});

export type SendEmailPayload = z.infer<typeof SendEmailPayloadSchema>;

export const SendPushPayloadSchema = z.object({
  userId: z.string(),
  title: z.string(),
  body: z.string(),
  data: z.record(z.string(), z.string()).optional(),
});

export type SendPushPayload = z.infer<typeof SendPushPayloadSchema>;
