import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PresignedFileItemDto {
  @ApiProperty({ example: 'image/jpeg', description: 'MIME type of the file' })
  fileType: string;
}

export class PresignedUrlsDto {
  @ApiPropertyOptional({
    example: 'avatars',
    description: 'Folder name in S3 (e.g. avatars, chores)',
  })
  folder?: string;

  @ApiPropertyOptional({
    example: 'avatar',
    enum: [
      'avatar',
      'chore_icon',
      'chore_proof',
      'chat_audio',
      'chat_image',
      'chat_video',
    ],
    description: 'Upload category type',
  })
  category?:
    | 'avatar'
    | 'chore_icon'
    | 'chore_proof'
    | 'chat_audio'
    | 'chat_image'
    | 'chat_video';

  @ApiPropertyOptional({
    example: 'thr123',
    description: 'Thread ID associated with the asset (For Chat Media)',
  })
  threadId?: string;

  @ApiPropertyOptional({
    example: 'usr123',
    description: 'Target user ID for the asset',
  })
  targetUserId?: string;

  @ApiPropertyOptional({
    example: 'chr456',
    description: 'Chore ID associated with the asset',
  })
  choreId?: string;

  @ApiProperty({
    type: [PresignedFileItemDto],
    description: 'List of files to get presigned upload URLs for',
  })
  files: PresignedFileItemDto[];
}

export class PresignedUrlResponseItemDto {
  @ApiProperty({
    example: 'https://s3.ap-southeast-1.amazonaws.com/...',
    description: 'S3 Presigned URL for HTTP PUT',
  })
  uploadUrl: string;

  @ApiProperty({
    example: 'https://d1a0ai1ujo2axo.cloudfront.net/avatars/avatar_123.jpg',
    description: 'Public CloudFront CDN URL',
  })
  fileUrl: string;
}

export class PresignedUrlsResponseDto {
  @ApiProperty({ type: [PresignedUrlResponseItemDto] })
  data: PresignedUrlResponseItemDto[];
}
