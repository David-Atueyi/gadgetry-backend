import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';

export function ApiWrappedResponse<TModel extends Type<unknown>>(
  model?: TModel,
  options?: { status?: number; isArray?: boolean; description?: string },
) {
  const status = options?.status ?? 200;
  const isArray = options?.isArray ?? false;

  if (!model) {
    return applyDecorators(
      ApiResponse({
        status,
        description: options?.description,
        schema: {
          type: 'object',
          properties: {
            statusCode: { type: 'number', example: status },
            message: { type: 'string', example: 'Successful' },
          },
          required: ['statusCode', 'message'],
        },
      }),
    );
  }

  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description: options?.description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: status },
          message: { type: 'string', example: 'Successful' },
          data: isArray
            ? { type: 'array', items: { $ref: getSchemaPath(model) } }
            : { $ref: getSchemaPath(model) },
        },
        required: ['statusCode', 'message', 'data'],
      },
    }),
  );
}

export function ApiPaginatedResponse<TModel extends Type<unknown>>(
  model: TModel,
  options?: {
    status?: number;
    description?: string;
    includeTotalPages?: boolean;
  },
) {
  const status = options?.status ?? 200;
  const includeTotalPages = options?.includeTotalPages ?? true;

  const dataProperties: Record<string, object> = {
    data: { type: 'array', items: { $ref: getSchemaPath(model) } },
    total: { type: 'number', example: 42 },
    page: { type: 'number', example: 1 },
    limit: { type: 'number', example: 20 },
  };
  const requiredDataFields = ['data', 'total', 'page', 'limit'];

  if (includeTotalPages) {
    dataProperties.totalPages = { type: 'number', example: 3 };
    requiredDataFields.push('totalPages');
  }

  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description: options?.description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: status },
          message: { type: 'string', example: 'Successful' },
          data: {
            type: 'object',
            properties: dataProperties,
            required: requiredDataFields,
          },
        },
        required: ['statusCode', 'message', 'data'],
      },
    }),
  );
}

