// Persistence fixture for unrelated service tests; achievement rules have dedicated tests.
export function achievementPersistenceFixture() {
  return {
    achievementContribution: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      aggregate: jest.fn().mockResolvedValue({
        _sum: {
          completed: 0,
          morning: 0,
          evening: 0,
          earned: 0,
          purchases: 0,
        },
        _max: { balance: 0 },
      }),
    },
    achievementNotice: { create: jest.fn().mockResolvedValue({}) },
    achievement: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
}
