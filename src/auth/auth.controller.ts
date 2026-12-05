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
import { AuthService } from './auth.service.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
import * as jwtAuthGuard from './guard/jwt-auth.guard.js';
import { CurrentUser } from './current-user.decorator.js';
import { Roles, RolesGuard } from './guard/roles.guard.js';
import { SetRoleDto } from './dto/set-role.dto.js';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('google')
  google(@Body() dto: GoogleLoginDto) {
    return this.auth.loginWithGoogle(dto.idToken);
  }

  @Patch('users/:id/role')
  @UseGuards(jwtAuthGuard.JwtAuthGuard, RolesGuard)
  @Roles('admin')
  setRole(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRoleDto) {
    return this.auth.setRole(id, dto.role);
  }

  @Get('me')
  @UseGuards(jwtAuthGuard.JwtAuthGuard)
  async me(@CurrentUser() u: jwtAuthGuard.AuthUser) {
    const user = await this.auth.findById(u.id);
    if (!user) throw new NotFoundException();
    return user;
  }
}
