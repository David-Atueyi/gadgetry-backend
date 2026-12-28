import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from './interfaces/auth-user.interface.js';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiWrappedResponse } from '../utils/swagger-response.decorator.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
import {
  AuthUserResponseDto,
  GoogleLoginResponseDto,
} from './dto/responses/auth-response.dto.js';
import { SetRoleDto } from './dto/set-role.dto.js';
import * as jwtAuthGuard from './guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from './guard/roles.guard.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('google')
  @ApiOperation({
    summary: '[Public] Sign in with a Google ID token',
    description: 'Public. Verifies the Google ID token and returns a JWT.',
  })
  @ApiWrappedResponse(GoogleLoginResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({
    status: 401,
    description: 'Invalid Google token or Google account email not verified',
  })
  google(@Body() dto: GoogleLoginDto) {
    return this.auth.loginWithGoogle(dto.idToken, dto.accessToken);
  }

  @Patch('users/:id/role')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Update a user role',
    description: 'Admin only.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'User ID' })
  @ApiWrappedResponse()
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  @ApiResponse({ status: 404, description: 'User not found' })
  setRole(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRoleDto) {
    return this.auth.setRole(id, dto.role);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  @ApiOperation({
    summary: '[Authenticated] Get current authenticated user profile',
    description: 'Authenticated users only.',
  })
  @ApiWrappedResponse(AuthUserResponseDto)
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Not Found' })
  async me(@CurrentUser() u: AuthUser) {
    const user = await this.auth.findById(u.id);
    if (!user) throw new NotFoundException();
    return user;
  }
}
