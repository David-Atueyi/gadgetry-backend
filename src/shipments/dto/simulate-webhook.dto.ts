import { IsIn, IsString } from 'class-validator';
import { SIMULATOR_STATUSES } from '../shipbubble-simulator.service.js';

export class SimulateWebhookDto {
  @IsString()
  @IsIn([...SIMULATOR_STATUSES])
  status_code: string;
}
