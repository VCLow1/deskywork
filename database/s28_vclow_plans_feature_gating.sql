-- ============================================================================
-- MIGRATION s28 — PLANIFICATION STRATÉGIQUE & GRILLE TARIFAIRE DESKYWORK - VC LOW
-- Architecture 3 niveaux (Essentiel / Pro / Premium Sur Devis), Briques Modulaires,
-- Feature Gating RLS & Automatisations d'expiration.
-- Script 100 % idempotent : exécutable sans risque sur Supabase SQL Editor.
-- ============================================================================

-- 1. Colonnes de pilotage rapide sur public.tenants
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS plan_code TEXT DEFAULT 'essentiel'
    CHECK (plan_code IN ('essentiel', 'pro', 'premium_custom')),
  ADD COLUMN IF NOT EXISTS subscription_status TEXT DEFAULT 'trial'
    CHECK (subscription_status IN ('trial', 'active', 'pending_payment', 'expired', 'suspended')),
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS booking_billing_model TEXT DEFAULT 'included'
    CHECK (booking_billing_model IN ('included', 'fixed_49', 'commission_10', 'coupled_free', 'none'));

-- Migration douce des anciens plans (90/150/220 -> Essentiel / Pro)
UPDATE public.tenants
SET
  plan_code = CASE
    WHEN COALESCE(settings->>'saas_pack', plan, '') ILIKE '%custom%' THEN 'premium_custom'
    WHEN COALESCE(settings->>'saas_pack', plan, '') ILIKE '%pro%'
      OR COALESCE(settings->>'saas_pack', plan, '') ILIKE '%prem%'
      OR COALESCE(settings->>'saas_pack', plan, '') ILIKE '%stand%'
      OR COALESCE((settings->>'partenaire_officiel')::boolean, false) = true
      THEN 'pro'
    ELSE 'essentiel'
  END,
  subscription_status = CASE
    WHEN statut = 'suspendu' THEN 'suspended'
    WHEN statut = 'inactif' THEN 'expired'
    ELSE COALESCE(subscription_status, 'active')
  END
WHERE plan_code IS NULL OR plan_code = 'essentiel';

-- 2. Table des abonnements SaaS Établissements (VC LOW)
CREATE TABLE IF NOT EXISTS public.etablissement_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL DEFAULT 'essentiel'
    CHECK (plan_code IN ('essentiel', 'pro', 'premium_custom')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly', 'quarterly', 'custom')),
  statut TEXT NOT NULL DEFAULT 'trial'
    CHECK (statut IN ('trial', 'active', 'pending_payment', 'expired', 'suspended')),
  trial_started_at TIMESTAMPTZ DEFAULT NOW(),
  trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
  current_period_start TIMESTAMPTZ DEFAULT NOW(),
  current_period_end TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
  featured_until TIMESTAMPTZ,
  booking_billing_model TEXT NOT NULL DEFAULT 'included'
    CHECK (booking_billing_model IN ('included', 'fixed_49', 'commission_10', 'coupled_free', 'none')),
  commission_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
  montant_ht NUMERIC(12, 3) NOT NULL DEFAULT 79.000,
  tva_pct NUMERIC(5, 2) NOT NULL DEFAULT 19.00,
  montant_ttc NUMERIC(12, 3) NOT NULL DEFAULT 94.010,
  notes TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_etab_sub_tenant ON public.etablissement_subscriptions (tenant_id);
CREATE INDEX IF NOT EXISTS idx_etab_sub_status_trial ON public.etablissement_subscriptions (statut, trial_ends_at);
CREATE INDEX IF NOT EXISTS idx_etab_sub_featured ON public.etablissement_subscriptions (featured_until);

-- 3. Table des briques modulaires (Premium Sur Devis / À la Carte)
CREATE TABLE IF NOT EXISTS public.etablissement_addons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  addon_code TEXT NOT NULL
    CHECK (addon_code IN ('landing_featured', 'sponsoring_meta', 'booking_only')),
  duration_days INTEGER,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_to TIMESTAMPTZ NOT NULL,
  statut TEXT NOT NULL DEFAULT 'active'
    CHECK (statut IN ('active', 'expired', 'cancelled')),
  billing_model TEXT DEFAULT 'campaign'
    CHECK (billing_model IN ('campaign', 'fixed_49', 'commission_10', 'coupled_free')),
  service_fee_ht NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  budget_media_ht NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  is_auto_coupled BOOLEAN NOT NULL DEFAULT FALSE,
  coupled_from_addon TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_etab_addons_tenant_active
  ON public.etablissement_addons (tenant_id, addon_code, statut, valid_to);

-- 4. Table des devis & factures éditeur VC LOW (Super Admin + Simulateur Landing)
CREATE TABLE IF NOT EXISTS public.vclow_quotes_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL,
  numero TEXT NOT NULL UNIQUE,
  doc_type TEXT NOT NULL DEFAULT 'devis' CHECK (doc_type IN ('devis', 'facture')),
  source TEXT NOT NULL DEFAULT 'super_admin' CHECK (source IN ('super_admin', 'landing_simulator', 'admin_portal')),
  plan_code TEXT NOT NULL DEFAULT 'premium_custom'
    CHECK (plan_code IN ('essentiel', 'pro', 'premium_custom')),
  billing_cycle TEXT DEFAULT 'custom',
  etablissement_nom TEXT NOT NULL,
  ville TEXT,
  contact_nom TEXT,
  contact_email TEXT,
  contact_telephone TEXT,
  lines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  selection_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  service_subtotal_ht NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  discount_amount_ht NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  service_net_ht NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  tva_pct NUMERIC(5, 2) NOT NULL DEFAULT 19.00,
  tva_amount NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  service_ttc NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  budget_media_ht NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  total_a_regler_ttc NUMERIC(12, 3) NOT NULL DEFAULT 0.000,
  statut TEXT NOT NULL DEFAULT 'brouillon'
    CHECK (statut IN ('brouillon', 'demande', 'envoye', 'accepte', 'paye', 'annule')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vclow_quotes_tenant ON public.vclow_quotes_invoices (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vclow_quotes_statut ON public.vclow_quotes_invoices (statut, created_at DESC);

-- 5. Backfill initial dans etablissement_subscriptions pour les tenants existants
INSERT INTO public.etablissement_subscriptions (
  tenant_id, plan_code, billing_cycle, statut,
  montant_ht, tva_pct, montant_ttc, booking_billing_model
)
SELECT
  t.id,
  COALESCE(t.plan_code, 'essentiel'),
  'monthly',
  COALESCE(t.subscription_status, 'active'),
  CASE COALESCE(t.plan_code, 'essentiel')
    WHEN 'pro' THEN 149.000
    WHEN 'premium_custom' THEN 0.000
    ELSE 79.000
  END,
  19.00,
  CASE COALESCE(t.plan_code, 'essentiel')
    WHEN 'pro' THEN 177.310
    WHEN 'premium_custom' THEN 0.000
    ELSE 94.010
  END,
  CASE COALESCE(t.plan_code, 'essentiel')
    WHEN 'premium_custom' THEN COALESCE(t.booking_billing_model, 'none')
    ELSE 'included'
  END
FROM public.tenants t
ON CONFLICT (tenant_id) DO NOTHING;

-- 6. Fonction SQL de Feature Gating pour RLS Supabase (Admin Établissement vs Premium À la Carte)
CREATE OR REPLACE FUNCTION public.tenant_has_module(p_tenant_id UUID, p_module TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  v_plan TEXT;
  v_statut TEXT;
  v_has_booking_addon BOOLEAN := FALSE;
  v_has_featured_addon BOOLEAN := FALSE;
BEGIN
  IF p_tenant_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT s.plan_code, s.statut
    INTO v_plan, v_statut
  FROM public.etablissement_subscriptions s
  WHERE s.tenant_id = p_tenant_id;

  IF v_plan IS NULL THEN
    SELECT COALESCE(t.plan_code, 'essentiel'), COALESCE(t.subscription_status, 'active')
      INTO v_plan, v_statut
    FROM public.tenants t
    WHERE t.id = p_tenant_id;
  END IF;

  IF v_statut IN ('suspended', 'expired') AND p_module <> 'parametres' THEN
    RETURN FALSE;
  END IF;

  -- Mode Gestion Complète (Essentiel ou Pro)
  IF v_plan IN ('essentiel', 'pro') THEN
    IF p_module = 'marketplace_analytics' THEN
      IF v_plan = 'pro' THEN RETURN TRUE; END IF;
      SELECT EXISTS (
        SELECT 1 FROM public.etablissement_addons a
        WHERE a.tenant_id = p_tenant_id
          AND a.addon_code IN ('landing_featured', 'sponsoring_meta')
          AND a.statut = 'active'
          AND a.valid_from <= NOW()
          AND a.valid_to > NOW()
      ) INTO v_has_featured_addon;
      RETURN v_has_featured_addon;
    END IF;
    RETURN TRUE;
  END IF;

  -- Mode Premium Sur Devis / À la Carte : verrouille strictement Membres, Abonnements, Finance, Formations
  IF p_module IN ('membres', 'abonnements', 'finance', 'formations', 'rapports') THEN
    RETURN FALSE;
  END IF;

  IF p_module IN ('dashboard', 'parametres') THEN
    RETURN TRUE;
  END IF;

  IF p_module IN ('reservations', 'espaces') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.etablissement_addons a
      WHERE a.tenant_id = p_tenant_id
        AND a.statut = 'active'
        AND a.valid_from <= NOW()
        AND a.valid_to > NOW()
        AND (
          a.addon_code = 'booking_only'
          OR (a.addon_code IN ('landing_featured', 'sponsoring_meta') AND COALESCE(a.duration_days, 0) >= 20)
        )
    ) INTO v_has_booking_addon;
    RETURN v_has_booking_addon;
  END IF;

  IF p_module = 'marketplace_analytics' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.etablissement_addons a
      WHERE a.tenant_id = p_tenant_id
        AND a.addon_code IN ('landing_featured', 'sponsoring_meta')
        AND a.statut = 'active'
        AND a.valid_from <= NOW()
        AND a.valid_to > NOW()
    ) INTO v_has_featured_addon;
    RETURN v_has_featured_addon;
  END IF;

  RETURN FALSE;
END;
$$;

-- 7. RLS sur les nouvelles tables VC LOW
ALTER TABLE public.etablissement_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etablissement_addons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vclow_quotes_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "etab_sub_select" ON public.etablissement_subscriptions;
CREATE POLICY "etab_sub_select" ON public.etablissement_subscriptions FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role = 'super_admin' OR (p.role IN ('admin', 'staff') AND p.tenant_id = etablissement_subscriptions.tenant_id))
  )
);

DROP POLICY IF EXISTS "etab_sub_super_admin_write" ON public.etablissement_subscriptions;
CREATE POLICY "etab_sub_super_admin_write" ON public.etablissement_subscriptions FOR ALL
USING (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
);

DROP POLICY IF EXISTS "etab_addons_select" ON public.etablissement_addons;
CREATE POLICY "etab_addons_select" ON public.etablissement_addons FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role = 'super_admin' OR (p.role IN ('admin', 'staff') AND p.tenant_id = etablissement_addons.tenant_id))
  )
);

DROP POLICY IF EXISTS "etab_addons_super_admin_write" ON public.etablissement_addons;
CREATE POLICY "etab_addons_super_admin_write" ON public.etablissement_addons FOR ALL
USING (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
);

DROP POLICY IF EXISTS "vclow_quotes_select" ON public.vclow_quotes_invoices;
CREATE POLICY "vclow_quotes_select" ON public.vclow_quotes_invoices FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.role = 'super_admin' OR (p.role IN ('admin', 'staff') AND p.tenant_id = vclow_quotes_invoices.tenant_id))
  )
);

DROP POLICY IF EXISTS "vclow_quotes_super_admin_write" ON public.vclow_quotes_invoices;
CREATE POLICY "vclow_quotes_super_admin_write" ON public.vclow_quotes_invoices FOR ALL
USING (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
);

-- 8. Fonction SQL d'expiration quotidienne (appelable via pg_cron ou API Cron)
CREATE OR REPLACE FUNCTION public.sweep_vclow_expirations()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_expired_addons INTEGER := 0;
  v_expired_coupled INTEGER := 0;
  v_expired_trials INTEGER := 0;
BEGIN
  -- 8a. Expirer les briques temporaires arrivées à échéance
  UPDATE public.etablissement_addons
  SET statut = 'expired', updated_at = NOW()
  WHERE statut = 'active' AND valid_to <= NOW();
  GET DIAGNOSTICS v_expired_addons = ROW_COUNT;

  -- 8b. Expirer les modules Réservation Seul couplés gratuitement si plus aucune brique 20j/30j active
  UPDATE public.etablissement_addons b
  SET statut = 'expired', updated_at = NOW()
  WHERE b.addon_code = 'booking_only'
    AND b.is_auto_coupled = TRUE
    AND b.statut = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM public.etablissement_addons c
      WHERE c.tenant_id = b.tenant_id
        AND c.addon_code IN ('landing_featured', 'sponsoring_meta')
        AND COALESCE(c.duration_days, 0) >= 20
        AND c.statut = 'active'
        AND c.valid_to > NOW()
    );
  GET DIAGNOSTICS v_expired_coupled = ROW_COUNT;

  -- 8c. Nettoyer featured_until sur tenants/subscriptions si plus de brique landing active et hors Pack Pro
  UPDATE public.tenants t
  SET featured_until = NULL, updated_at = NOW()
  WHERE COALESCE(t.plan_code, 'essentiel') <> 'pro'
    AND t.featured_until IS NOT NULL
    AND t.featured_until <= NOW();

  UPDATE public.etablissement_subscriptions s
  SET featured_until = NULL, updated_at = NOW()
  WHERE s.plan_code <> 'pro'
    AND s.featured_until IS NOT NULL
    AND s.featured_until <= NOW();

  -- 8d. Passer les essais gratuits 30j expirés en pending_payment
  UPDATE public.etablissement_subscriptions
  SET statut = 'pending_payment', updated_at = NOW()
  WHERE statut = 'trial' AND trial_ends_at IS NOT NULL AND trial_ends_at <= NOW();
  GET DIAGNOSTICS v_expired_trials = ROW_COUNT;

  UPDATE public.tenants
  SET subscription_status = 'pending_payment', updated_at = NOW()
  WHERE subscription_status = 'trial' AND trial_ends_at IS NOT NULL AND trial_ends_at <= NOW();

  RETURN jsonb_build_object(
    'expired_addons', v_expired_addons,
    'expired_coupled', v_expired_coupled,
    'expired_trials', v_expired_trials,
    'executed_at', NOW()
  );
END;
$$;

SELECT 's28_vclow_plans_feature_gating OK' AS status;
