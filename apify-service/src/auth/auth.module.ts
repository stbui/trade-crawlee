import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';

import { AuthService } from './auth.service';

@Module({
  imports: [DatabaseModule],
  controllers: [],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
