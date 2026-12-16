// Load ./.env if it exists. It is optional: the defaults below match docker-compose.yml,
// so the app runs with no setup. Real environment variables always win over the file.
try {
  process.loadEnvFile();
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://tracker:tracker@localhost:5433/tracker',
  // In production the session cookie is always HTTPS-only (see lib/sessionCookie.ts).
  isProduction: process.env.NODE_ENV === 'production',
};
