import { z } from 'zod';

export const CreateShopItemSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  type: z.enum([
    'REAL_REWARD',
    'AVATAR_HEAD',
    'AVATAR_FACE',
    'AVATAR_BODY',
    'AVATAR_BACK',
    'AVATAR_AURA',
  ]),
  priceStars: z.number().int().min(1, 'Price must be greater than 0'),
  unlockLevel: z.number().int().min(1).default(1),
  buffEffect: z.record(z.any()).optional(),
  imageUrl: z.string().url().optional().or(z.literal('')),
});

export const EquipItemSchema = z.object({
  isEquipped: z.boolean(),
});

export type CreateShopItemDtoType = z.infer<typeof CreateShopItemSchema>;
export type EquipItemDtoType = z.infer<typeof EquipItemSchema>;
