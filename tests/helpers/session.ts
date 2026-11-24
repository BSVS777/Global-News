import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { SEED_ADMIN } from '../../src/db/init';
import type { PlanName, RoleName } from '../../src/types/auth';

/** Agent that keeps the session cookie between requests. */
export type Agent = ReturnType<typeof request.agent>;

async function login(app: Express, email: string, password: string): Promise<Agent> {
  const agent = request.agent(app);
  const res = await agent.post('/login').type('form').send({ email, password });
  if (res.status !== 302) throw new Error(`Login failed for ${email}: ${res.status}`);
  return agent;
}

export function loginAsAdmin(app: Express): Promise<Agent> {
  return login(app, SEED_ADMIN.email, SEED_ADMIN.password);
}

let counter = 0;

/** Inserts a user directly (any role/plan combination, including ones registration forbids) and signs in. */
export async function loginAsNewUser(
  app: Express,
  pool: Pool,
  options: { role?: RoleName; plan?: PlanName } = {},
): Promise<Agent> {
  const role = options.role ?? 'client';
  const plan = options.plan ?? 'free';
  counter += 1;
  const email = `${role}-${plan}-${counter}@example.com`;
  const password = 'Secret123';
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role_id, plan_id)
     VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = $4), (SELECT id FROM plans WHERE name = $5))`,
    [`User ${counter}`, email, await bcrypt.hash(password, 4), role, plan],
  );
  return login(app, email, password);
}
