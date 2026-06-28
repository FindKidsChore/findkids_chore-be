import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { ShopService } from './shop.service';
import { CreateShopItemDto, EquipItemDto } from './dto/shop.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Shop & Inventory')
@Controller('api/v1/shop')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ShopController {
  constructor(private readonly shopService: ShopService) {}

  @Get()
  @ApiOperation({ summary: 'Get all shop items available to the family' })
  @ApiResponse({ status: 200, description: 'Returns an array of shop items' })
  async getShopItems(@CurrentUser() user: any) {
    return this.shopService.getShopItems(user.familyId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom real reward (Parent only)' })
  @ApiResponse({ status: 201, description: 'Reward created successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createCustomReward(
    @CurrentUser() user: any,
    @Body() dto: CreateShopItemDto,
  ) {
    return this.shopService.createCustomReward(user.id, user.familyId, dto);
  }

  @Post(':itemId/buy')
  @ApiOperation({ summary: 'Kid buys an item from the shop (Kid only)' })
  @ApiResponse({
    status: 201,
    description: 'Item bought successfully, added to inventory',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request (Not enough stars or low level)',
  })
  async buyItem(@CurrentUser() user: any, @Param('itemId') itemId: string) {
    return this.shopService.buyItem(user.id, user.familyId, itemId);
  }

  @Get('inventory')
  @ApiOperation({ summary: 'Get kid inventory items' })
  @ApiResponse({
    status: 200,
    description: 'Returns an array of inventory items',
  })
  async getInventory(@CurrentUser() user: any) {
    // Both Parent and Kid can view Kid's inventory?
    // Wait, if parent calls this, it will view parent's inventory (which is empty).
    // We should probably allow parent to view kid's inventory by passing kidId,
    // but for now let's just use user.id (Kid views own inventory).
    return this.shopService.getInventory(user.id);
  }

  @Put('inventory/:inventoryId/equip')
  @ApiOperation({ summary: 'Equip or unequip an avatar item (Kid only)' })
  @ApiResponse({ status: 200, description: 'Item equipped status updated' })
  async equipItem(
    @CurrentUser() user: any,
    @Param('inventoryId') inventoryId: string,
    @Body() dto: EquipItemDto,
  ) {
    return this.shopService.equipItem(user.id, inventoryId, dto);
  }

  @Put('inventory/:inventoryId/consume')
  @ApiOperation({ summary: 'Mark a real reward as consumed (Parent only)' })
  @ApiResponse({ status: 200, description: 'Reward marked as consumed' })
  async consumeReward(
    @CurrentUser() user: any,
    @Param('inventoryId') inventoryId: string,
  ) {
    return this.shopService.consumeReward(user.id, user.familyId, inventoryId);
  }
}
