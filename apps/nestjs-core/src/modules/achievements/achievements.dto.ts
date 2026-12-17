import { ApiProperty } from '@nestjs/swagger';

export class AchievementDto {
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty() description: string;
  @ApiProperty() group: string;
  @ApiProperty() assetKey: string;
  @ApiProperty() imageUrl: string;
  @ApiProperty() target: number;
  @ApiProperty() progress: number;
  @ApiProperty() unlocked: boolean;
  @ApiProperty() isNew: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  unlockedAt: string | null;
}
export class AchievementCollectionDto {
  @ApiProperty() total: number;
  @ApiProperty() unlockedCount: number;
  @ApiProperty({ type: [AchievementDto] }) items: AchievementDto[];
}
export class AchievementSeenDto {
  @ApiProperty() code: string;
  @ApiProperty({ format: 'date-time' }) seenAt: string;
}
