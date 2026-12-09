-- =========================================================================
-- S31 — PACKS & OFFRES SUR MESURE ILLIMITÉS PAR ESPACE (custom_packs)
-- Exécution idempotente sur Supabase PostgreSQL
-- =========================================================================

ALTER TABLE public.espaces
  ADD COLUMN IF NOT EXISTS custom_packs JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.tarif_historique
  ADD COLUMN IF NOT EXISTS custom_packs JSONB DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
