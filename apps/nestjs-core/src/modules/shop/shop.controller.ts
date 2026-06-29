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

  /**
   * Lấy danh sách toàn bộ các vật phẩm đang có trong Cửa hàng của Gia đình.
   * Bao gồm cả vật phẩm ảo (Avatar, Phụ kiện) mặc định của hệ thống
   * và các phần thưởng thực tế (Real-world rewards) do Phụ huynh tự tạo.
   * @param user Thông tin người dùng hiện tại (Lấy từ JWT)
   */
  @Get()
  @ApiOperation({ summary: 'Get all shop items available to the family' })
  @ApiResponse({ status: 200, description: 'Returns an array of shop items' })
  async getShopItems(@CurrentUser() user: any) {
    return this.shopService.getShopItems(user.familyId);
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
  @ApiResponse({ status: 201, description: 'Reward created successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createCustomReward(
    @CurrentUser() user: any,
    @Body() dto: CreateShopItemDto,
  ) {
    return this.shopService.createCustomReward(user.id, user.familyId, dto);
  }

  /**
   * Trẻ em (Kid) thực hiện quy đổi Sao (Stars) để mua vật phẩm/phần thưởng.
   * Hệ thống sẽ kiểm tra số dư Sao của bé. Nếu đủ, trừ Sao và thêm vật phẩm vào Túi đồ (Inventory).
   * @param user Thông tin Trẻ em
   * @param itemId ID của vật phẩm/phần thưởng cần mua
   */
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
    description: 'Returns an array of inventory items',
  })
  async getInventory(@CurrentUser() user: any) {
    // Cả Phụ huynh (Parent) và Trẻ em (Kid) đều có thể xem túi đồ (inventory) của Kid?
    // Khoan đã, nếu Parent gọi API này, hệ thống sẽ lấy túi đồ của Parent (vốn dĩ rỗng).
    // Có lẽ sau này chúng ta nên cho phép Parent xem túi đồ của Kid bằng cách truyền lên kidId,
    // nhưng tạm thời bây giờ cứ dùng user.id (Kid tự xem túi đồ của chính mình).
    return this.shopService.getInventory(user.id);
  }

  /**
   * Trẻ em thực hiện Trang bị (Equip) hoặc Tháo (Unequip) một vật phẩm ảo (Avatar/Phụ kiện).
   * Cập nhật trạng thái hiển thị của nhân vật trên App.
   * @param user Thông tin Trẻ em
   * @param inventoryId ID của bản ghi Inventory cần thao tác
   * @param dto Trạng thái muốn set (isEquipped)
   */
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

  /**
   * Phụ huynh xác nhận đã trao Phần thưởng thực tế cho bé.
   * Chuyển trạng thái của vật phẩm trong Inventory từ chưa dùng (false) sang đã dùng (true).
   * Chỉ User có Role là PARENT mới được phép thao tác.
   * @param user Thông tin Phụ huynh
   * @param inventoryId ID của phần thưởng thực tế trong túi đồ của bé
   */
  @Put('inventory/:inventoryId/consume')
  @ApiOperation({ summary: 'Mark a real reward as consumed (Parent only)' })
  @ApiResponse({ status: 200, description: 'Reward marked as consumed' })
  async consumeReward(
    @CurrentUser() user: any,
    @Param('inventoryId') inventoryId: string,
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
    description: 'Returns array of avatar items with metadata',
  })
  async getAvatarMetadata(@CurrentUser() user: any) {
    return this.shopService.getAvatarMetadata(user.familyId);
  }
}
