import { z } from "zod";

export const CallActionParamsSchema = z.object({
  callId: z.string().min(8).max(128).describe("Stable call session identifier"),
});

export const CallRejectResponseSchema = z.object({
  rejected: z
    .boolean()
    .describe(
      "True when the invitation was rejected; false when it is already inactive",
    ),
});
