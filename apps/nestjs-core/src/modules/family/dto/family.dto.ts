import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const UpdateKidProfileSchema = z.object({
  fullName: z.string().optional(),
  avatarUrl: z.string().optional(),
});
export class UpdateKidProfileDto extends createZodDto(UpdateKidProfileSchema) {}
