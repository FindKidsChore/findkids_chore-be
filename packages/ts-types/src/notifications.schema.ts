import { z } from 'zod';
import { LanguageSchema } from './auth.schema';

export const PushPreferencesSchema = z.object({ enabled: z.boolean() });
export type PushPreferences = z.infer<typeof PushPreferencesSchema>;

export const SendEmailPayloadSchema = z.object({
  to: z.string().email(),
  subject: z.string(),
  text: z.string().optional(),
  html: z.string().optional(),
  userId: z.string().optional(),
  language: LanguageSchema.optional(),
  otp: z.string().regex(/^\d{6}$/).optional(),
});

export type SendEmailPayload = z.infer<typeof SendEmailPayloadSchema>;

export const SendPushPayloadSchema = z.object({
  userId: z.string(),
  title: z.string(),
  body: z.string(),
  data: z.record(z.string(), z.string()).optional(),
  template: z.object({
    key: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  }).optional(),
});

export type SendPushPayload = z.infer<typeof SendPushPayloadSchema>;
