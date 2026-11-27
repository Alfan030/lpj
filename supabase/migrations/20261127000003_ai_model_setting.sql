-- =============================================================================
-- LontarERP Migration 003: Model AI untuk Bot Telegram
-- =============================================================================
ALTER TABLE IF EXISTS public.company_settings
  ADD COLUMN IF NOT EXISTS ai_model TEXT NOT NULL DEFAULT 'gemini-3.5-flash';
