import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ApiTokensController } from './api-tokens.controller';
import { ApiTokenService } from './api-token.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ApiTokensController],
  providers: [ApiTokenService],
})
export class ApiTokensModule {}
