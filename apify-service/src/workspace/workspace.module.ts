import { Module } from '@nestjs/common';

import { WorkspaceService } from './workspace.service';

@Module({
  controllers: [],
  providers: [WorkspaceService],
  exports: [WorkspaceService],
})
export class WorkspaceModule {}
