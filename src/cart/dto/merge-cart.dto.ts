import { ArrayMaxSize, IsArray, ValidateNested } from "class-validator";
import { AddCartItemDto } from "./add-cart.dto.js";
import { Type } from "class-transformer";

export class MergeCartDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AddCartItemDto)
  items: AddCartItemDto[];
}
