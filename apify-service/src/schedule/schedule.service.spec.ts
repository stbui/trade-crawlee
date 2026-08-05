import { Test, TestingModule } from '@nestjs/testing';
import { ScheduleService } from './schedule.service';
import { DatabaseService } from '../database/database.service';
import { RunService } from '../run/run.service';
import { DatasetService } from '../datasets/datasets.service';

describe('ScheduleService', () => {
  let service: ScheduleService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScheduleService,
        { provide: DatabaseService, useValue: { getDb: jest.fn(), getRawClient: jest.fn() } },
        { provide: RunService, useValue: { executeActor: jest.fn(), executeCrawlerRun: jest.fn() } },
        { provide: DatasetService, useValue: { getDatasetStats: jest.fn() } },
      ],
    }).compile();

    service = module.get<ScheduleService>(ScheduleService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
