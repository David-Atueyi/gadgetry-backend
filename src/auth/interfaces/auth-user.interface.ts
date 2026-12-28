import type { Role } from '../../users/entities/user.entity.js';

export interface AuthUser {
  id: string;
  role: Role;
}
