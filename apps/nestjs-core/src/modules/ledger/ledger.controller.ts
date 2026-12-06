import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  Delete,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { LedgerService } from './ledger.service';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  ManualTransactionDto,
  TransactionHistoryQueryDto,
  TransferStarsDto,
  TransactionDto,
  TransactionHistoryResponseDto,
  ManualTransactionResponseDto,
} from './dto/ledger.dto';
import { Role } from '@prisma/client';
import { RateLimited } from '../../common/rate-limit/rate-limit.decorator';

/**
 * Controller quản lý Sổ cái (Ledger) tiền tệ/sao của hệ thống.
 * Cung cấp các endpoint để cộng/trừ sao, xem lịch sử giao dịch và chuyển sao giữa các bé.
 */
@ApiTags('Ledger')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  /**
   * Phụ huynh cộng hoặc trừ sao thủ công cho bé.
   * Thường dùng khi bé làm việc tốt ngoài lề hoặc bị phạt.
   *
   * @param req - Request chứa thông tin phụ huynh (familyId).
   * @param dto - Payload chứa số sao, ID bé và loại (EARN/PENALTY).
   * @returns {Promise<ManualTransactionResponseDto>} Kết quả giao dịch thủ công.
   */
  @Post('manual-transaction')
  @RateLimited('ledgerWrite')
  @Roles(Role.PARENT)
  @ApiOperation({
    summary:
      'Parent manually adds or deducts stars for a kid (EARN or PENALTY)',
  })
  @ApiResponse({
    status: 201,
    type: ManualTransactionResponseDto,
    description: 'Manual transaction created successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Child not found' })
  async createManualTransaction(
    @Req() req: any,
    @Body() dto: ManualTransactionDto,
  ) {
    const familyId = req.user.familyId;
    return this.ledgerService.createManualTransaction(
      familyId,
      dto.childId,
      dto.type,
      dto.amount,
      dto.description,
    );
  }

  /**
   * Xem lịch sử biến động số dư (sổ cái) của một bé.
   * Hỗ trợ phân trang để giảm tải truy vấn.
   *
   * @param req - Request của người gọi (có thể là bé tự xem hoặc ba mẹ xem).
   * @param childId - ID của bé cần xem lịch sử.
   * @param query - Các tham số phân trang (page, limit).
   * @returns {Promise<TransactionHistoryResponseDto>} Danh sách giao dịch.
   */
  @Get('history/:childId')
  @ApiOperation({
    summary: 'Get transaction history of a kid (Both Parent and Kid can view)',
  })
  @ApiResponse({
    status: 200,
    type: TransactionHistoryResponseDto,
    description: 'Returns transaction history',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Child not found' })
  async getHistory(
    @Req() req: any,
    @Param('childId') childId: string,
    @Query() query: TransactionHistoryQueryDto,
  ) {
    const familyId = req.user.familyId;
    return this.ledgerService.getHistory(
      familyId,
      childId,
      query.page,
      query.limit,
      query.type,
    );
  }

  /**
   * Tính năng Trẻ em tự chuyển sao cho anh chị em trong nhà.
   *
   * @param req - Request của bé đang thực hiện chuyển (sender).
   * @param dto - Thông tin người nhận (receiverId) và số sao.
   * @returns {Promise<TransactionDto>} Kết quả chuyển sao.
   */
  @Post('transfer')
  @RateLimited('ledgerWrite')
  @Roles(Role.KID)
  @ApiOperation({
    summary: 'Kid transfers stars to another kid in the family',
  })
  @ApiResponse({
    status: 201,
    type: TransactionDto,
    description: 'Stars transferred successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Insufficient stars or invalid transfer',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Receiver not found' })
  async transferStars(@Req() req: any, @Body() dto: TransferStarsDto) {
    const familyId = req.user.familyId;
    const senderId = req.user.id;
    return this.ledgerService.transferStars(
      familyId,
      senderId,
      dto.receiverId,
      dto.amount,
    );
  }

  /**
   * Phụ huynh đặt lại số dư sao của một bé về 0.
   */
  @Post('reset/:childId')
  @RateLimited('ledgerReset')
  @Roles(Role.PARENT)
  @ApiOperation({
    summary: 'Parent resets kid star balance to zero',
  })
  @ApiResponse({
    status: 201,
    description: 'Balance reset successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Child not found' })
  async resetBalance(@Req() req: any, @Param('childId') childId: string) {
    const familyId = req.user.familyId;
    return this.ledgerService.resetBalance(familyId, childId);
  }

  /**
   * Phụ huynh xóa toàn bộ lịch sử sao của một bé.
   */
  @Delete('history/:childId')
  @Roles(Role.PARENT)
  @ApiOperation({
    summary: 'Parent clears kid transaction history',
  })
  @ApiResponse({
    status: 200,
    description: 'History cleared successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async clearHistory(@Req() req: any, @Param('childId') childId: string) {
    const familyId = req.user.familyId;
    return this.ledgerService.clearHistory(familyId, childId);
  }
}
