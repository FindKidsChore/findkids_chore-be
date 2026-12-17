import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  PresignedUrlsDto,
  PresignedUrlsResponseDto,
  PresignedUrlResponseItemDto,
} from './dto/upload.dto';

/**
 * Service đảm nhiệm việc giao tiếp với AWS S3 thông qua AWS SDK v3.
 * Cấp phát các URL có chữ ký bảo mật (Presigned) dùng một lần để tải file.
 */
@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly cloudFrontUrl: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const region = this.configService.get<string>(
      'CLOUD_REGION',
      'ap-southeast-1',
    );
    const accessKeyId = this.configService.get<string>(
      'CLOUD_ACCESS_KEY_ID',
      '',
    );
    const secretAccessKey = this.configService.get<string>(
      'CLOUD_SECRET_ACCESS_KEY',
      '',
    );
    this.bucketName = this.configService.get<string>('CLOUD_BUCKET_NAME', '');

    let cfUrl = this.configService.get<string>('CLOUDFRONT_URL', '');
    if (cfUrl && !cfUrl.endsWith('/')) {
      cfUrl += '/';
    }
    this.cloudFrontUrl = cfUrl;

    this.s3Client = new S3Client({
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  /**
   * Sinh danh sách Presigned URLs cho phép Client upload 1 đến N file trực tiếp lên AWS S3.
   * Cấu trúc thư mục động tuỳ thuộc vào Category (Avatar, Minh chứng).
   *
   * @param userId - ID người dùng đang thực hiện yêu cầu.
   * @param dto - Chứa cấu hình danh sách file, mục đích (category), mime type.
   * @returns {Promise<PresignedUrlsResponseDto>} Chứa danh sách URL để Client PUT trực tiếp (uploadUrl) và link tĩnh (fileUrl).
   * @throws {BadRequestException} Nếu không có file hoặc loại file không phải ảnh.
   */
  async generatePresignedUrls(
    userId: string,
    dto: PresignedUrlsDto,
  ): Promise<PresignedUrlsResponseDto> {
    if (
      !Array.isArray(dto.files) ||
      dto.files.length === 0 ||
      dto.files.length > 20
    ) {
      throw new BadRequestException('FILES_LIST_REQUIRED');
    }
    await this.authorizeContext(userId, dto);

    const results: PresignedUrlResponseItemDto[] = [];

    for (const fileItem of dto.files) {
      const isAudio = fileItem.fileType?.startsWith('audio/');
      const isVideo = fileItem.fileType?.startsWith('video/');
      const isImage = fileItem.fileType?.startsWith('image/');

      if (dto.category === 'chat_audio' && !isAudio) {
        throw new BadRequestException('INVALID_FILE_TYPE_MUST_BE_AUDIO');
      } else if (dto.category === 'chat_video' && !isVideo) {
        throw new BadRequestException('INVALID_FILE_TYPE_MUST_BE_VIDEO');
      } else if (
        dto.category !== 'chat_audio' &&
        dto.category !== 'chat_video' &&
        !isImage
      ) {
        throw new BadRequestException('INVALID_FILE_TYPE_MUST_BE_IMAGE');
      }

      // Xác định extension dựa trên mime type
      const extMap: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'audio/mp4': 'm4a',
        'audio/m4a': 'm4a',
        'audio/mpeg': 'mp3',
        'audio/wav': 'wav',
        'video/mp4': 'mp4',
        'video/quicktime': 'mov',
      };
      const fallbackExt = isAudio ? 'm4a' : isVideo ? 'mp4' : 'jpg';
      const ext = extMap[fileItem.fileType] || fallbackExt;

      const targetUserId = dto.targetUserId || userId;
      const choreId = dto.choreId;
      const timestamp = Date.now();

      let filename = '';
      if (dto.category?.startsWith('chat_')) {
        const threadId = dto.threadId;
        if (!threadId) {
          throw new BadRequestException('THREAD_ID_REQUIRED_FOR_CHAT_MEDIA');
        }
        const mediaType = dto.category.replace('chat_', ''); // 'audio', 'image', 'video'
        filename = `chat/threads/${threadId}/${mediaType}/${timestamp}.${ext}`;
      } else if (dto.category === 'chore_proof') {
        const cId = choreId || 'general';
        filename = `chores/users/${targetUserId}/tasks/${cId}/proof-${timestamp}.${ext}`;
      } else if (
        dto.category === 'chore_icon' ||
        (choreId && dto.folder === 'chores')
      ) {
        const cId = choreId || 'general';
        filename = choreId
          ? `avatars/chores/${cId}/icon-${timestamp}.${ext}`
          : `avatars/users/${userId}/chore-icons/icon-${timestamp}.${ext}`;
      } else {
        // Profile avatar
        filename = `avatars/users/${targetUserId}/avatar-${timestamp}.${ext}`;
      }

      // Tạo S3 PutObjectCommand
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: filename,
        ContentType: fileItem.fileType,
      });

      // Ký Presigned URL có thời hạn 15 phút (900 giây)
      const uploadUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: 900,
      });

      // Ghép CloudFront CDN URL chính thức
      const fileUrl = this.cloudFrontUrl
        ? `${this.cloudFrontUrl}${filename}`
        : `https://${this.bucketName}.s3.amazonaws.com/${filename}`;

      results.push({
        uploadUrl,
        fileUrl,
      });
    }

    this.logger.log(
      `Generated ${results.length} presigned URLs for user ${userId}`,
    );
    return { data: results };
  }

  async authorizeContext(userId: string, dto: PresignedUrlsDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, familyId: true, role: true },
    });
    if (!user) throw new ForbiddenException();
    if (dto.targetUserId && dto.targetUserId !== userId) {
      if (
        user.role !== 'PARENT' ||
        !user.familyId ||
        !(await this.prisma.user.findFirst({
          where: { id: dto.targetUserId, familyId: user.familyId },
          select: { id: true },
        }))
      )
        throw new ForbiddenException();
    }
    if (
      dto.choreId &&
      (!user.familyId ||
        !(await this.prisma.assignedChore.findFirst({
          where: {
            id: dto.choreId,
            familyId: user.familyId,
            ...(user.role === 'KID' ? { kidId: userId } : {}),
          },
          select: { id: true },
        })))
    )
      throw new ForbiddenException();
    if (dto.category?.startsWith('chat_')) {
      const id = dto.threadId;
      if (!id || !user.familyId) throw new ForbiddenException();
      if (id.startsWith('FAMILY_')) {
        if (id !== `FAMILY_${user.familyId}`) throw new ForbiddenException();
      } else {
        const ids = id.split('_');
        if (
          ids.length !== 2 ||
          ids[0] === ids[1] ||
          !ids.includes(userId) ||
          (await this.prisma.user.count({
            where: { id: { in: ids }, familyId: user.familyId },
          })) !== 2
        )
          throw new ForbiddenException();
      }
    }
  }
}
