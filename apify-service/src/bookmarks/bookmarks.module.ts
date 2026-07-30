import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { BookmarksController } from './bookmarks.controller';
import { BookmarkService } from './bookmark.service';

@Module({
  imports: [DatabaseModule],
  controllers: [BookmarksController],
  providers: [BookmarkService],
  exports: [BookmarkService],
})
export class BookmarksModule {}
