import { Test, TestingModule } from '@nestjs/testing';
import { WebhookService } from './webhook.service';
import { DatabaseService } from '../database/database.service';

describe('WebhookService', () => {
  let service: WebhookService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WebhookService,
        { provide: DatabaseService, useValue: { getDb: jest.fn(), getRawClient: jest.fn() } },
      ],
    }).compile();

    service = module.get<WebhookService>(WebhookService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
