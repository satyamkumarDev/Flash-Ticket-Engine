import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Event, Seat } from '@app/common';
import { InventoryServiceController } from './inventory-service.controller.js';
import { InventoryServiceService } from './inventory-service.service.js';

describe('InventoryServiceController', () => {
  let inventoryServiceController: InventoryServiceController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [InventoryServiceController],
      providers: [
        InventoryServiceService,
        { provide: getRepositoryToken(Event), useValue: {} },
        { provide: getRepositoryToken(Seat), useValue: {} },
      ],
    }).compile();

    inventoryServiceController = app.get<InventoryServiceController>(InventoryServiceController);
  });

  describe('root', () => {
    it('should be defined', () => {
      expect(inventoryServiceController).toBeDefined();
    });
  });
});
