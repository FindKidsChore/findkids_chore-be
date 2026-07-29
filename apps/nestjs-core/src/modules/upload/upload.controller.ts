import { Controller, Post, Body, UseGuards, HttpCode } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UploadService } from './upload.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PresignedUrlsDto, PresignedUrlsResponseDto } from './dto/upload.dto';

@ApiTags('Upload')
@Controller('api/v1/upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  /**
   * API Xin danh sách Presigned URLs từ AWS S3 (Hỗ trợ từ 1 đến N ảnh đồng thời).
   * Client nhận uploadUrl để HTTP PUT trực tiếp file binary lên S3 mà không cần đi qua đĩa/RAM của Backend.
   */
  @Post('presigned-urls')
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
  async getPresignedUrls(
    @CurrentUser() user: any,
    @Body() dto: PresignedUrlsDto,
  ) {
    return this.uploadService.generatePresignedUrls(user.id, dto);
  }
}
