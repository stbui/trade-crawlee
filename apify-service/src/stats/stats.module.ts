import { Module } from '@nestjs/common';
import { RunModule } from '../run/run.module';
import { ScheduleModule } from '../schedule/schedule.module';
import { BillingModule } from '../billing/billing.module';


@Module({
  imports: [RunModule, ScheduleModule, BillingModule],
  controllers: [],
})
export class StatsModule {}
