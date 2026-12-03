import { Test, TestingModule } from '@nestjs/testing';
import { LedgerController } from './ledger.controller';
import { LedgerService } from './ledger.service';
import {
  ManualTransactionDto,
  TransactionHistoryQueryDto,
} from './dto/ledger.dto';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

describe('LedgerController', () => {
  let controller: LedgerController;
  let service: LedgerService;

  const mockLedgerService = {
    createManualTransaction: jest.fn(),
    getHistory: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [LedgerController],
      providers: [{ provide: LedgerService, useValue: mockLedgerService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<LedgerController>(LedgerController);
    service = module.get<LedgerService>(LedgerService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createManualTransaction', () => {
    it('should call ledgerService.createManualTransaction with correctly mapped params', async () => {
      const mockReq = { user: { familyId: 'family-1' } };
      const mockDto: ManualTransactionDto = {
        childId: 'kid-1',
        type: 'EARN',
        amount: 10,
        description: 'Test manual earn',
      };

      const expectedResult = { transaction: { id: 'tx-1' } };
      mockLedgerService.createManualTransaction.mockResolvedValueOnce(
        expectedResult,
      );

      const result = await controller.createManualTransaction(mockReq, mockDto);

      expect(service.createManualTransaction).toHaveBeenCalledWith(
        mockReq.user.familyId,
        mockDto.childId,
        mockDto.type,
        mockDto.amount,
        mockDto.description,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('getHistory', () => {
    it.each([undefined, 'SPEND'] as const)(
      'should forward pagination and type %s',
      async (type) => {
        const mockReq = { user: { familyId: 'family-1' } };
        const childId = 'kid-1';
        const mockQuery: TransactionHistoryQueryDto = {
          page: 2,
          limit: 15,
          type,
        };

        const expectedResult = { data: [], meta: {} };
        mockLedgerService.getHistory.mockResolvedValueOnce(expectedResult);

        const result = await controller.getHistory(mockReq, childId, mockQuery);

        expect(service.getHistory).toHaveBeenCalledWith(
          mockReq.user.familyId,
          childId,
          mockQuery.page,
          mockQuery.limit,
          type,
        );
        expect(result).toEqual(expectedResult);
      },
    );
  });
});
