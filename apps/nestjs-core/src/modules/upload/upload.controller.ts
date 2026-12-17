import { Controller, Post, Body, UseGuards, HttpCode } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UploadService } from './upload.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RateLimited } from '../../common/rate-limit/rate-limit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PresignedUrlsDto, PresignedUrlsResponseDto } from './dto/upload.dto';

/**
 * Controller xử lý các chức năng Upload File (ảnh minh chứng việc nhà, avatar).
 * Thay vì upload trực tiếp vào Server, Controller sẽ trả về Presigned URL của AWS S3
 * để thiết bị Mobile có thể gửi file trực tiếp lên Cloud.
 */
@ApiTags('Upload')
@Controller('api/v1/upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  /**
   * Cấp danh sách các URL tải lên (Presigned URLs) từ AWS S3 (Hỗ trợ từ 1 đến N ảnh đồng thời).
   * Client (Mobile) nhận `uploadUrl` để gọi HTTP PUT trực tiếp gửi file binary lên S3
   * mà không cần đi qua đĩa hoặc RAM của hệ thống Backend.
   *
   * @param user - Thông tin người dùng đang thực hiện (lấy từ JWT Token).
   * @param dto - Cấu hình loại file cần upload và số lượng (mảng files).
   * @returns {Promise<PresignedUrlsResponseDto>} Mảng chứa các link upload (S3) và link hiển thị (CloudFront).
   */
  @Post('presigned-urls')
  @RateLimited('upload')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Get AWS S3 presigned upload URLs (Supports 1 to N files concurrently)',
  })
  @ApiResponse({
    status: 200,
    type: PresignedUrlsResponseDto,
    description: 'Returns presigned upload URLs and CloudFront CDN file URLs',
  })
  @ApiResponse({
    status: 400,
    description: 'Files list required or invalid mime type',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description:
      'Upload subject or thread no longer belongs to the authenticated family',
  })
  async getPresignedUrls(
    @CurrentUser() user: any,
    @Body() dto: PresignedUrlsDto,
  ) {
    return this.uploadService.generatePresignedUrls(user.id, dto);
  }
}
