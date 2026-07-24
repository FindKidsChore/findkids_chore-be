import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SessionResponseDto {
  @ApiProperty({ example: 'b567a213-912f-4a3a-8671-000000000000' })
  sessionId: string;

  @ApiProperty({ example: 'iPhone 15 Pro' })
  deviceName: string;

  @ApiProperty({ example: 'MOBILE' })
  deviceType: string;

  @ApiPropertyOptional({ example: '113.161.12.34' })
  ipAddress?: string;

  @ApiProperty({ example: '2026-07-24T20:30:00.000Z' })
  createdAt: string;

  @ApiProperty({ example: '2026-07-24T20:32:00.000Z' })
  lastActiveAt: string;

  @ApiProperty({ example: true })
  isCurrentDevice: boolean;
}

export class LoginDeviceInfoDto {
  @ApiPropertyOptional({ example: 'Chrome on Windows' })
  deviceName?: string;

  @ApiPropertyOptional({ example: 'WEB' })
  deviceType?: string;
}
