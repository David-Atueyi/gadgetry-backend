import type { Role } from '../../users/entities/user.entity.js';

export interface NotifyInput {
  type: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}
