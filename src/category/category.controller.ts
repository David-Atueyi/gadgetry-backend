import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guard/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/guard/roles.guard.js';
import { ApiWrappedResponse } from '../utils/swagger-response.decorator.js';
import { CategoryService } from './category.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { CategoryResponseDto } from './dto/responses/category-response.dto.js';

@ApiTags('Categories')
@Controller('categories')
export class CategoryController {
  constructor(private readonly service: CategoryService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: '[Admin] Create a category or subcategory',
    description: 'Admin only. Maximum 2 levels of categories are allowed.',
  })
  @ApiWrappedResponse(CategoryResponseDto, { status: 201 })
  @ApiResponse({
    status: 400,
    description: 'Validation failed or Only 2 levels of categories are allowed',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden resource' })
  @ApiResponse({ status: 404, description: 'Category {parentId} not found' })
  create(@Body() dto: CreateCategoryDto) {
    return this.service.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: '[Public] List top-level categories with their children',
    description: 'Public.',
  })
  @ApiWrappedResponse(CategoryResponseDto, { isArray: true })
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @ApiOperation({
    summary: '[Public] Get category details with parent and children',
    description: 'Public.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Category ID' })
  @ApiWrappedResponse(CategoryResponseDto)
  @ApiResponse({ status: 400, description: 'Validation failed (uuid is expected)' })
  @ApiResponse({ status: 404, description: 'Category {id} not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }
}