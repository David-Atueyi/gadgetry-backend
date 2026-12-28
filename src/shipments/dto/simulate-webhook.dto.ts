import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';
import { SIMULATOR_STATUSES } from '../shipbubble-simulator.service.js';

export class SimulateWebhookDto {
  @ApiProperty({
    description: 'ShipBubble simulator status code to trigger',
    enum: [...SIMULATOR_STATUSES],
    example: 'in_transit',
  })
  @IsString()
  @IsIn([...SIMULATOR_STATUSES])
  status_code: string;
}
