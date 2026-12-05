import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Create user (scaffold)', description: 'Public scaffold endpoint.' })
  @ApiResponse({ status: 201, description: 'Scaffold response' })
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Get()
  @ApiOperation({ summary: 'List users (scaffold)', description: 'Public scaffold endpoint.' })
  @ApiResponse({ status: 200, description: 'Scaffold response' })
  findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID (scaffold)', description: 'Public scaffold endpoint.' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Scaffold response' })
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update user by ID (scaffold)', description: 'Public scaffold endpoint.' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Scaffold response' })
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.usersService.update(+id, updateUserDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete user by ID (scaffold)', description: 'Public scaffold endpoint.' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 200, description: 'Scaffold response' })
  remove(@Param('id') id: string) {
    return this.usersService.remove(+id);
  }
}
