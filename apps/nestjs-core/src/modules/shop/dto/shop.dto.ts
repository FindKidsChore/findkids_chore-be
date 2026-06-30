import { createZodDto } from 'nestjs-zod';
import { CreateShopItemSchema, EquipItemSchema } from '@findkids/ts-types';

export class CreateShopItemDto extends createZodDto(CreateShopItemSchema) {}
export class EquipItemDto extends createZodDto(EquipItemSchema) {}
