import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';

import { BookmarkService } from './bookmark.service';

@Module({
  imports: [DatabaseModule],
  controllers: [],
  providers: [BookmarkService],
  exports: [BookmarkService],
})
export class BookmarksModule {}
