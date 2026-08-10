/**
 * 附件模块（附件识别 + 下载 worker）
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AttachmentService } from './attachment.service';

@Module({
  imports: [DatabaseModule],
  providers: [AttachmentService],
  exports: [AttachmentService],
})
export class AttachmentModule {}
