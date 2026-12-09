-- =========================================================================
-- S30 — SYNCHRONISATION COMPLÈTE DU SCHÉMA SUPABASE & RECHARGEMENT PGRST
-- Ajoute de manière idempotente toutes les colonnes optionnelles ou récentes
-- manquantes sur d'anciennes bases Supabase, puis recharge le schema cache.
-- =========================================================================

-- 1. Table public.espaces (horaires, statut, photos, tarifs HT/TTC, soft-delete)
ALTER TABLE public.espaces
  ADD COLUMN IF NOT EXISTS tarif_horaire NUMERIC(12, 3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tarif_journalier NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tarif_mensuel NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tarif_horaire_ht NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tarif_journalier_ht NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tarif_mensuel_ht NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tarif_horaire_tax_mode TEXT DEFAULT 'TTC',
  ADD COLUMN IF NOT EXISTS tarif_journalier_tax_mode TEXT DEFAULT 'TTC',
  ADD COLUMN IF NOT EXISTS tarif_mensuel_tax_mode TEXT DEFAULT 'TTC',
  ADD COLUMN IF NOT EXISTS tva_pct NUMERIC(5, 2) DEFAULT 19,
  ADD COLUMN IF NOT EXISTS tarifs_actifs JSONB DEFAULT '{"horaire":true,"journalier":false,"mensuel":false}'::jsonb,
  ADD COLUMN IF NOT EXISTS horaires TEXT DEFAULT '08:00 - 20:00',
  ADD COLUMN IF NOT EXISTS statut TEXT DEFAULT 'actif',
  ADD COLUMN IF NOT EXISTS actif BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS photos_urls JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS images TEXT[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS equipements TEXT[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Table public.tenants
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_url TEXT,
  ADD COLUMN IF NOT EXISTS site_web TEXT,
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(9, 6),
  ADD COLUMN IF NOT EXISTS settings JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 3. Table public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS specialite TEXT,
  ADD COLUMN IF NOT EXISTS biographie TEXT,
  ADD COLUMN IF NOT EXISTS notes_admin TEXT,
  ADD COLUMN IF NOT EXISTS documents JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS langue TEXT DEFAULT 'fr',
  ADD COLUMN IF NOT EXISTS canal_notification TEXT DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS email_verifie BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS telephone_verifie BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 4. Table public.reservations
ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS reference TEXT,
  ADD COLUMN IF NOT EXISTS mode_reservation TEXT DEFAULT 'membre',
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS tarif_applique_ht NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS tva_pct_applique NUMERIC(5, 2) DEFAULT 19,
  ADD COLUMN IF NOT EXISTS montant_ht NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS montant_ttc NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 5. Table public.abonnements & public.tarifs_abonnements
ALTER TABLE public.abonnements
  ADD COLUMN IF NOT EXISTS plan_id TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.tarifs_abonnements
  ADD COLUMN IF NOT EXISTS prix_ht NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS prix_ttc NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS tva_pct NUMERIC(5, 2) DEFAULT 19,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID;

-- 6. Table public.paiements
ALTER TABLE public.paiements
  ADD COLUMN IF NOT EXISTS montant_ht NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS tva_pct NUMERIC(5, 2) DEFAULT 19,
  ADD COLUMN IF NOT EXISTS montant_ttc NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS montant_rembourse NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refund_reason TEXT;

-- 7. Tables public.formations & public.inscriptions_formations
ALTER TABLE public.formations
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID,
  ADD COLUMN IF NOT EXISTS programme TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 8. Table public.notifications
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS link TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 9. Recharger immédiatement le cache de schéma PostgREST
NOTIFY pgrst, 'reload schema';
