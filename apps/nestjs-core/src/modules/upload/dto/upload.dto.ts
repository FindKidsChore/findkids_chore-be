import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';

export class PresignedFileItemDto {
  @ApiProperty({ example: 'image/jpeg', description: 'MIME type of the file' })
  @IsString()
  @IsNotEmpty()
  fileType: string;
}

export class PresignedUrlsDto {
  @ApiPropertyOptional({ example: 'avatars', description: 'Folder name in S3 (e.g. avatars, chores)' })
  @IsString()
  @IsOptional()
  folder?: string;

  @ApiProperty({
    type: [PresignedFileItemDto],
    description: 'List of files to get presigned upload URLs for',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PresignedFileItemDto)
  files: PresignedFileItemDto[];
}

export class PresignedUrlResponseItemDto {
  @ApiProperty({ example: 'https://s3.ap-southeast-1.amazonaws.com/...', description: 'S3 Presigned URL for HTTP PUT' })
  uploadUrl: string;

  @ApiProperty({ example: 'https://d1a0ai1ujo2axo.cloudfront.net/avatars/avatar_123.jpg', description: 'Public CloudFront CDN URL' })
  fileUrl: string;
}

export class PresignedUrlsResponseDto {
  @ApiProperty({ type: [PresignedUrlResponseItemDto] })
  data: PresignedUrlResponseItemDto[];
}
