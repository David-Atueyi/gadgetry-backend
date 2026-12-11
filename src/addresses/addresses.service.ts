import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Address } from "./entities/address.entity.js";
import { DataSource, Repository } from "typeorm";
import { CreateAddressDto } from "./dto/create-address.dto.js";
import { UpdateAddressDto } from "./dto/update-address.dto.js";
import { User } from "../users/entities/user.entity.js";

const MAX_ADDRESSES = 5;

@Injectable()
export class AddressesService {
  constructor(
    @InjectRepository(Address) private readonly addresses: Repository<Address>,
    private readonly ds: DataSource,
  ) {}

  list(userId: string) {
    return this.addresses.find({
      where: { userId },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  create(userId: string, dto: CreateAddressDto) {
    return this.ds.transaction(async (m) => {
      await m
        .getRepository(User)
        .createQueryBuilder('u')
        .setLock('pessimistic_write')
        .where('u.id = :userId', { userId })
        .getOne();

      const repo = m.getRepository(Address);
      const count = await repo.count({ where: { userId } });
      if (count >= MAX_ADDRESSES)
        throw new ConflictException(
          `You can save up to ${MAX_ADDRESSES} addresses`,
        );

      const isDefault = dto.isDefault === true || count === 0;
      if (isDefault) await repo.update({ userId }, { isDefault: false });
      return repo.save(repo.create({ ...dto, userId, isDefault }));
    });
  }

  async update(userId: string, id: string, dto: UpdateAddressDto) {
    const address = await this.addresses.findOne({ where: { id, userId } });
    if (!address) throw new NotFoundException('Address not found');

    const { isDefault, ...rest } = dto;
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined) (address as any)[key] = value;
    }
    if (isDefault === true && !address.isDefault) {
      await this.addresses.update({ userId }, { isDefault: false });
      address.isDefault = true;
    }
    return this.addresses.save(address);
  }

  async remove(userId: string, id: string) {
    const address = await this.addresses.findOne({ where: { id, userId } });
    if (!address) throw new NotFoundException('Address not found');
    await this.addresses.remove(address);

    if (address.isDefault) {
      const next = await this.addresses.findOne({
        where: { userId },
        order: { createdAt: 'DESC' },
      });
      if (next) await this.addresses.update(next.id, { isDefault: true });
    }
  }
}
