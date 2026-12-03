import { Module } from '@nestjs/common';
import { PetStreakController } from './pet-streak.controller';
import { PetStreakService } from './pet-streak.service';

@Module({
  controllers: [PetStreakController],
  providers: [PetStreakService],
})
export class PetStreakModule {}
