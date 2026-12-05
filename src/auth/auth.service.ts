import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { Repository } from 'typeorm';
import { Role, User } from '../users/entities/user.entity.js';
import config from '../config/keys.js';

const clientIds = config.googleClientIds;
const admins = config.adminEmails;

@Injectable()
export class AuthService {
  private readonly google = new OAuth2Client();

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  async loginWithGoogle(idToken: string) {
    let payload;
    try {
      const ticket = await this.google.verifyIdToken({
        idToken,
        audience: clientIds,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google token');
    }
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      throw new UnauthorizedException('Google account email not verified');
    }

    let user = await this.users.findOne({ where: { googleId: payload.sub } });
    if (!user) {
      user = this.users.create({
        googleId: payload.sub,
        email: payload.email,
        name: payload.name ?? payload.email,
        picture: payload.picture ?? null,
        role: admins.includes(payload.email.toLowerCase())
          ? 'admin'
          : 'customer',
      });
    } else {
      user.name = payload.name ?? user.name;
      user.picture = payload.picture ?? user.picture;
    }
    await this.users.save(user);

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
    });
    return { accessToken, user };
  }

  async setRole(id: string, role: Role) {
    const r = await this.users.update(id, { role });
    if (!r.affected) throw new NotFoundException('User not found');
  }

  findById(id: string) {
    return this.users.findOne({ where: { id } });
  }
}
