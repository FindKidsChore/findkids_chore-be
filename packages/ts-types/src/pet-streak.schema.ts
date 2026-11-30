import { z } from "zod";

export const RenamePetSchema = z.object({
  name: z
    .string()
    .trim()
    .max(24)
    .refine((name) => !/[\r\n]/.test(name) && !name.includes("\0")),
});
