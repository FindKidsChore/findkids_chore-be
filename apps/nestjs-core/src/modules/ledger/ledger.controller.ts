import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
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

@ApiTags('Ledger')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Post('manual-transaction')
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
    );
  }

  @Post('transfer')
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
}
