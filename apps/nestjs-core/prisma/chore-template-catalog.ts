import type { AiChoreType } from '@prisma/client';

type CatalogItem = {
  id: string;
  title: string;
  icon: string;
  recommendedStars: number;
  aiChoreType?: AiChoreType;
};

// Curated catalog migrated from Mobile's ChoreTemplate.ts. Only currently
// supported photo tasks carry an AI label; the rest require parent review.
export const choreTemplateCatalog: CatalogItem[] = [
  {
    id: 'chore-template-01',
    title: 'Đánh răng',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/toothbrush.png',
  },
  {
    id: 'chore-template-02',
    title: 'Dọn giường',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/bed.png',
    aiChoreType: 'MAKE_BED',
  },
  {
    id: 'chore-template-03',
    title: 'Dọn dẹp phòng',
    recommendedStars: 2,
    icon: 'https://img.icons8.com/color/96/000000/broom.png',
  },
  {
    id: 'chore-template-04',
    title: 'Đọc một cuốn sách',
    recommendedStars: 3,
    icon: 'https://img.icons8.com/color/96/000000/books.png',
  },
  {
    id: 'chore-template-05',
    title: 'Rửa mặt',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/soap.png',
  },
  {
    id: 'chore-template-06',
    title: 'Gấp quần áo',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/t-shirt.png',
  },
  {
    id: 'chore-template-07',
    title: 'Cất giày dép đúng chỗ',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/trainers.png',
  },
  {
    id: 'chore-template-08',
    title: 'Dọn bàn học',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/desk.png',
    aiChoreType: 'CLEAN_DESK',
  },
  {
    id: 'chore-template-09',
    title: 'Tắm',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/shower.png',
  },
  {
    id: 'chore-template-10',
    title: 'Cho thú cưng ăn',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/dog.png',
  },
  {
    id: 'chore-template-11',
    title: 'Làm bài tập về nhà',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/homework.png',
  },
  {
    id: 'chore-template-12',
    title: 'Rửa chén bát',
    recommendedStars: 2,
    icon: 'https://img.icons8.com/color/96/000000/washing-dishes.png',
    aiChoreType: 'WASH_DISHES',
  },
  {
    id: 'chore-template-13',
    title: 'Ăn sáng',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/apple.png',
  },
  {
    id: 'chore-template-14',
    title: 'Rửa tay',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/?size=100&id=64477&format=png&color=000000',
  },
  {
    id: 'chore-template-15',
    title: 'Sắp xếp đồ chơi',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/toy-car.png',
  },
  {
    id: 'chore-template-16',
    title: 'Hút bụi sàn',
    recommendedStars: 3,
    icon: 'https://img.icons8.com/color/96/000000/vacuum-cleaner.png',
  },
  {
    id: 'chore-template-17',
    title: 'Dọn cơm',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/dining-room.png',
  },
  {
    id: 'chore-template-18',
    title: 'Tập thể dục buổi sáng',
    recommendedStars: 3,
    icon: 'https://img.icons8.com/color/96/000000/basketball.png',
  },
  {
    id: 'chore-template-19',
    title: 'Chơi với anh/chị/em',
    recommendedStars: 5,
    icon: 'https://img.icons8.com/color/96/000000/baby.png',
  },
  {
    id: 'chore-template-20',
    title: 'Giữ bàn học sạch sẽ',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/desk.png',
    aiChoreType: 'CLEAN_DESK',
  },
  {
    id: 'chore-template-21',
    title: 'Mặc quần áo',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/jeans.png',
  },
  {
    id: 'chore-template-22',
    title: 'Lau bụi',
    recommendedStars: 2,
    icon: 'https://img.icons8.com/color/96/000000/broom.png',
  },
  {
    id: 'chore-template-23',
    title: 'Giặt quần áo',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/washing-machine.png',
  },
  {
    id: 'chore-template-24',
    title: 'Tưới cây',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/watering-can.png',
  },
  {
    id: 'chore-template-25',
    title: 'Đổ rác',
    recommendedStars: 1,
    icon: 'https://img.icons8.com/color/96/000000/trash.png',
  },
];
