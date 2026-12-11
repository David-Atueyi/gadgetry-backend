import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { User } from "./entities/user.entity.js";
import { UpdateUserDto } from "./dto/update-user.dto.js";

// users.service.ts
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async updateProfile(id: string, dto: UpdateUserDto) {
    if (dto.phone !== undefined) {
      await this.users.update(id, { phone: dto.phone });
    }
    return this.users.findOneByOrFail({ id });
  }
}
