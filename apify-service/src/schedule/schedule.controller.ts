/**
 * 调度控制器
 *
 * 前缀: api
 */
import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
  UseGuards, Logger, NotFoundException,
  DefaultValuePipe, ParseIntPipe,
} from '@nestjs/common';
import { ScheduleService } from './schedule.service';
import { AuthUser } from '../actor/actor.service';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';
import { User } from '../common/decorators/user.decorator';

@Controller('schedules')
export class ScheduleController {
  private readonly logger = new Logger(ScheduleController.name);

  constructor(private readonly svc: ScheduleService) {}

  /** GET /api/schedule — 调度列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('schedules:read')
  async list(@Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number, @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number) {
    const offset = (page! - 1) * pageSize!;
    const [items, total] = await Promise.all([
      this.svc.getScheduleList({ offset, limit: pageSize }),
      this.svc.getScheduleCount(),
    ]);
    return { items, total, page, pageSize };
  }

  /** POST /api/schedule — 创建调度 */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('schedules:write')
  async create(@User() user: AuthUser, @Body() body: CreateScheduleDto) {
    return this.svc.createSchedule({ ...body, createdBy: user.userId });
  }

  /** GET /api/schedule/:id — 调度详情 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('schedules:read')
  async getById(@Param('id') id: string) {
    const schedule = await this.svc.getScheduleById(id);
    if (!schedule) throw new NotFoundException('调度不存在');
    return schedule;
  }

  /** PUT /api/schedule/:id — 更新调度 */
  @Put(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('schedules:write')
  async update(@Param('id') id: string, @Body() body: UpdateScheduleDto) {
    const schedule = await this.svc.updateSchedule(id, body);
    if (!schedule) throw new NotFoundException('调度不存在');
    return schedule;
  }

  /** DELETE /api/schedule/:id — 删除调度 */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('schedules:write')
  async delete(@Param('id') id: string) {
    await this.svc.deleteSchedule(id);
    return null;
  }
}
