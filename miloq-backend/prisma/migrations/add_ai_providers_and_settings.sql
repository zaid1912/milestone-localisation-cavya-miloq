-- Migration: Add AI providers and app settings tables
-- This migration adds the new tables for managing AI providers and application settings

-- Create ai_providers table
CREATE TABLE IF NOT EXISTS "ai_providers" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "provider_key" TEXT NOT NULL,
    "description" TEXT,
    "model_name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);

-- Create app_settings table
CREATE TABLE IF NOT EXISTS "app_settings" (
    "id" SERIAL NOT NULL,
    "ai_mode" TEXT NOT NULL DEFAULT 'dual',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- Create unique index for provider_key
CREATE UNIQUE INDEX IF NOT EXISTS "ai_providers_provider_key_key" ON "ai_providers"("provider_key");

-- Insert default AI providers
INSERT INTO "ai_providers" ("name", "provider_key", "description", "model_name", "is_active", "config") VALUES 
('Claude (Anthropic)', 'claude', 'Advanced reasoning and comprehensive analysis', 'claude-sonnet-4-20250514', true, '{"temperature": 0.1, "maxTokens": 8000}'),
('Gemini (Google)', 'gemini', 'Fast and efficient multi-modal processing', 'gemini-2.5-flash', true, '{"temperature": 0.1, "maxTokens": 8000}')
ON CONFLICT ("provider_key") DO NOTHING;

-- Insert default app settings (dual mode by default)
INSERT INTO "app_settings" ("ai_mode") VALUES ('dual')
ON CONFLICT DO NOTHING;

-- If only one row should exist, we can delete any existing rows first and insert fresh
-- DELETE FROM "app_settings";
-- INSERT INTO "app_settings" ("ai_mode") VALUES ('dual');