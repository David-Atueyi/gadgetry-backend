import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class GoogleLoginDto {
  @ApiProperty({
    description: 'Google OAuth2 ID token',
    example: 'eyJhbGciOiJSUzI1NiIsImtpZCI6Ij...',
  })
  @IsString()
  @IsNotEmpty()
  idToken: string;

  @ApiPropertyOptional({
    description: 'Google access token with user.phonenumbers.read scope',
  })
  @IsOptional()
  @IsString()
  accessToken?: string;
}
