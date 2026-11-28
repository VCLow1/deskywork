-- ============================================================================
-- MIGRATION s27 — ESPACE MEMBRE LOT 3 (RM-28 à RM-35, RG-49, RG-73, RT-04)
-- Idempotente : peut être rejouée sans risque sur Supabase SQL Editor.
-- ============================================================================

-- 1. Table des demandes support membres (RM-31 + Amendement Admin)
CREATE TABLE IF NOT EXISTS public.demandes_support (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'autre'
    CHECK (type IN ('probleme', 'facture', 'materiel', 'autre')),
  sujet TEXT NOT NULL,
  description TEXT NOT NULL,
  statut TEXT NOT NULL DEFAULT 'ouverte'
    CHECK (statut IN ('ouverte', 'en_cours', 'resolue')),
  reponse_admin TEXT,
  traite_par UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  traite_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_demandes_support_tenant_statut
  ON public.demandes_support (tenant_id, statut, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_demandes_support_user
  ON public.demandes_support (user_id, created_at DESC);

ALTER TABLE public.demandes_support ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "demandes_support_member_select" ON public.demandes_support;
CREATE POLICY "demandes_support_member_select"
  ON public.demandes_support FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('super_admin', 'admin', 'staff')
        AND (p.role = 'super_admin' OR p.tenant_id = demandes_support.tenant_id)
    )
  );

DROP POLICY IF EXISTS "demandes_support_member_insert" ON public.demandes_support;
CREATE POLICY "demandes_support_member_insert"
  ON public.demandes_support FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "demandes_support_admin_update" ON public.demandes_support;
CREATE POLICY "demandes_support_admin_update"
  ON public.demandes_support FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('super_admin', 'admin', 'staff')
        AND (p.role = 'super_admin' OR p.tenant_id = demandes_support.tenant_id)
    )
  );

-- 2. Formations & Ateliers : prix HT/TTC, catégorie et délai de désinscription RG-49
ALTER TABLE public.formations
  ADD COLUMN IF NOT EXISTS categorie TEXT DEFAULT 'Atelier',
  ADD COLUMN IF NOT EXISTS prix_ht NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tva_pct NUMERIC(5, 2) DEFAULT 19,
  ADD COLUMN IF NOT EXISTS prix_ttc NUMERIC(12, 3) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delai_desinscription_heures INTEGER DEFAULT 24;

UPDATE public.formations
SET
  prix_ttc = ROUND(COALESCE(prix_inscription, 0)::numeric, 3),
  prix_ht = ROUND((COALESCE(prix_inscription, 0)::numeric / (1 + COALESCE(tva_pct, 19)::numeric / 100)), 3)
WHERE COALESCE(prix_ttc, 0) = 0
  AND COALESCE(prix_inscription, 0) > 0;

-- Liaison réservation individuelle d'un membre inscrit à une formation
ALTER TABLE public.inscriptions_formations
  ADD COLUMN IF NOT EXISTS reservation_id UUID REFERENCES public.reservations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_inscriptions_formations_reservation
  ON public.inscriptions_formations (reservation_id);

-- 3. Profils membres : champ entreprise & traçabilité anonymisation RGPD (RT-04)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS entreprise TEXT,
  ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ;

-- 4. Demandes RGPD : métadonnées d'anonymisation & conservation comptable RT-04
ALTER TABLE public.rgpd_demandes
  ADD COLUMN IF NOT EXISTS motif TEXT,
  ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS anonymized_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS preserved_accounting_count INTEGER DEFAULT 0;

-- Vérification rapide post-migration
SELECT 's27_member_lot3_tickets_rgpd_formations OK' AS status;
