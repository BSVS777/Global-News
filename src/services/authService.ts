import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Pool } from 'pg';
import { BadRequestError, ConflictError, UnauthorizedError } from '../errors/AppError';
import { findPlanById } from '../models/planModel';
import { createUser, findUserByEmail, findUserById } from '../models/userModel';
import { ASSIGNABLE_ROLES, type AuthConfig, type AuthUser, type RegisterInput } from '../types/auth';

const BCRYPT_COST = 10;
const PG_UNIQUE_VIOLATION = '23505';

// One generic message for both failure modes so the response never reveals which emails exist.
export const INVALID_CREDENTIALS = 'Credenciales inválidas';
export const EMAIL_TAKEN = 'El correo ya está registrado';

export interface AuthService {
  register(input: RegisterInput): Promise<AuthUser>;
  login(email: string, password: string): Promise<{ user: AuthUser; token: string }>;
  issueToken(userId: number): string;
  /** Returns the user id, or null for any invalid, tampered or expired token. */
  verifyToken(token: string): number | null;
  findUser(id: number): Promise<AuthUser | null>;
}

function hasUniqueViolationCode(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === PG_UNIQUE_VIOLATION;
}

export function createAuthService(pool: Pool, config: AuthConfig): AuthService {
  // Hash of a throwaway password: compared when the email is unknown so both login
  // failures cost one bcrypt round and cannot be told apart by response time.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = (): Promise<string> => (dummyHash ??= bcrypt.hash('not-a-real-password', BCRYPT_COST));

  function issueToken(userId: number): string {
    // `expiresIn` is validated as a string by the env schema; the cast only narrows it for the jwt typings.
    const options: SignOptions = { expiresIn: config.jwtExpiresIn as SignOptions['expiresIn'], algorithm: 'HS256' };
    return jwt.sign({ sub: String(userId) }, config.jwtSecret, options);
  }

  function verifyToken(token: string): number | null {
    try {
      // Pinning the algorithm blocks "alg: none" and algorithm-confusion tokens.
      const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      if (typeof payload === 'string' || typeof payload.sub !== 'string') return null;
      const id = Number(payload.sub);
      return Number.isInteger(id) && id > 0 ? id : null;
    } catch {
      return null;
    }
  }

  async function register(input: RegisterInput): Promise<AuthUser> {
    // Defense in depth: the validator already restricts roles, but the service must not
    // trust its caller with privilege assignment.
    if (!ASSIGNABLE_ROLES.includes(input.role)) throw new BadRequestError('Rol no permitido');

    const email = input.email.trim().toLowerCase();
    if (!(await findPlanById(pool, input.planId))) throw new BadRequestError('Plan no válido');
    if (await findUserByEmail(pool, email)) throw new ConflictError(EMAIL_TAKEN);

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    let id: number;
    try {
      id = await createUser(pool, { name: input.name.trim(), email, passwordHash, role: input.role, planId: input.planId });
    } catch (err) {
      // A concurrent registration can win the race between the lookup and the insert.
      if (hasUniqueViolationCode(err)) throw new ConflictError(EMAIL_TAKEN);
      throw err;
    }
    const user = await findUserById(pool, id);
    if (!user) throw new Error('Created user could not be reloaded');
    return user;
  }

  async function login(email: string, password: string): Promise<{ user: AuthUser; token: string }> {
    const record = await findUserByEmail(pool, email.trim().toLowerCase());
    const matches = await bcrypt.compare(password, record ? record.passwordHash : await getDummyHash());
    if (!record || !matches) throw new UnauthorizedError(INVALID_CREDENTIALS);

    const { passwordHash: _omit, ...user } = record;
    return { user, token: issueToken(user.id) };
  }

  return { register, login, issueToken, verifyToken, findUser: (id) => findUserById(pool, id) };
}
