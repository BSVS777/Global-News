import type { Config } from '../config/env';

/** Roles a visitor may pick when registering; `admin` is seeded and never self-assignable. */
export const ASSIGNABLE_ROLES = ['client', 'advertiser'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];
export type RoleName = AssignableRole | 'admin';
export type PlanName = 'free' | 'standard' | 'premium';

/** Authenticated user as exposed to controllers and views (never carries the password hash). */
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: RoleName;
  planId: number;
  plan: PlanName;
}

/** Internal shape used only for credential checks. */
export interface UserWithSecret extends AuthUser {
  passwordHash: string;
}

export interface Plan {
  id: number;
  name: PlanName;
  priceUsd: number;
  description: string | null;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: AssignableRole;
  planId: number;
}

/** The slice of the environment configuration the auth layer depends on. */
export type AuthConfig = Pick<Config, 'jwtSecret' | 'jwtExpiresIn' | 'nodeEnv'>;
