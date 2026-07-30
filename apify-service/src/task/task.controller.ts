/**
 * 任务控制器
 *
 * 前缀: api
 */
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Logger,
  BadRequestException,
  NotFoundException,
  DefaultValuePipe,
  ParseIntPipe,
} from '@nestjs/common';
import { TaskService } from './task.service';
import { RunService } from '../run/run.service';
import { AuthUser } from '../actor/actor.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/guards/permissions.decorator';
import { User } from '../common/decorators/user.decorator';

@Controller('tasks')
export class TaskController {
  private readonly logger = new Logger(TaskController.name);

  constructor(
    private readonly taskService: TaskService,
    private readonly runService: RunService,
  ) {}

  /** GET /api/task — Task 列表 */
  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async list(
    @Query('actorId') actorId?: string,
    @Query('search') search?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('pageSize', new DefaultValuePipe(50), ParseIntPipe) pageSize?: number,
  ) {
    const offset = (page! - 1) * pageSize!;
    const [items, total] = await Promise.all([
      this.taskService.getTaskList({ actorId, search, offset, limit: pageSize }),
      this.taskService.getTaskCount(),
    ]);
    return { items, total, page, pageSize };
  }

  /** POST /api/task — 创建 Task */
  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async create(@User() user: AuthUser, @Body() body: CreateTaskDto) {
    if (!body.name || !body.actorId) {
      throw new BadRequestException('缺少必填字段: name, actorId');
    }
    return this.taskService.createTask({ ...body, createdBy: user.userId });
  }

  /** GET /api/task/:id — Task 详情 */
  @Get(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:read')
  async getById(@User() user: AuthUser, @Param('id') id: string) {
    const task = await this.taskService.getTaskById(id, {
      userId: user.userId,
      role: user.role,
    });
    if (!task) throw new NotFoundException('Task 不存在');
    return task;
  }

  /** PUT /api/task/:id — 更新 Task */
  @Put(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async update(
    @User() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateTaskDto,
  ) {
    const task = await this.taskService.updateTask(id, body, {
      userId: user.userId,
      role: user.role,
    });
    if (!task) throw new NotFoundException('Task 不存在');
    return task;
  }

  /** DELETE /api/task/:id — 删除 Task */
  @Delete(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:write')
  async delete(@User() user: AuthUser, @Param('id') id: string) {
    const ok = await this.taskService.deleteTask(id, {
      userId: user.userId,
      role: user.role,
    });
    if (!ok) throw new NotFoundException('Task 不存在');
    return null;
  }

  /** POST /api/task/:id/run — 执行 Task */
  @Post(':id/run')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('actors:run')
  async run(@User() user: AuthUser, @Param('id') id: string) {
    const task = await this.taskService.getTaskById(id, {
      userId: user.userId,
      role: user.role,
    });
    if (!task) throw new NotFoundException('Task 不存在');

    const runId = await this.runService.executeActor(
      (task as any).actorId,
      (task as any).input,
      'manual',
      user.userId,
    );
    await this.taskService.incrementTaskRunCount(id);
    return { runId };
  }
}
