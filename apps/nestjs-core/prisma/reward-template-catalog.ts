type RewardTemplateSeed = {
  id: string;
  name: string;
  iconUrl: string;
  defaultPoints: number;
};

// Curated suggestions migrated from Mobile's RewardTemplate.ts.
// These are not buyable ShopItem rows until a parent creates a reward.
export const rewardTemplateCatalog: RewardTemplateSeed[] = [
  {
    id: 'reward-template-01',
    name: 'Mua một món đồ chơi',
    defaultPoints: 50,
    iconUrl: 'https://img.icons8.com/color/96/000000/puzzle.png',
  },
  {
    id: 'reward-template-02',
    name: 'Kem',
    defaultPoints: 5,
    iconUrl: 'https://img.icons8.com/color/96/000000/ice-cream-cone.png',
  },
  {
    id: 'reward-template-03',
    name: 'Việc nhà ngày nghỉ',
    defaultPoints: 20,
    iconUrl: 'https://img.icons8.com/color/96/000000/sleeping-in-bed.png',
  },
  {
    id: 'reward-template-04',
    name: 'Tiền',
    defaultPoints: 30,
    iconUrl: 'https://img.icons8.com/color/96/000000/money-bag.png',
  },
  {
    id: 'reward-template-05',
    name: 'Pizza',
    defaultPoints: 15,
    iconUrl: 'https://img.icons8.com/color/96/000000/pizza.png',
  },
  {
    id: 'reward-template-06',
    name: 'Chơi game',
    defaultPoints: 10,
    iconUrl: 'https://img.icons8.com/color/96/000000/controller.png',
  },
  {
    id: 'reward-template-07',
    name: 'Xem một bộ phim',
    defaultPoints: 15,
    iconUrl: 'https://img.icons8.com/color/96/000000/popcorn.png',
  },
  {
    id: 'reward-template-08',
    name: 'Mua một cuốn sách',
    defaultPoints: 25,
    iconUrl: 'https://img.icons8.com/color/96/000000/book.png',
  },
  {
    id: 'reward-template-09',
    name: 'Mua quần áo',
    defaultPoints: 40,
    iconUrl: 'https://img.icons8.com/color/96/000000/clothes.png',
  },
  {
    id: 'reward-template-10',
    name: 'Thêm thời gian sử dụng thiết bị',
    defaultPoints: 10,
    iconUrl: 'https://img.icons8.com/color/96/000000/iphone.png',
  },
  {
    id: 'reward-template-11',
    name: 'Đi du lịch',
    defaultPoints: 200,
    iconUrl: 'https://img.icons8.com/color/96/000000/car.png',
  },
  {
    id: 'reward-template-12',
    name: 'Cắm trại',
    defaultPoints: 100,
    iconUrl: 'https://img.icons8.com/color/96/000000/camping-tent.png',
  },
  {
    id: 'reward-template-13',
    name: 'Mua đồ dùng học tập',
    defaultPoints: 10,
    iconUrl: 'https://img.icons8.com/color/96/000000/stationery.png',
  },
  {
    id: 'reward-template-14',
    name: 'Mua một bộ đồ hóa trang',
    defaultPoints: 40,
    iconUrl: 'https://img.icons8.com/color/96/000000/batman.png',
  },
  {
    id: 'reward-template-15',
    name: 'Tham gia một workshop',
    defaultPoints: 50,
    iconUrl: 'https://img.icons8.com/color/96/000000/paint-palette.png',
  },
  {
    id: 'reward-template-16',
    name: 'Mua một chiếc xe scooter',
    defaultPoints: 150,
    iconUrl: 'https://img.icons8.com/color/96/000000/scooter.png',
  },
  {
    id: 'reward-template-17',
    name: 'Nhận nuôi một thú cưng',
    defaultPoints: 300,
    iconUrl: 'https://img.icons8.com/color/96/000000/dog-house.png',
  },
  {
    id: 'reward-template-18',
    name: 'Đồ ngọt',
    defaultPoints: 2,
    iconUrl: 'https://img.icons8.com/color/96/000000/candy.png',
  },
  {
    id: 'reward-template-19',
    name: 'Đi đến sân chơi',
    defaultPoints: 10,
    iconUrl: 'https://img.icons8.com/color/96/000000/playground.png',
  },
  {
    id: 'reward-template-20',
    name: 'Đi đến rạp chiếu phim',
    defaultPoints: 30,
    iconUrl: 'https://img.icons8.com/color/96/000000/3d-glasses.png',
  },
  {
    id: 'reward-template-21',
    name: 'Đi đến công viên',
    defaultPoints: 15,
    iconUrl: 'https://img.icons8.com/color/96/000000/carousel.png',
  },
  {
    id: 'reward-template-22',
    name: 'Đi đến sở thú',
    defaultPoints: 40,
    iconUrl: 'https://img.icons8.com/color/96/000000/zoo.png',
  },
  {
    id: 'reward-template-23',
    name: 'Mua một nhạc cụ',
    defaultPoints: 200,
    iconUrl: 'https://img.icons8.com/color/96/000000/guitar.png',
  },
  {
    id: 'reward-template-24',
    name: 'Mua một chiếc xe đạp',
    defaultPoints: 250,
    iconUrl: 'https://img.icons8.com/color/96/000000/bicycle.png',
  },
];
