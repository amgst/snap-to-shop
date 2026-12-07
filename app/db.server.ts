import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobal: PrismaClient;
}

// Pooled connection preferred at runtime. Neon's Vercel integration may add a
// custom prefix (e.g. SNAP_DATABASE_URL), so variables are matched by suffix.
const find = (suffix: string) =>
  process.env[suffix] ||
  Object.entries(process.env).find(
    ([k, v]) => k.endsWith(`_${suffix}`) && v,
  )?.[1];

const datasourceUrl =
  find("DATABASE_URL") || find("POSTGRES_PRISMA_URL") || find("POSTGRES_URL");

const create = () => new PrismaClient({ datasourceUrl });

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = create();
  }
}

const prisma = global.prismaGlobal ?? create();

export default prisma;
