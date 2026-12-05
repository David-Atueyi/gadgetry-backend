import { IsIn, IsString, IsUUID } from 'class-validator';

export class CreateEventDto {
  @IsUUID() productId: string;

  @IsIn(['view', 'cart', 'purchase']) 
  type: 'view' | 'cart' | 'purchase';
}
