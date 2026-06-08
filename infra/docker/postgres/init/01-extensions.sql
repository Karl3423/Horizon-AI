-- Required PostgreSQL extensions for Horizon AI
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Optional shadow database for Prisma migrate
SELECT 'CREATE DATABASE horizon_shadow' WHERE NOT EXISTS (
  SELECT FROM pg_database WHERE datname = 'horizon_shadow'
)\gexec
