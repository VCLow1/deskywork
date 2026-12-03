-- Migration s29 : Choix HT / TTC indépendant pour chaque tarif d'espace (Horaire, Journalier, Mensuel)
-- Exécution idempotente sur Supabase PostgreSQL

ALTER TABLE public.espaces
  ADD COLUMN IF NOT EXISTS tarif_horaire_tax_mode TEXT NOT NULL DEFAULT 'TTC' CHECK (tarif_horaire_tax_mode IN ('HT', 'TTC')),
  ADD COLUMN IF NOT EXISTS tarif_journalier_tax_mode TEXT NOT NULL DEFAULT 'TTC' CHECK (tarif_journalier_tax_mode IN ('HT', 'TTC')),
  ADD COLUMN IF NOT EXISTS tarif_mensuel_tax_mode TEXT NOT NULL DEFAULT 'TTC' CHECK (tarif_mensuel_tax_mode IN ('HT', 'TTC'));

ALTER TABLE public.tarif_historique
  ADD COLUMN IF NOT EXISTS tarif_horaire_tax_mode TEXT CHECK (tarif_horaire_tax_mode IN ('HT', 'TTC')),
  ADD COLUMN IF NOT EXISTS tarif_journalier_tax_mode TEXT CHECK (tarif_journalier_tax_mode IN ('HT', 'TTC')),
  ADD COLUMN IF NOT EXISTS tarif_mensuel_tax_mode TEXT CHECK (tarif_mensuel_tax_mode IN ('HT', 'TTC'));
