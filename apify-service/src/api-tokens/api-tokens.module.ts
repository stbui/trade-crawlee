import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';

import { ApiTokenService } from './api-token.service';

@Module({
  imports: [DatabaseModule],
  controllers: [],
  providers: [ApiTokenService],
  exports: [ApiTokenService],
})
export class ApiTokensModule {}
