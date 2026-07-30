/**
 * 书签控制器
 *
 * 前缀: api/bookmarks
 */
import { Controller, Get, Post, Delete, Param, Body, UseGuards, Logger, BadRequestException } from '@nestjs/common';
import { BookmarkService } from './bookmark.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { User, AuthUser } from '../common/decorators/user.decorator';

@Controller('bookmarks')
export class BookmarksController {
  private readonly logger = new Logger(BookmarksController.name);

  constructor(private readonly bookmarkService: BookmarkService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async list(@User() user: AuthUser) {
    const [items, total] = await Promise.all([
      this.bookmarkService.getBookmarks(user.userId),
      this.bookmarkService.getBookmarkCount(user.userId),
    ]);
    return { items, total };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async add(@User() user: AuthUser, @Body() body: { actorId: string }) {
    if (!body.actorId) throw new BadRequestException('缺少 actorId');
    await this.bookmarkService.addBookmark(user.userId, body.actorId);
    return null;
  }

  @Delete(':actorId')
  @UseGuards(JwtAuthGuard)
  async remove(@User() user: AuthUser, @Param('actorId') actorId: string) {
    if (!actorId) throw new BadRequestException('缺少 actorId');
    await this.bookmarkService.removeBookmark(user.userId, actorId);
    return null;
  }
}
