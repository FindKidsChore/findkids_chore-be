import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CreateShopItemSchema, EquipItemSchema } from '@findkids/ts-types';

export class CreateShopItemDto extends createZodDto(CreateShopItemSchema) {}
export class EquipItemDto extends createZodDto(EquipItemSchema) {}

export class RewardTemplateDto {
  @ApiProperty({ example: 'reward-template-01' }) id: string;
  @ApiProperty({ example: 'Mua một món đồ chơi' }) name: string;
  @ApiProperty({ example: 'https://img.icons8.com/color/96/000000/puzzle.png' })
  iconUrl: string;
  @ApiProperty({ example: 50 }) defaultPoints: number;
}

export class ShopItemDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'family-uuid' })
  familyId: string;
  @ApiProperty({ example: 'Real Reward' })
  name: string;
  @ApiProperty({ example: 'REAL_REWARD' })
  itemType: string;
  @ApiProperty({ example: 100 })
  priceStars: number;
  @ApiPropertyOptional({ example: 'https://...' })
  imageUrl?: string;
  @ApiPropertyOptional({ example: 'uuid' })
  targetKidId?: string;
  @ApiPropertyOptional({ example: 'ANYTIME' })
  renewalType?: string;
  @ApiPropertyOptional({ example: 7 })
  customRenewalDays?: number;
}

export class InventoryDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'item-uuid' })
  itemId: string;
  @ApiProperty({ example: 'kid-uuid' })
  userId: string;
  @ApiProperty({ example: true })
  isEquipped: boolean;
  @ApiProperty({ example: 'PENDING' })
  deliveryStatus: string;
  @ApiProperty({ type: ShopItemDto })
  item: ShopItemDto;
}
