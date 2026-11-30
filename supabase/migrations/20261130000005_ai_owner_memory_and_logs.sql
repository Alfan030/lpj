-- Tabel Memori Belajar AI Khusus Owner (maks 50 aturan aktif dimuat ke system prompt)
CREATE TABLE IF NOT EXISTS public.ai_owner_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL DEFAULT 'aturan',
  content TEXT NOT NULL,
  created_by TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_owner_memory_active
  ON public.ai_owner_memory (is_active, created_at DESC);

-- Tabel Audit Log Pemanggilan Tool AI Owner
CREATE TABLE IF NOT EXISTS public.ai_action_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_name TEXT DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'web',
  tool_name TEXT NOT NULL,
  tool_args JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'executed',
  result_summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_action_logs_created_at
  ON public.ai_action_logs (created_at DESC);
