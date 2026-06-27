import { z } from 'zod';

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const LoginGoogleSchema = z.object({
  token: z.string().min(1),
});

export const LoginWithCodeSchema = z.object({
  code: z.string().min(6).max(6),
});

export type RegisterDtoType = z.infer<typeof RegisterSchema>;
export type LoginDtoType = z.infer<typeof LoginSchema>;
export type LoginGoogleDtoType = z.infer<typeof LoginGoogleSchema>;
export type LoginWithCodeDtoType = z.infer<typeof LoginWithCodeSchema>;
