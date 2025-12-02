-- Seed data for AI providers and app settings
-- Run this after migration

-- Insert AI providers
INSERT INTO ai_providers (name, provider_key, description, model_name, is_active, config) VALUES 
('Claude (Anthropic)', 'claude', 'Advanced reasoning and comprehensive analysis', 'claude-sonnet-4-20250514', true, '{"temperature": 0.1, "maxTokens": 8000}'),
('Gemini (Google)', 'gemini', 'Fast and efficient multi-modal processing', 'gemini-2.5-flash', true, '{"temperature": 0.1, "maxTokens": 8000}');

-- Insert default app settings (dual mode by default)
INSERT INTO app_settings (ai_mode) VALUES ('dual');