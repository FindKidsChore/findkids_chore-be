import { Test, TestingModule } from '@nestjs/testing';
import { ChildStatisticsController } from './child-statistics.controller';
import { ChildStatisticsService } from './child-statistics.service';
import { ChildStatisticsQuerySchema } from '@findkids/ts-types';
import { Role } from '@prisma/client';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';

describe('ChildStatisticsController', () => {
  let controller: ChildStatisticsController;
  const getSummary = jest.fn();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ChildStatisticsController],
      providers: [
        { provide: ChildStatisticsService, useValue: { getSummary } },
      ],
    }).compile();

    controller = module.get(ChildStatisticsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('limits child statistics to parents and forwards the session family', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, controller.getChildStatistics),
    ).toEqual([Role.PARENT]);
    const range = { from: '2026-11-01', to: '2026-12-03' };
    controller.getChildStatistics(
      { user: { familyId: 'family' } },
      'kid',
      range,
    );
    expect(getSummary).toHaveBeenCalledWith('family', 'kid', range);
  });

  it('validates actual calendar dates and inclusive range size', () => {
    expect(
      ChildStatisticsQuerySchema.safeParse({
        from: '2024-01-01',
        to: '2024-12-31',
      }).success,
    ).toBe(true);
    expect(
      ChildStatisticsQuerySchema.safeParse({
        from: '2024-01-01',
        to: '2025-01-01',
      }).success,
    ).toBe(false);
    expect(
      ChildStatisticsQuerySchema.safeParse({
        from: '2026-02-30',
        to: '2026-03-01',
      }).success,
    ).toBe(false);
    expect(
      ChildStatisticsQuerySchema.safeParse({
        from: '2026-03-02',
        to: '2026-03-01',
      }).success,
    ).toBe(false);
  });
});
