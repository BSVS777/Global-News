import type { Pool } from 'pg';
import type { AssignableRole, AuthUser, PlanName, RoleName, UserWithSecret } from '../types/auth';

type UserRow = {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  plan_id: number;
  role: RoleName;
  plan: PlanName;
};

const SELECT_USER = `
  SELECT u.id, u.name, u.email, u.password_hash, u.plan_id, r.name AS role, p.name AS plan
  FROM users u
  JOIN roles r ON r.id = u.role_id
  JOIN plans p ON p.id = u.plan_id`;

function toUser(row: UserRow): AuthUser {
  return { id: row.id, name: row.name, email: row.email, role: row.role, planId: row.plan_id, plan: row.plan };
}

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role: AssignableRole;
  planId: number;
}

export async function createUser(pool: Pool, input: NewUser): Promise<number> {
  const res = await pool.query<{ id: number }>(
    `INSERT INTO users (name, email, password_hash, role_id, plan_id)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4), $5)
     RETURNING id`,
    [input.name, input.email, input.passwordHash, input.role, input.planId],
  );
  const row = res.rows[0];
  if (!row) throw new Error('User insert returned no row');
  return row.id;
}

export async function findUserByEmail(pool: Pool, email: string): Promise<UserWithSecret | null> {
  const res = await pool.query<UserRow>(`${SELECT_USER} WHERE u.email = $1`, [email]);
  const row = res.rows[0];
  return row ? { ...toUser(row), passwordHash: row.password_hash } : null;
}

export async function findUserById(pool: Pool, id: number): Promise<AuthUser | null> {
  const res = await pool.query<UserRow>(`${SELECT_USER} WHERE u.id = $1`, [id]);
  const row = res.rows[0];
  return row ? toUser(row) : null;
}
