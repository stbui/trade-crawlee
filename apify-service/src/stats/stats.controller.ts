/**
 * 统计面板控制器
 *
 * 前缀: api
 */
import { Controller, Get, Query, UseGuards, Logger } from '@nestjs/common';
import { RunService } from '../run/run.service';
import { ScheduleService } from '../schedule/schedule.service';
import { BillingService } from '../billing/billing.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { User, AuthUser } from '../common/decorators/user.decorator';

@Controller('stats')
export class StatsController {
  private readonly logger = new Logger(StatsController.name);

  constructor(
    private readonly runService: RunService,
    private readonly scheduleService: ScheduleService,
    private readonly billingService: BillingService,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async stats() {
    const apifyStats = await this.runService.getApifyStats();
    return { ...apifyStats, schedulerRunning: this.scheduleService.isSchedulerRunning() };
  }

  @Get('daily-runs')
  @UseGuards(JwtAuthGuard)
  async dailyRuns(@Query('days') days?: number) { return this.runService.getDailyRunStats(days ?? 14); }

  @Get('billing')
  @UseGuards(JwtAuthGuard)
  async billing(@User() user: AuthUser) { return this.billingService.getBilling(user.userId); }
}
