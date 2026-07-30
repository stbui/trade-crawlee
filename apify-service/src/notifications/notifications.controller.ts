/**
 * 通知偏好控制器
 *
 * 前缀: api/notification-preferences
 */
import { Controller, Get, Put, Body, UseGuards } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { User, AuthUser } from '../common/decorators/user.decorator';

@Controller('notification-preferences')
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  /** GET /api/notification-preferences — 获取通知偏好 */
  @Get()
  @UseGuards(JwtAuthGuard)
  async get(@User() user: AuthUser) {
    return this.notificationService.getNotificationPreferences(user.userId);
  }

  /** PUT /api/notification-preferences — 更新通知偏好 */
  @Put()
  @UseGuards(JwtAuthGuard)
  async update(@User() user: AuthUser, @Body() body: Record<string, boolean>) {
    return this.notificationService.updateNotificationPreferences(user.userId, body);
  }
}
