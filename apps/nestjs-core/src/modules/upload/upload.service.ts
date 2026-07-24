import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import * as sharp from 'sharp';
import * as crypto from 'crypto';

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly cloudFrontUrl: string;

  constructor(private readonly configService: ConfigService) {
    const region = this.configService.get<string>('CLOUD_REGION', 'ap-southeast-1');
    const accessKeyId = this.configService.get<string>('CLOUD_ACCESS_KEY_ID', '');
    const secretAccessKey = this.configService.get<string>('CLOUD_SECRET_ACCESS_KEY', '');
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
   * Upload Avatar ảnh đại diện:
   * 1. Check định dạng ảnh
   * 2. Resize 512x512, chuyển sang WebP (quality 80)
   * 3. Upload S3, trả về CloudFront CDN URL
   */
  async uploadAvatar(file: Express.Multer.File, userId: string): Promise<{ imageUrl: string }> {
    if (!file || !file.buffer) {
      throw new BadRequestException('FILE_REQUIRED');
    }

    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      throw new BadRequestException('INVALID_FILE_TYPE_MUST_BE_IMAGE');
    }

    try {
      // 1. Nén ảnh và chuyển sang WebP 512x512
      const compressedBuffer = await sharp(file.buffer)
        .resize(512, 512, { fit: 'cover' })
        .toFormat('webp', { quality: 80 })
        .toBuffer();

      // 2. Tự động sinh tên file chuẩn UUID
      const filename = `avatars/avatar_${userId}_${Date.now()}_${crypto.randomUUID()}.webp`;

      // 3. Upload lên AWS S3 Bucket
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: filename,
          Body: compressedBuffer,
          ContentType: 'image/webp',
        }),
      );

      // 4. Ghép CloudFront CDN URL
      const imageUrl = this.cloudFrontUrl
        ? `${this.cloudFrontUrl}${filename}`
        : `https://${this.bucketName}.s3.amazonaws.com/${filename}`;

      this.logger.log(`Avatar uploaded successfully: ${imageUrl}`);
      return { imageUrl };
    } catch (error: any) {
      this.logger.error(`Failed to upload avatar: ${error?.message || error}`);
      throw new BadRequestException(`FAILED_TO_UPLOAD_AVATAR: ${error?.message || 'S3 Error'}`);
    }
  }
}
