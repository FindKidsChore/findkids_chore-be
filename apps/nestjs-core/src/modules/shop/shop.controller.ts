import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { ShopService } from './shop.service';
import {
  CreateShopItemDto,
  EquipItemDto,
  ShopItemDto,
  InventoryDto,
} from './dto/shop.dto';
import { SuccessResponseDto } from '../family/dto/family.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimited } from '../../common/rate-limit/rate-limit.decorator';

@ApiTags('Shop & Inventory')
@Controller('api/v1/shop')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ShopController {
  constructor(private readonly shopService: ShopService) {}

  /**
   * Lấy danh sách toàn bộ các vật phẩm đang có trong Cửa hàng của Gia đình.
   * Bao gồm cả vật phẩm ảo (Avatar, Phụ kiện) mặc định của hệ thống
   * và các phần thưởng thực tế (Real-world rewards) do Phụ huynh tự tạo.
   * @param user Thông tin người dùng hiện tại (Lấy từ JWT)
   */
  @Get()
  @ApiOperation({ summary: 'Get all shop items available to the family' })
  @ApiResponse({
    status: 200,
    type: [ShopItemDto],
    description: 'Returns an array of shop items',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getShopItems(@CurrentUser() user: any, @Query('kidId') kidId?: string) {
    return this.shopService.getShopItems(user.familyId, kidId);
  }

  /**
   * Phụ huynh tạo thêm các Phần thưởng thực tế (Custom Reward) vào cửa hàng.
   * Ví dụ: "Đi xem phim", "Đồ chơi mới", "Ăn gà rán" với mức giá sao (star) tương ứng.
   * Chỉ User có Role là PARENT mới được phép gọi API này.
   * @param user Thông tin Phụ huynh
   * @param dto Dữ liệu tạo phần thưởng
   */
  @Post()
  @ApiOperation({ summary: 'Create a custom real reward (Parent only)' })
  @ApiResponse({
    status: 201,
    type: ShopItemDto,
    description: 'Reward created successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createCustomReward(
    @CurrentUser() user: any,
    @Body() dto: CreateShopItemDto,
  ) {
    return this.shopService.createCustomReward(user.id, user.familyId, dto);
  }

  /**
   * Phụ huynh cập nhật phần thưởng thực tế.
   */
  @Put(':id')
  @ApiOperation({ summary: 'Update a custom real reward (Parent only)' })
  @ApiResponse({
    status: 200,
    type: ShopItemDto,
    description: 'Reward updated successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async updateCustomReward(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: CreateShopItemDto,
  ) {
    return this.shopService.updateCustomReward(user.id, user.familyId, id, dto);
  }

  /**
   * Phụ huynh xóa phần thưởng thực tế.
   */
  @Delete(':id')
  @ApiOperation({ summary: 'Delete a custom real reward (Parent only)' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Reward deleted successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async deleteCustomReward(@CurrentUser() user: any, @Param('id') id: string) {
    return this.shopService.deleteCustomReward(user.id, user.familyId, id);
  }

  /**
   * Trẻ em (Kid) thực hiện quy đổi Sao (Stars) để mua vật phẩm/phần thưởng.
   * Hệ thống sẽ kiểm tra số dư Sao của bé. Nếu đủ, trừ Sao và thêm vật phẩm vào Túi đồ (Inventory).
   * @param user Thông tin Trẻ em
   * @param itemId ID của vật phẩm/phần thưởng cần mua
   */
  @Post(':itemId/buy')
  @RateLimited('rewardBuy')
  @ApiOperation({ summary: 'Kid buys an item from the shop (Kid only)' })
  @ApiResponse({
    status: 201,
    description:
      'Item bought successfully. Returns transaction and optional inventory.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request (Not enough stars or low level)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiQuery({
    name: 'kidId',
    required: false,
    description: 'ID of the kid (if called by parent)',
  })
  async buyItem(
    @CurrentUser() user: any,
    @Param('itemId') itemId: string,
    @Query('kidId') kidId?: string,
  ) {
    const targetKidId = kidId || user.id;
    return this.shopService.buyItem(targetKidId, user.familyId, itemId);
  }

  /**
   * Lấy danh sách túi đồ (Inventory) chứa các vật phẩm mà Trẻ em đã mua.
   * Dùng để hiển thị các Avatar/Phụ kiện có thể trang bị,
   * hoặc các phần thưởng thực tế đang chờ Phụ huynh duyệt/trao tặng.
   * @param user Thông tin người dùng
   */
  @Get('inventory')
  @ApiOperation({ summary: 'Get kid inventory items' })
  @ApiResponse({
    status: 200,
    type: [InventoryDto],
    description: 'Returns an array of inventory items',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiQuery({
    name: 'kidId',
    required: false,
    description: 'ID of the kid (if called by parent)',
  })
  async getInventory(@CurrentUser() user: any, @Query('kidId') kidId?: string) {
    // Nếu Parent truyền kidId, hệ thống sẽ lấy túi đồ của bé tương ứng.
    // Nếu không (Kid gọi), sẽ lấy mặc định túi đồ của chính user.id đó.
    const targetKidId = kidId || user.id;
    return this.shopService.getInventory(targetKidId);
  }

  /**
   * Trẻ em thực hiện Trang bị (Equip) hoặc Tháo (Unequip) một vật phẩm ảo (Avatar/Phụ kiện).
   * @param user Thông tin Trẻ em
   * @param inventoryId ID của bản ghi inventory
   * @param dto Data chứa cờ isEquipped
   */
  @Put('inventory/:id/equip')
  @ApiOperation({ summary: 'Equip or unequip an avatar item (Kid only)' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Item equipped status updated',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async equipItem(
    @CurrentUser() user: any,
    @Param('id') inventoryId: string,
    @Body() dto: EquipItemDto,
  ) {
    return this.shopService.equipItem(user.id, inventoryId, dto);
  }

  /**
   * Phụ huynh đánh dấu đã trao phần thưởng thực tế (Real Reward) cho bé.
   * Cập nhật trạng thái thành DELIVERED.
   * @param user Thông tin Phụ huynh
   * @param inventoryId ID của bản ghi inventory
   */
  @Put('inventory/:id/deliver')
  @ApiOperation({ summary: 'Mark a real reward as delivered (Parent only)' })
  @ApiResponse({
    status: 200,
    type: SuccessResponseDto,
    description: 'Reward marked as delivered',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async deliverReward(
    @CurrentUser() user: any,
    @Param('id') inventoryId: string,
  ) {
    return this.shopService.consumeReward(user.id, user.familyId, inventoryId);
  }

  /**
   * Lấy metadata của các vật phẩm Avatar dành cho 3D Engine.
   * Cần thiết để đồng bộ hiển thị nhân vật trên Client.
   * @param user Thông tin người dùng
   */
  @Get('avatar-metadata')
  @ApiOperation({ summary: 'Get avatar metadata for 3D Engine' })
  @ApiResponse({
    status: 200,
    type: [ShopItemDto],
    description: 'Returns array of avatar items with metadata',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getAvatarMetadata(@CurrentUser() user: any) {
    return this.shopService.getAvatarMetadata(user.familyId);
  }
}
