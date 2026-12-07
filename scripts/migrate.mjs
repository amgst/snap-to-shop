// Runs `prisma migrate deploy` using whichever Postgres URL the host provides.
// Migrations prefer a direct (non-pooled) connection.
import { execSync } from "node:child_process";

const env = process.env;
const url =
  env.DATABASE_URL_UNPOOLED ||
  env.POSTGRES_URL_NON_POOLING ||
  env.DATABASE_URL ||
  env.POSTGRES_PRISMA_URL ||
  env.POSTGRES_URL;

if (!url) {
  const found = Object.keys(env).filter((k) => /DATABASE|POSTGRES|PG/.test(k));
  console.error(
    "No Postgres URL found. Connect Neon to this Vercel project (Storage tab) " +
      "for this environment, then redeploy.\n" +
      `Database-looking variables present: ${found.join(", ") || "none"}`,
  );
  process.exit(1);
}

execSync("prisma migrate deploy", {
  stdio: "inherit",
  env: { ...env, DATABASE_URL: url },
});
