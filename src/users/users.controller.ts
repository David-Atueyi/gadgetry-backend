import { Body, Controller, Patch, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import * as jwtAuthGuard from "../auth/guard/jwt-auth.guard.js";
import type { AuthUser } from "../auth/interfaces/auth-user.interface.js";
import { UsersService } from "./users.service.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { UpdateUserDto } from "./dto/update-user.dto.js";
import { ApiWrappedResponse } from "../utils/swagger-response.decorator.js";
import { AuthUserResponseDto } from "../auth/dto/responses/auth-response.dto.js";

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(jwtAuthGuard.JwtAuthGuard)
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Patch()
  @ApiOperation({
    summary: '[Authenticated] Update my phone number',
    description: 'Authenticated users only. Only the phone number can be updated.',
  })
  @ApiWrappedResponse(AuthUserResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  update(@CurrentUser() u: AuthUser, @Body() dto: UpdateUserDto) {
    return this.users.updateProfile(u.id, dto);
  }
}
