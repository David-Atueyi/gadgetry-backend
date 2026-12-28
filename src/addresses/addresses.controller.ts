import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from "@nestjs/common";
import type { AuthUser } from '../auth/interfaces/auth-user.interface.js';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";
import * as jwtAuthGuard from "../auth/guard/jwt-auth.guard.js";
import { AddressesService } from "./addresses.service.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { CreateAddressDto } from "./dto/create-address.dto.js";
import { UpdateAddressDto } from "./dto/update-address.dto.js";
import { ApiWrappedResponse } from "../utils/swagger-response.decorator.js";
import { AddressResponseDto } from "./dto/responses/address-response.dto.js";

@ApiTags('Addresses')
@ApiBearerAuth()
@UseGuards(jwtAuthGuard.JwtAuthGuard)
@Controller('users/me/addresses')
export class AddressesController {
  constructor(private readonly service: AddressesService) {}

  @Get()
  @ApiOperation({
    summary: '[Authenticated] List my saved addresses',
    description: 'Authenticated users only. Returns addresses ordered by default first, then newest.',
  })
  @ApiWrappedResponse(AddressResponseDto, { isArray: true })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  list(@CurrentUser() u: AuthUser) {
    return this.service.list(u.id);
  }

  @Post()
  @ApiOperation({
    summary: '[Authenticated] Create a saved address',
    description: 'Authenticated users only. Maximum 5 addresses per user. The first address becomes default automatically.',
  })
  @ApiWrappedResponse(AddressResponseDto, { status: 201 })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 409, description: 'You can save up to 5 addresses' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateAddressDto) {
    return this.service.create(u.id, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: '[Authenticated] Update a saved address',
    description: 'Authenticated users only (own address). Setting isDefault to true unsets other defaults.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Address ID' })
  @ApiWrappedResponse(AddressResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Address not found' })
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.service.update(u.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: '[Authenticated] Delete a saved address',
    description: 'Authenticated users only (own address). If the default address is deleted, the newest remaining address becomes default.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Address ID' })
  @ApiResponse({ status: 204, description: 'Address deleted' })
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Address not found' })
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(u.id, id);
  }
}
