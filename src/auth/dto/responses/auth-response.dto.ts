import { ApiProperty } from '@nestjs/swagger';
import { ROLES, type Role } from '../../../users/entities/user.entity.js';

export class AuthUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '112233445566778899' })
  googleId: string;

  @ApiProperty({ example: 'alex@example.com' })
  email: string;

  @ApiProperty({ example: 'Alex Rivera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: '+2348012345678' })
  phone: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'https://lh3.googleusercontent.com/a/avatar' })
  picture: string | null;

  @ApiProperty({ enum: ROLES, example: 'customer' })
  role: Role;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class GoogleLoginResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ type: () => AuthUserResponseDto })
  user: AuthUserResponseDto;
}

