import { IsIn } from 'class-validator';

export class SetRoleDto {
  @IsIn(['customer', 'seller'])
  role: 'customer' | 'seller';
}
