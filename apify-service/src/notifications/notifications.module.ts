import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';

import { NotificationService } from './notification.service';

@Module({
  imports: [DatabaseModule],
  controllers: [],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationsModule {}
