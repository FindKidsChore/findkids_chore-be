import { PrismaClient, ItemType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Start seeding Gamification & Rewards...');

  // Xóa dữ liệu mẫu cũ (chỉ xóa đồ của hệ thống)
  await prisma.shopItem.deleteMany({
    where: {
      familyId: null,
    },
  });

  const shopItems = [
    {
      name: 'Mũ Phù Thủy Ngôi Sao',
      type: ItemType.AVATAR_HEAD,
      priceStars: 100,
      unlockLevel: 1,
      buffEffect: { type: 'star_boost', value: 5 },
      imageUrl: 'https://api.dicebear.com/7.x/avataaars/svg?top=hat',
    },
    {
      name: 'Mũ Lưỡi Trai Năng Động',
      type: ItemType.AVATAR_HEAD,
      priceStars: 50,
      unlockLevel: 1,
      buffEffect: { type: 'speed_boost', value: 2 },
      imageUrl: 'https://api.dicebear.com/7.x/avataaars/svg?top=cap',
    },
    {
      name: 'Kính Râm Siêu Ngầu',
      type: ItemType.AVATAR_FACE,
      priceStars: 150,
      unlockLevel: 2,
      buffEffect: { type: 'luck', value: 10 },
      imageUrl:
        'https://api.dicebear.com/7.x/avataaars/svg?accessories=sunglasses',
    },
    {
      name: 'Mặt Nạ Bí Ẩn',
      type: ItemType.AVATAR_FACE,
      priceStars: 300,
      unlockLevel: 3,
      buffEffect: { type: 'star_boost', value: 15 },
      imageUrl: 'https://api.dicebear.com/7.x/avataaars/svg?accessories=mask',
    },
    {
      name: 'Áo Choàng Siêu Nhân',
      type: ItemType.AVATAR_BODY,
      priceStars: 500,
      unlockLevel: 4,
      buffEffect: { type: 'star_boost', value: 20 },
      imageUrl: 'https://api.dicebear.com/7.x/avataaars/svg?clothing=cape',
    },
    {
      name: 'Hào Quang Rực Rỡ (Level 5)',
      type: ItemType.AVATAR_AURA,
      priceStars: 0, // Vật phẩm thưởng level (không bán bằng sao)
      unlockLevel: 5,
      buffEffect: { type: 'all_stats', value: 10 },
      imageUrl: 'https://api.dicebear.com/7.x/avataaars/svg?aura=glowing',
    },
  ];

  for (const item of shopItems) {
    await prisma.shopItem.create({
      data: item,
    });
    console.log(`Created shop item: ${item.name}`);
  }

  console.log('Seeding finished.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
