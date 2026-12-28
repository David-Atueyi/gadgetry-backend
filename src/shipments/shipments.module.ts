import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShipbubbleService } from './shipbubble.service.js';
import { ReturnShipmentService } from './return-shipment.service.js';
import { ShipbubbleSimulatorService } from './shipbubble-simulator.service.js';
import { ShipbubbleSimulatorController } from './shipbubble-simulator.controller.js';
import { Shipment } from './entities/shipment.entity.js';
import { SellerApplication } from '../sellers/entities/seller.entity.js';
import { ReturnRequest } from '../returns/entities/return-request.entity.js';
import { Order } from '../orders/entities/order.entity.js';
import { OrderItem } from '../orders/entities/order-item.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Shipment, SellerApplication, ReturnRequest, Order, OrderItem]),
  ],
  controllers: [ShipbubbleSimulatorController],
  providers: [ShipbubbleService, ReturnShipmentService, ShipbubbleSimulatorService],
  exports: [ShipbubbleService, ReturnShipmentService, ShipbubbleSimulatorService],
})
export class ShipmentsModule {}
