import { neon } from "@neondatabase/serverless";

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("Developer database is not configured.");
    this.name = "DatabaseNotConfiguredError";
  }
}

let cachedConnectionString: string | undefined;
let cachedSql: ReturnType<typeof neon> | undefined;

/**
 * Returns the server-only Neon HTTP query client.
 * The connection string must never be exposed through a Vite-prefixed variable.
 */
export function getDeveloperDatabase() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new DatabaseNotConfiguredError();

  if (!/^postgres(?:ql)?:\/\//i.test(connectionString)) {
    throw new DatabaseNotConfiguredError();
  }

  if (!cachedSql || cachedConnectionString !== connectionString) {
    cachedConnectionString = connectionString;
    cachedSql = neon(connectionString);
  }

  return cachedSql;
}
