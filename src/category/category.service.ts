import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Category } from "./entities/category.entity.js";
import { CreateCategoryDto } from "./dto/create-category.dto.js";
import { IsNull, Repository } from "typeorm";

@Injectable()
export class CategoryService {
  constructor(
    @InjectRepository(Category) private category: Repository<Category>,
  ) {}

  async create(dto: CreateCategoryDto): Promise<Category> {
    const { parentId, ...rest } = dto;
    let parent: Category | null = null;

    if (parentId) {
      parent = await this.category.findOne({
        where: { id: parentId },
        relations: { parent: true },
      });
      if (!parent)
        throw new NotFoundException(`Category ${parentId} not found`);
      if (parent.parent)
        throw new BadRequestException(
          'Only 2 levels of categories are allowed',
        );
    }

    return this.category.save(this.category.create({ ...rest, parent }));
  }

  findAll() {
    return this.category.find({
      where: { parent: IsNull() },
      relations: { children: true },
    });
  }

  async findOne(id: string) {
    const category = await this.category.findOne({
      where: { id },
      relations: { children: true, parent: true },
    });
    if (!category) throw new NotFoundException(`Category ${id} not found`);
    
    return category;
  }
}
