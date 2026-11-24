import 'dotenv/config';
import { loadConfig } from '../config/env';
import { initDatabase } from './init';
import { createPool } from './pool';

const commands = { schema: false, seed: true } as const;
type Command = keyof typeof commands;

function isCommand(value: string | undefined): value is Command {
  return value !== undefined && value in commands;
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (!isCommand(command)) {
    throw new Error('Usage: tsx src/db/cli.ts <schema|seed>');
  }

  const pool = createPool(loadConfig().databaseUrl);
  try {
    // "seed" also ensures the schema exists, so it works on an empty database.
    await initDatabase(pool, { seed: commands[command] });
    console.log(command === 'seed' ? 'Schema applied and seed data loaded.' : 'Schema applied.');
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
