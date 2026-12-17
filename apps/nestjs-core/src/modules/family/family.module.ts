import { Module } from '@nestjs/common';
import { FamilyController } from './family.controller';
import { FamilyService } from './family.service';
import { ChatModule } from '../chat/chat.module';
import { ProfileDeletionCleanupService } from './profile-deletion-cleanup.service';

@Module({
  imports: [ChatModule],
  controllers: [FamilyController],
  providers: [FamilyService, ProfileDeletionCleanupService],
})
export class FamilyModule {}
