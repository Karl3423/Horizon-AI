-- Horizon AI initial migration
-- This file is the source of truth for the first schema state.
-- Prisma manages subsequent migrations; this initial one is hand-curated
-- so we can guarantee pgvector + custom indexes are present.

-- Extensions
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Roles, statuses
CREATE TYPE "Role" AS ENUM ('user', 'admin', 'system');
CREATE TYPE "MessageRole" AS ENUM ('user', 'assistant', 'system', 'tool');
CREATE TYPE "TaskStatus" AS ENUM (
  'pending', 'planning', 'running', 'validating',
  'completed', 'failed', 'cancelled'
);
CREATE TYPE "StepStatus" AS ENUM (
  'pending', 'running', 'succeeded', 'failed', 'skipped'
);
CREATE TYPE "MemoryType" AS ENUM (
  'session', 'chat', 'task', 'knowledge', 'preference'
);

-- Users
CREATE TABLE "users" (
  "id"             TEXT PRIMARY KEY,
  "email"          TEXT UNIQUE NOT NULL,
  "hashedPassword" TEXT,
  "displayName"    TEXT,
  "role"           "Role" NOT NULL DEFAULT 'user',
  "isActive"       BOOLEAN NOT NULL DEFAULT TRUE,
  "emailVerified"  BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL
);
CREATE INDEX "users_email_idx" ON "users" ("email");

CREATE TABLE "sessions" (
  "id"         TEXT PRIMARY KEY,
  "userId"     TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "ipAddress"  TEXT,
  "userAgent"  TEXT,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt"  TIMESTAMP(3) NOT NULL,
  "revokedAt"  TIMESTAMP(3)
);
CREATE INDEX "sessions_userId_idx" ON "sessions" ("userId");
CREATE INDEX "sessions_expiresAt_idx" ON "sessions" ("expiresAt");

CREATE TABLE "refresh_tokens" (
  "id"        TEXT PRIMARY KEY,
  "userId"    TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "tokenHash" TEXT UNIQUE NOT NULL,
  "parentId"  TEXT,
  "family"    TEXT NOT NULL,
  "issuedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "ipAddress" TEXT,
  "userAgent" TEXT
);
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens" ("userId");
CREATE INDEX "refresh_tokens_family_idx" ON "refresh_tokens" ("family");

CREATE TABLE "webauthn_credentials" (
  "id"           TEXT PRIMARY KEY,
  "userId"       TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "credentialId" BYTEA UNIQUE NOT NULL,
  "publicKey"    BYTEA NOT NULL,
  "counter"      BIGINT NOT NULL DEFAULT 0,
  "transports"   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastUsedAt"   TIMESTAMP(3)
);
CREATE INDEX "webauthn_credentials_userId_idx" ON "webauthn_credentials" ("userId");

CREATE TABLE "user_preferences" (
  "userId"    TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "key"       TEXT NOT NULL,
  "value"     JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("userId", "key")
);

-- Chats
CREATE TABLE "chats" (
  "id"            TEXT PRIMARY KEY,
  "ownerId"       TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "title"         TEXT NOT NULL,
  "archived"      BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL,
  "lastMessageAt" TIMESTAMP(3)
);
CREATE INDEX "chats_owner_lastmsg_idx" ON "chats" ("ownerId", "lastMessageAt" DESC);

CREATE TABLE "messages" (
  "id"        TEXT PRIMARY KEY,
  "chatId"    TEXT NOT NULL REFERENCES "chats"("id") ON DELETE CASCADE,
  "role"      "MessageRole" NOT NULL,
  "content"   JSONB NOT NULL,
  "taskId"    TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "messages_chat_created_idx" ON "messages" ("chatId", "createdAt");

CREATE TABLE "message_attachments" (
  "messageId" TEXT NOT NULL REFERENCES "messages"("id") ON DELETE CASCADE,
  "fileId"    TEXT NOT NULL,
  PRIMARY KEY ("messageId", "fileId")
);

-- Tasks
CREATE TABLE "tasks" (
  "id"           TEXT PRIMARY KEY,
  "userId"       TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "chatId"       TEXT REFERENCES "chats"("id") ON DELETE SET NULL,
  "goal"         TEXT NOT NULL,
  "status"       "TaskStatus" NOT NULL DEFAULT 'pending',
  "planJson"     JSONB,
  "result"       JSONB,
  "errorMessage" TEXT,
  "modelHint"    TEXT,
  "context"      JSONB,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt"    TIMESTAMP(3),
  "completedAt"  TIMESTAMP(3)
);
CREATE INDEX "tasks_user_created_idx" ON "tasks" ("userId", "createdAt" DESC);
CREATE INDEX "tasks_status_idx" ON "tasks" ("status");

ALTER TABLE "messages"
  ADD CONSTRAINT "messages_taskId_fkey"
  FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE SET NULL;

CREATE TABLE "task_steps" (
  "id"           TEXT PRIMARY KEY,
  "taskId"       TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "index"        INTEGER NOT NULL,
  "description"  TEXT NOT NULL,
  "toolId"       TEXT,
  "input"        JSONB,
  "output"       JSONB,
  "status"       "StepStatus" NOT NULL DEFAULT 'pending',
  "errorMessage" TEXT,
  "startedAt"    TIMESTAMP(3),
  "completedAt"  TIMESTAMP(3),
  UNIQUE ("taskId", "index")
);
CREATE INDEX "task_steps_status_idx" ON "task_steps" ("status");

CREATE TABLE "files" (
  "id"         TEXT PRIMARY KEY,
  "ownerId"    TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name"       TEXT NOT NULL,
  "mime"       TEXT NOT NULL,
  "sizeBytes"  BIGINT NOT NULL,
  "sha256"     CHAR(64) NOT NULL,
  "storageKey" TEXT NOT NULL,
  "isPublic"   BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "files_owner_created_idx" ON "files" ("ownerId", "createdAt" DESC);
CREATE INDEX "files_sha256_idx" ON "files" ("sha256");

ALTER TABLE "message_attachments"
  ADD CONSTRAINT "message_attachments_fileId_fkey"
  FOREIGN KEY ("fileId") REFERENCES "files"("id") ON DELETE CASCADE;

CREATE TABLE "task_files" (
  "taskId"    TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "fileId"    TEXT NOT NULL REFERENCES "files"("id") ON DELETE CASCADE,
  "kind"      TEXT NOT NULL DEFAULT 'output',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("taskId", "fileId")
);

CREATE TABLE "agent_executions" (
  "id"           TEXT PRIMARY KEY,
  "taskId"       TEXT NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "agentType"    TEXT NOT NULL,
  "input"        JSONB NOT NULL,
  "output"       JSONB,
  "durationMs"   INTEGER,
  "tokensUsed"   INTEGER,
  "costUsd"      DECIMAL(12, 6),
  "errorMessage" TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "agent_executions_task_idx" ON "agent_executions" ("taskId");

CREATE TABLE "tool_executions" (
  "id"          TEXT PRIMARY KEY,
  "stepId"      TEXT NOT NULL REFERENCES "task_steps"("id") ON DELETE CASCADE,
  "toolId"      TEXT NOT NULL,
  "sandboxId"   TEXT,
  "exitCode"    INTEGER,
  "stdout"      TEXT,
  "stderr"      TEXT,
  "durationMs"  INTEGER,
  "startedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3)
);
CREATE INDEX "tool_executions_step_idx" ON "tool_executions" ("stepId");
CREATE INDEX "tool_executions_tool_idx" ON "tool_executions" ("toolId");

-- Memory (with pgvector column)
CREATE TABLE "memories" (
  "id"        TEXT PRIMARY KEY,
  "userId"    TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type"      "MemoryType" NOT NULL,
  "content"   TEXT NOT NULL,
  "metadata"  JSONB,
  "embedding" vector(1536),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "memories_user_type_idx" ON "memories" ("userId", "type");
CREATE INDEX "memories_embedding_idx" ON "memories"
  USING ivfflat ("embedding" vector_cosine_ops) WITH (lists = 100);
CREATE INDEX "memories_content_trgm_idx" ON "memories" USING gin ("content" gin_trgm_ops);

-- Horizon context cache
CREATE TABLE "horizon_context_cache" (
  "userId"       TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "providerName" TEXT NOT NULL,
  "payload"      JSONB NOT NULL,
  "expiresAt"    TIMESTAMP(3) NOT NULL,
  "updatedAt"    TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("userId", "providerName")
);
CREATE INDEX "horizon_context_cache_expires_idx" ON "horizon_context_cache" ("expiresAt");

-- Audit log
CREATE TABLE "audit_logs" (
  "id"           TEXT PRIMARY KEY,
  "userId"       TEXT REFERENCES "users"("id") ON DELETE SET NULL,
  "action"       TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "resourceId"   TEXT,
  "metadata"     JSONB,
  "ipAddress"    TEXT,
  "userAgent"    TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "audit_logs_user_created_idx" ON "audit_logs" ("userId", "createdAt" DESC);
CREATE INDEX "audit_logs_resource_idx" ON "audit_logs" ("resourceType", "resourceId");
