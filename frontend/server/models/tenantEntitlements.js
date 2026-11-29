// models/tenantEntitlements.js — Résolution unifiée des droits d'accès (Feature Gating),
// briques modulaires Premium Sur Devis, couplage automatique 20j/30j et devis/factures VC LOW.
const {
  SAAS_PACKS,
  ADDONS,
  TRIAL_DAYS,
  DEFAULT_TVA_PCT,
  roundMillime,
  normalizePlanCode,
  resolveTenantPack,
  calculateVcLowQuote,
} = require('../config/plans');

function isMissingSchemaError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the') ||
    msg.includes('schema cache')
  );
}

const MODULE_LABELS = {
  dashboard: "Aujourd'hui",
  reservations: 'Réservations & Plan 2D',
  espaces: 'Espaces et offres',
  parametres: 'Paramètres & Abonnement',
  membres: 'Membres & CRM',
  abonnements: 'Abonnements',
  finance: 'Finance complète & Facturation',
  formations: 'Formations & Ateliers',
  rapports: 'Rapports & Analyses',
  marketplace_analytics: 'Visibilité Marketplace',
};

function parseDateSafe(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function diffDaysCeil(fromDate, toDate) {
  if (!fromDate || !toDate) return null;
  const ms = toDate.getTime() - fromDate.getTime();
  return Math.max(0, Math.ceil(ms / 86400000));
}

function spanDays(fromDate, toDate, fallbackDays = 0) {
  if (Number(fallbackDays) > 0) return Number(fallbackDays);
  if (!fromDate || !toDate) return 0;
  return Math.max(1, Math.round((toDate.getTime() - fromDate.getTime()) / 86400000));
}

function normalizeSubscriptionStatus(raw, tenantStatut) {
  const s = String(raw || '').toLowerCase().trim();
  if (['trial', 'essai', 'essai_gratuit'].includes(s)) return 'trial';
  if (['active', 'actif', 'valide', 'approuve'].includes(s)) return 'active';
  if (['pending_payment', 'en_attente_paiement', 'en_attente'].includes(s)) return 'pending_payment';
  if (['expired', 'expire', 'expiré'].includes(s)) return 'expired';
  if (['suspended', 'suspendu'].includes(s)) return 'suspended';
  if (String(tenantStatut || '').toLowerCase() === 'suspendu') return 'suspended';
  return 'active';
}

function isAddonCurrentlyActive(addon, now) {
  if (!addon) return false;
  if (String(addon.statut || 'active').toLowerCase() !== 'active') return false;
  const start = parseDateSafe(addon.valid_from);
  const end = parseDateSafe(addon.valid_to);
  if (start && start.getTime() > now.getTime()) return false;
  if (end && end.getTime() <= now.getTime()) return false;
  return true;
}

/**
 * Charge l'abonnement VC LOW et les briques d'un établissement depuis Supabase
 * avec repli transparent sur `tenants.settings.vclow_subscription` et `vclow_addons`
 * (garantit le fonctionnement avant ET après exécution de la migration s28).
 */
async function loadTenantSubscriptionAndAddons(supabaseAdmin, tenant) {
  if (!tenant?.id) return { subscription: null, addons: [] };
  const settings = (tenant.settings && typeof tenant.settings === 'object') ? tenant.settings : {};

  let subscription = null;
  let addons = [];

  try {
    const { data: subRow, error: subErr } = await supabaseAdmin
      .from('etablissement_subscriptions')
      .select('*')
      .eq('tenant_id', tenant.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!subErr && subRow) {
      subscription = subRow;
    } else if (subErr && !isMissingSchemaError(subErr)) {
      console.warn('⚠️ loadTenantSubscriptionAndAddons (sub):', subErr.message);
    }
  } catch (_) {}

  try {
    const { data: addonRows, error: addonErr } = await supabaseAdmin
      .from('etablissement_addons')
      .select('*')
      .eq('tenant_id', tenant.id)
      .order('created_at', { ascending: false });

    if (!addonErr && Array.isArray(addonRows)) {
      addons = addonRows;
    } else if (addonErr && !isMissingSchemaError(addonErr)) {
      console.warn('⚠️ loadTenantSubscriptionAndAddons (addons):', addonErr.message);
    }
  } catch (_) {}

  // Fallback pré-migration ou synchronisation settings
  if (!subscription && settings.vclow_subscription && typeof settings.vclow_subscription === 'object') {
    subscription = settings.vclow_subscription;
  }
  if (addons.length === 0 && Array.isArray(settings.vclow_addons)) {
    addons = settings.vclow_addons;
  }

  return { subscription, addons };
}

/**
 * Calcule les droits d'accès (Feature Gating) en pur JavaScript à partir du tenant,
 * de son abonnement et de ses briques modulaires (testable unitairement sans DB).
 */
function evaluateEntitlementsFromData(tenant, subscription, addons = [], nowInput = new Date()) {
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  const pack = resolveTenantPack({
    ...tenant,
    plan_code: subscription?.plan_code || tenant?.plan_code || tenant?.settings?.vclow_subscription?.plan_code,
  });

  const planCode = normalizePlanCode(
    subscription?.plan_code ||
    tenant?.plan_code ||
    tenant?.settings?.vclow_subscription?.plan_code ||
    pack.key
  );
  const planMeta = SAAS_PACKS[planCode] || SAAS_PACKS.essentiel;

  const rawStatus =
    subscription?.statut ||
    tenant?.subscription_status ||
    tenant?.settings?.vclow_subscription?.statut ||
    (tenant?.statut === 'suspendu' ? 'suspended' : 'active');
  const subscriptionStatus = normalizeSubscriptionStatus(rawStatus, tenant?.statut);

  const billingCycle =
    subscription?.billing_cycle ||
    tenant?.settings?.vclow_subscription?.billing_cycle ||
    (planCode === 'premium_custom' ? 'custom' : 'monthly');

  const trialEndsAt = parseDateSafe(
    subscription?.trial_ends_at ||
    tenant?.trial_ends_at ||
    tenant?.settings?.vclow_subscription?.trial_ends_at
  );
  const isTrialExpired = subscriptionStatus === 'trial' && trialEndsAt && trialEndsAt.getTime() <= now.getTime();
  const effectiveStatus = isTrialExpired ? 'pending_payment' : subscriptionStatus;
  const trialDaysLeft = effectiveStatus === 'trial' && trialEndsAt ? diffDaysCeil(now, trialEndsAt) : null;

  const isPlanStanding = ['trial', 'active'].includes(effectiveStatus);
  const allAddons = Array.isArray(addons) ? addons : [];
  const activeAddons = allAddons.filter((a) => isAddonCurrentlyActive(a, now));

  const landingAddons = activeAddons.filter((a) => a.addon_code === 'landing_featured');
  const sponsoringAddons = activeAddons.filter((a) => a.addon_code === 'sponsoring_meta');
  const bookingAddons = activeAddons.filter((a) => a.addon_code === 'booking_only');

  const latestByValidTo = (list) => {
    if (!list.length) return null;
    return [...list].sort((a, b) => {
      const ta = parseDateSafe(a.valid_to)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const tb = parseDateSafe(b.valid_to)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return tb - ta;
    })[0];
  };

  const activeLanding = latestByValidTo(landingAddons);
  const activeSponsoring = latestByValidTo(sponsoringAddons);
  const activeBooking = latestByValidTo(bookingAddons);

  // Règle de couplage automatique : 20j ou 30j de Landing Page OU Sponsoring FB/IG
  // active automatiquement et GRATUITEMENT le Module Réservation Seul pendant toute la campagne.
  const couplingSources = [...landingAddons, ...sponsoringAddons].filter((a) => {
    const d = spanDays(parseDateSafe(a.valid_from), parseDateSafe(a.valid_to), a.duration_days);
    return d >= 20;
  });
  const couplingSource = latestByValidTo(couplingSources);
  const autoCoupledBooking = Boolean(couplingSource);

  const hasBookingOnly = Boolean(activeBooking || autoCoupledBooking);
  let bookingBillingModel = 'none';
  if (planCode === 'essentiel' || planCode === 'pro') {
    bookingBillingModel = 'included';
  } else if (autoCoupledBooking) {
    bookingBillingModel = 'coupled_free';
  } else if (activeBooking) {
    bookingBillingModel =
      activeBooking.booking_billing_model ||
      tenant?.booking_billing_model ||
      'fixed_49';
  }

  // Visibilité Landing Page ("À la une / Recommandés")
  const featuredUntilFromAddon = parseDateSafe(activeLanding?.valid_to);
  const featuredUntilFromTenant = parseDateSafe(tenant?.featured_until);
  const isFeaturedByPro = planCode === 'pro' && isPlanStanding;
  const isFeaturedByAddon = Boolean(
    activeLanding ||
    (featuredUntilFromTenant && featuredUntilFromTenant.getTime() > now.getTime() && planCode !== 'essentiel')
  );
  // Note : un établissement Essentiel avec une brique Landing active ponctuelle peut aussi être mis en avant
  const isFeaturedByExplicitAddon = Boolean(activeLanding);
  const isFeaturedLanding = isFeaturedByPro || isFeaturedByExplicitAddon || isFeaturedByAddon;
  const featuredBadge = isFeaturedByPro
    ? 'Recommandé'
    : (isFeaturedByExplicitAddon || isFeaturedByAddon)
      ? 'Sponsorisé'
      : null;

  const featuredUntil = featuredUntilFromAddon
    ? featuredUntilFromAddon.toISOString()
    : (isFeaturedByAddon && featuredUntilFromTenant ? featuredUntilFromTenant.toISOString() : null);

  // Statistiques Marketplace (débloquées pour Pro OU brique Landing/Sponsoring active)
  const hasMarketplaceAnalytics = Boolean(isFeaturedByPro || activeLanding || activeSponsoring);

  // Mode gestion complète vs modulaire À la Carte
  const isFullManagement = (planCode === 'essentiel' || planCode === 'pro') && effectiveStatus !== 'suspended';
  const canUseBookingCore = isFullManagement || (hasBookingOnly && effectiveStatus !== 'suspended');

  const modules = {
    dashboard: true,
    reservations: canUseBookingCore,
    espaces: canUseBookingCore,
    parametres: true,
    membres: isFullManagement,
    abonnements: isFullManagement,
    finance: isFullManagement,
    formations: isFullManagement,
    rapports: isFullManagement,
    marketplace_analytics: hasMarketplaceAnalytics,
  };

  const lockedModules = Object.entries(modules)
    .filter(([, allowed]) => !allowed)
    .map(([key]) => key);

  const addonsCountdown = allAddons.map((a) => {
    const endDate = parseDateSafe(a.valid_to);
    const active = isAddonCurrentlyActive(a, now);
    const daysRemaining = active && endDate ? diffDaysCeil(now, endDate) : 0;
    const def = ADDONS[a.addon_code] || {};
    return {
      id: a.id || `${a.addon_code}-${a.valid_from || 'now'}`,
      addon_code: a.addon_code,
      label: def.name || a.addon_code,
      statut: active ? 'active' : (a.statut === 'active' && endDate && endDate <= now ? 'expired' : (a.statut || 'inactive')),
      duration_days: Number(a.duration_days || 0) || spanDays(parseDateSafe(a.valid_from), endDate, 0),
      valid_from: a.valid_from || null,
      valid_to: a.valid_to || null,
      days_remaining: daysRemaining,
      fee_ht: roundMillime(a.fee_ht || 0),
      budget_media_ht: roundMillime(a.budget_media_ht || 0),
      booking_billing_model: a.booking_billing_model || null,
      is_auto_coupled: Boolean(a.is_auto_coupled),
      notes: a.notes || null,
    };
  });

  // Si le couplage automatique est actif mais pas encore matérialisé dans addons, l'exposer pour l'UI
  if (autoCoupledBooking && !addonsCountdown.some((a) => a.addon_code === 'booking_only' && a.statut === 'active')) {
    const endDate = parseDateSafe(couplingSource?.valid_to);
    addonsCountdown.push({
      id: 'auto-coupled-booking',
      addon_code: 'booking_only',
      label: ADDONS.booking_only?.name || 'Module Réservation Seul',
      statut: 'active',
      duration_days: Number(couplingSource?.duration_days || 20),
      valid_from: couplingSource?.valid_from || now.toISOString(),
      valid_to: couplingSource?.valid_to || null,
      days_remaining: endDate ? diffDaysCeil(now, endDate) : null,
      fee_ht: 0,
      budget_media_ht: 0,
      booking_billing_model: 'coupled_free',
      is_auto_coupled: true,
      notes: 'Offert automatiquement via campagne 20j/30j',
    });
  }

  return {
    plan_code: planCode,
    pack_name: planMeta.name,
    pack_badge: planMeta.badge || null,
    mode: isFullManagement ? 'full_management' : 'modular_addons',
    is_full_management: isFullManagement,
    subscription_status: effectiveStatus,
    billing_cycle: billingCycle,
    prix_mensuel_ht: planMeta.prix_mensuel_ht,
    prix_trimestriel_ht: planMeta.prix_trimestriel_ht,
    tva_pct: Number(planMeta.tva_pct ?? DEFAULT_TVA_PCT),
    setup_fee_ht: 0,
    trial_ends_at: trialEndsAt ? trialEndsAt.toISOString() : null,
    trial_days_left: trialDaysLeft,
    is_in_trial: effectiveStatus === 'trial',
    is_featured_landing: isFeaturedLanding,
    featured_badge: featuredBadge,
    featured_until: featuredUntil,
    has_marketplace_analytics: hasMarketplaceAnalytics,
    has_landing_addon: Boolean(activeLanding),
    has_sponsoring_addon: Boolean(activeSponsoring),
    has_booking_only: hasBookingOnly,
    auto_coupled_booking: autoCoupledBooking,
    booking_billing_model: bookingBillingModel,
    priority_support: planCode === 'pro' || planCode === 'premium_custom',
    modules,
    locked_modules: lockedModules,
    active_addons: addonsCountdown.filter((a) => a.statut === 'active'),
    all_addons: addonsCountdown,
    active_media_budget_ht: roundMillime(
      activeAddons.reduce((sum, a) => sum + Number(a.budget_media_ht || 0), 0)
    ),
    max_espaces: pack.max_espaces,
    max_membres: pack.max_membres,
    max_staff: pack.max_staff,
  };
}

async function resolveTenantEntitlements(supabaseAdmin, tenantOrId, options = {}) {
  let tenant = tenantOrId;
  if (typeof tenantOrId === 'string') {
    const { data } = await supabaseAdmin.from('tenants').select('*').eq('id', tenantOrId).maybeSingle();
    tenant = data;
  }
  if (!tenant) {
    return evaluateEntitlementsFromData({ plan_code: 'essentiel' }, null, [], options.now || new Date());
  }
  const { subscription, addons } = await loadTenantSubscriptionAndAddons(supabaseAdmin, tenant);
  return evaluateEntitlementsFromData(tenant, subscription, addons, options.now || new Date());
}

/**
 * Calcule le compteur transparent des commissions 10% sur les réservations
 * confirmées apportées par DeskyWork (uniquement pour booking_billing_model === 'commission_10').
 */
async function computeCommissionSummary(supabaseAdmin, tenantId, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const endOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
  const commissionPct = 10;

  if (!tenantId || !supabaseAdmin) {
    return {
      period_label: startOfMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      period_start: startOfMonth.toISOString(),
      period_end: endOfMonth.toISOString(),
      commission_pct: commissionPct,
      confirmed_bookings_count: 0,
      gross_revenue_ttc: 0,
      commission_due_ht: 0,
      commission_due_ttc: 0,
    };
  }

  try {
    const { data: rows } = await supabaseAdmin
      .from('reservations')
      .select('id, statut, montant_total, created_at, date_debut, notes')
      .eq('tenant_id', tenantId)
      .in('statut', ['confirmed', 'completed', 'checked_in', 'termine'])
      .gte('created_at', startOfMonth.toISOString())
      .lte('created_at', endOfMonth.toISOString());

    const eligible = (rows || []).filter((r) => {
      // Exclure uniquement les réservations explicitement marquées hors-marketplace si flag présent
      const notesStr = String(r.notes || '').toLowerCase();
      return !notesStr.includes('hors_deskywork');
    });

    const grossRevenue = roundMillime(
      eligible.reduce((sum, r) => sum + Number(r.montant_total || 0), 0)
    );
    const commissionHt = roundMillime(grossRevenue * (commissionPct / 100));
    const commissionTtc = roundMillime(commissionHt * (1 + DEFAULT_TVA_PCT / 100));

    return {
      period_label: startOfMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      period_start: startOfMonth.toISOString(),
      period_end: endOfMonth.toISOString(),
      commission_pct: commissionPct,
      confirmed_bookings_count: eligible.length,
      gross_revenue_ttc: grossRevenue,
      commission_due_ht: commissionHt,
      commission_due_ttc: commissionTtc,
    };
  } catch (_) {
    return {
      period_label: startOfMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
      period_start: startOfMonth.toISOString(),
      period_end: endOfMonth.toISOString(),
      commission_pct: commissionPct,
      confirmed_bookings_count: 0,
      gross_revenue_ttc: 0,
      commission_due_ht: 0,
      commission_due_ttc: 0,
    };
  }
}

/**
 * Met à jour de manière atomique le plan, le statut et les briques d'un établissement
 * (Super Admin Cockpit). Enforces auto-coupling 20j/30j et synchronise tables SQL + settings.
 */
async function syncTenantPlanAndAddons(supabaseAdmin, tenantId, payload = {}, actorUserId = null) {
  const { data: tenant, error: tErr } = await supabaseAdmin
    .from('tenants')
    .select('*')
    .eq('id', tenantId)
    .single();
  if (tErr || !tenant) throw new Error('Établissement introuvable.');

  const now = new Date();
  const nowIso = now.toISOString();
  const planCode = normalizePlanCode(payload.plan_code || tenant.plan_code || tenant.settings?.vclow_subscription?.plan_code || 'essentiel');
  const planMeta = SAAS_PACKS[planCode] || SAAS_PACKS.essentiel;
  const subStatus = normalizeSubscriptionStatus(payload.subscription_status || payload.statut || 'active', tenant.statut);
  const billingCycle = ['monthly', 'quarterly', 'custom'].includes(payload.billing_cycle)
    ? payload.billing_cycle
    : (planCode === 'premium_custom' ? 'custom' : 'monthly');

  let trialEndsAt = payload.trial_ends_at !== undefined
    ? (payload.trial_ends_at ? new Date(payload.trial_ends_at).toISOString() : null)
    : (subStatus === 'trial'
      ? new Date(now.getTime() + TRIAL_DAYS * 86400000).toISOString()
      : null);

  // Construire les briques modulaires (pour Premium Sur Devis ou briques ponctuelles sur Essentiel)
  const addonsPayload = payload.addons || {};
  const nextAddons = [];

  const landingInput = addonsPayload.landing_featured || payload.landing_featured;
  let landingValidTo = null;
  let landingDuration = 0;
  if (landingInput && landingInput.enabled) {
    landingDuration = Number(landingInput.duration_days || 20);
    const start = parseDateSafe(landingInput.valid_from) || now;
    const end = parseDateSafe(landingInput.valid_to) || new Date(start.getTime() + landingDuration * 86400000);
    landingDuration = spanDays(start, end, landingInput.duration_days);
    landingValidTo = end.toISOString();
    const defaultFee = ADDONS.landing_featured?.durations?.[String(landingDuration)] ?? 120;
    nextAddons.push({
      id: landingInput.id || `addon-landing-${Date.now()}`,
      tenant_id: tenantId,
      addon_code: 'landing_featured',
      statut: 'active',
      duration_days: landingDuration,
      valid_from: start.toISOString(),
      valid_to: landingValidTo,
      fee_ht: roundMillime(landingInput.fee_ht !== undefined ? landingInput.fee_ht : defaultFee),
      budget_media_ht: 0,
      booking_billing_model: null,
      is_auto_coupled: false,
      notes: String(landingInput.notes || '').trim() || null,
      updated_at: nowIso,
    });
  }

  const sponsoringInput = addonsPayload.sponsoring_meta || payload.sponsoring_meta;
  let sponsoringValidTo = null;
  let sponsoringDuration = 0;
  if (sponsoringInput && sponsoringInput.enabled) {
    sponsoringDuration = Number(sponsoringInput.duration_days || 20);
    const start = parseDateSafe(sponsoringInput.valid_from) || now;
    const end = parseDateSafe(sponsoringInput.valid_to) || new Date(start.getTime() + sponsoringDuration * 86400000);
    sponsoringDuration = spanDays(start, end, sponsoringInput.duration_days);
    sponsoringValidTo = end.toISOString();
    const defaultFee = ADDONS.sponsoring_meta?.durations?.[String(sponsoringDuration)] ?? 200;
    nextAddons.push({
      id: sponsoringInput.id || `addon-sponsoring-${Date.now()}`,
      tenant_id: tenantId,
      addon_code: 'sponsoring_meta',
      statut: 'active',
      duration_days: sponsoringDuration,
      valid_from: start.toISOString(),
      valid_to: sponsoringValidTo,
      fee_ht: roundMillime(sponsoringInput.fee_ht !== undefined ? sponsoringInput.fee_ht : defaultFee),
      budget_media_ht: Math.max(0, roundMillime(sponsoringInput.budget_media_ht || 0)),
      booking_billing_model: null,
      is_auto_coupled: false,
      notes: String(sponsoringInput.notes || '').trim() || null,
      updated_at: nowIso,
    });
  }

  // Règle de couplage automatique : 20j ou 30j Landing / Sponsoring -> Module Réservation Seul OFFERT
  const autoCoupleTriggered =
    (landingInput?.enabled && landingDuration >= 20) ||
    (sponsoringInput?.enabled && sponsoringDuration >= 20);

  const bookingInput = addonsPayload.booking_only || payload.booking_only;
  let bookingBillingModel = planCode === 'premium_custom' ? 'none' : 'included';

  if (planCode === 'premium_custom' && (autoCoupleTriggered || bookingInput?.enabled)) {
    const start = parseDateSafe(bookingInput?.valid_from) || now;
    if (autoCoupleTriggered) {
      bookingBillingModel = 'coupled_free';
      const maxEndMs = Math.max(
        landingValidTo ? new Date(landingValidTo).getTime() : 0,
        sponsoringValidTo ? new Date(sponsoringValidTo).getTime() : 0
      );
      const coupledEndIso = maxEndMs > 0 ? new Date(maxEndMs).toISOString() : new Date(start.getTime() + 30 * 86400000).toISOString();
      const maxDur = Math.max(landingDuration, sponsoringDuration, 20);
      nextAddons.push({
        id: bookingInput?.id || `addon-booking-coupled-${Date.now()}`,
        tenant_id: tenantId,
        addon_code: 'booking_only',
        statut: 'active',
        duration_days: maxDur,
        valid_from: start.toISOString(),
        valid_to: coupledEndIso,
        fee_ht: 0,
        budget_media_ht: 0,
        booking_billing_model: 'coupled_free',
        is_auto_coupled: true,
        notes: `Activé gratuitement par couplage campagne ${maxDur}j`,
        updated_at: nowIso,
      });
    } else {
      const model = bookingInput?.booking_billing_model === 'commission_10' ? 'commission_10' : 'fixed_49';
      bookingBillingModel = model;
      const dur = Number(bookingInput?.duration_days || 30);
      const end = parseDateSafe(bookingInput?.valid_to) || new Date(start.getTime() + dur * 86400000);
      nextAddons.push({
        id: bookingInput?.id || `addon-booking-${Date.now()}`,
        tenant_id: tenantId,
        addon_code: 'booking_only',
        statut: 'active',
        duration_days: dur,
        valid_from: start.toISOString(),
        valid_to: end.toISOString(),
        fee_ht: model === 'fixed_49' ? 49 : 0,
        budget_media_ht: 0,
        booking_billing_model: model,
        is_auto_coupled: false,
        notes: model === 'commission_10' ? '0 DT fixe + 10% commission' : 'Forfait fixe 49 DT HT/mois',
        updated_at: nowIso,
      });
    }
  }

  const montantMensuelHt = planCode === 'essentiel'
    ? (billingCycle === 'quarterly' ? roundMillime(210 / 3) : 79)
    : planCode === 'pro'
      ? (billingCycle === 'quarterly' ? roundMillime(390 / 3) : 149)
      : roundMillime(nextAddons.reduce((s, a) => s + Number(a.fee_ht || 0), 0));

  const featuredUntil = landingValidTo || null;
  const subRecord = {
    tenant_id: tenantId,
    plan_code: planCode,
    billing_cycle: billingCycle,
    statut: subStatus,
    trial_starts_at: subStatus === 'trial' ? nowIso : null,
    trial_ends_at: trialEndsAt,
    current_period_start: nowIso,
    current_period_end: billingCycle === 'quarterly'
      ? new Date(now.getTime() + 90 * 86400000).toISOString()
      : new Date(now.getTime() + 30 * 86400000).toISOString(),
    montant_ht: planCode === 'essentiel'
      ? (billingCycle === 'quarterly' ? 210 : 79)
      : planCode === 'pro'
        ? (billingCycle === 'quarterly' ? 390 : 149)
        : montantMensuelHt,
    tva_pct: DEFAULT_TVA_PCT,
    setup_fee_ht: 0,
    notes: payload.notes ? String(payload.notes).trim() : null,
    updated_at: nowIso,
  };

  // 1. Tenter persistance dans tables dédiées s28 (tolérant si migration pas encore exécutée)
  try {
    const { data: existingSub, error: exErr } = await supabaseAdmin
      .from('etablissement_subscriptions')
      .select('id')
      .eq('tenant_id', tenantId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!exErr) {
      if (existingSub?.id) {
        await supabaseAdmin.from('etablissement_subscriptions').update(subRecord).eq('id', existingSub.id);
      } else {
        await supabaseAdmin.from('etablissement_subscriptions').insert({ ...subRecord, created_at: nowIso });
      }
    }
  } catch (_) {}

  try {
    const { error: delErr } = await supabaseAdmin
      .from('etablissement_addons')
      .update({ statut: 'cancelled', updated_at: nowIso })
      .eq('tenant_id', tenantId)
      .eq('statut', 'active');

    if (!delErr && nextAddons.length > 0) {
      const sqlRows = nextAddons.map(({ id: _localId, ...row }) => ({ ...row, created_by: actorUserId || null }));
      await supabaseAdmin.from('etablissement_addons').insert(sqlRows);
    }
  } catch (_) {}

  // 2. Mettre à jour `tenants` + miroir `tenants.settings` (toujours cohérent pré/post migration)
  const curSettings = (tenant.settings && typeof tenant.settings === 'object') ? tenant.settings : {};
  const nextSettings = {
    ...curSettings,
    saas_pack: planCode,
    vclow_subscription: subRecord,
    vclow_addons: nextAddons,
  };

  const tenantStatut = subStatus === 'suspended' ? 'suspendu' : 'actif';
  const tenantUpdateFull = {
    plan: planCode,
    plan_code: planCode,
    subscription_status: subStatus,
    trial_ends_at: trialEndsAt,
    featured_until: featuredUntil,
    booking_billing_model: bookingBillingModel,
    montant_mensuel: montantMensuelHt,
    statut: tenantStatut,
    limite_espaces: planMeta.max_espaces,
    limite_membres: planMeta.max_membres,
    settings: nextSettings,
    updated_at: nowIso,
  };

  let { data: updatedTenant, error: updErr } = await supabaseAdmin
    .from('tenants')
    .update(tenantUpdateFull)
    .eq('id', tenantId)
    .select('*')
    .single();

  if (updErr && isMissingSchemaError(updErr)) {
    const tenantUpdateFallback = {
      plan: planCode,
      montant_mensuel: montantMensuelHt,
      statut: tenantStatut,
      limite_espaces: planMeta.max_espaces,
      limite_membres: planMeta.max_membres,
      settings: nextSettings,
      updated_at: nowIso,
    };
    const fb = await supabaseAdmin
      .from('tenants')
      .update(tenantUpdateFallback)
      .eq('id', tenantId)
      .select('*')
      .single();
    if (fb.error) throw new Error(fb.error.message);
    updatedTenant = fb.data;
  } else if (updErr) {
    throw new Error(updErr.message);
  }

  const entitlements = evaluateEntitlementsFromData(updatedTenant, subRecord, nextAddons, now);
  return { tenant: updatedTenant, entitlements, subscription: subRecord, addons: nextAddons };
}

/**
 * Numérotation lisible pour Devis / Factures VC LOW (`DW-DEV-2026-XXXX` / `DW-FAC-2026-XXXX`)
 */
function generateVcLowDocNumber(docType = 'devis') {
  const year = new Date().getFullYear();
  const prefix = docType === 'facture' ? 'DW-FAC' : 'DW-DEV';
  const suffix = String(Date.now()).slice(-4) + String(Math.floor(10 + Math.random() * 89));
  return `${prefix}-${year}-${suffix}`;
}

async function createVcLowQuoteRecord(supabaseAdmin, payload = {}, actorUserId = null) {
  const docType = payload.doc_type === 'facture' ? 'facture' : 'devis';
  const quoteCalc = calculateVcLowQuote({
    plan_code: payload.plan_code || 'premium_custom',
    billing_cycle: payload.billing_cycle || 'monthly',
    landing_enabled: Boolean(payload.landing_enabled),
    landing_days: Number(payload.landing_days || 20),
    sponsoring_enabled: Boolean(payload.sponsoring_enabled),
    sponsoring_days: Number(payload.sponsoring_days || 20),
    budget_media_ht: Number(payload.budget_media_ht || 0),
    booking_enabled: Boolean(payload.booking_enabled),
    booking_model: payload.booking_model || 'fixed_49',
    custom_discount_pct: payload.custom_discount_pct,
    tva_pct: payload.tva_pct ?? DEFAULT_TVA_PCT,
  });

  const nowIso = new Date().toISOString();
  const numero = payload.numero || generateVcLowDocNumber(docType);
  const record = {
    numero,
    tenant_id: payload.tenant_id || null,
    doc_type: docType,
    statut: payload.statut || (payload.source === 'landing_simulator' ? 'demande' : 'emis'),
    plan_code: quoteCalc.plan_code,
    client_nom: String(payload.client_nom || payload.nom_etablissement || 'Établissement').trim(),
    client_email: String(payload.client_email || payload.email || '').trim().toLowerCase() || null,
    client_telephone: String(payload.client_telephone || payload.telephone || '').trim() || null,
    client_ville: String(payload.client_ville || payload.ville || '').trim() || null,
    lignes: quoteCalc.lines,
    service_subtotal_ht: quoteCalc.service_subtotal_ht,
    discount_pct: quoteCalc.discount_pct,
    discount_amount_ht: quoteCalc.discount_amount_ht,
    service_net_ht: quoteCalc.service_net_ht,
    tva_pct: quoteCalc.tva_pct,
    tva_amount: quoteCalc.tva_amount,
    service_ttc: quoteCalc.service_ttc,
    budget_media_ht: quoteCalc.budget_media_ht,
    total_a_regler_ttc: quoteCalc.total_a_regler_ttc,
    auto_coupled_booking: quoteCalc.auto_coupled_booking,
    booking_billing_model: quoteCalc.effective_booking_model,
    notes: String(payload.notes || '').trim() || null,
    source: payload.source || 'super_admin',
    created_by: actorUserId || null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  let saved = null;
  let storedInSql = false;
  try {
    const { data, error } = await supabaseAdmin
      .from('vclow_quotes_invoices')
      .insert(record)
      .select('*')
      .single();
    if (!error && data) {
      saved = data;
      storedInSql = true;
    } else if (error && !isMissingSchemaError(error)) {
      console.warn('⚠️ createVcLowQuoteRecord:', error.message);
    }
  } catch (_) {}

  if (!saved) {
    saved = { id: `vq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ...record };
  }

  // Miroir dans tenants.settings.vclow_quotes si rattaché à un tenant (utile pré-migration)
  if (record.tenant_id && !storedInSql) {
    try {
      const { data: tRow } = await supabaseAdmin.from('tenants').select('settings').eq('id', record.tenant_id).maybeSingle();
      const curSettings = (tRow?.settings && typeof tRow.settings === 'object') ? tRow.settings : {};
      const existingList = Array.isArray(curSettings.vclow_quotes) ? curSettings.vclow_quotes : [];
      await supabaseAdmin
        .from('tenants')
        .update({ settings: { ...curSettings, vclow_quotes: [saved, ...existingList].slice(0, 50) }, updated_at: nowIso })
        .eq('id', record.tenant_id);
    } catch (_) {}
  }

  return { quote: saved, calculation: quoteCalc, stored_in_sql: storedInSql };
}

async function listVcLowQuoteRecords(supabaseAdmin, { tenantId = null, docType = null, statut = null } = {}) {
  try {
    let q = supabaseAdmin
      .from('vclow_quotes_invoices')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (tenantId) q = q.eq('tenant_id', tenantId);
    if (docType) q = q.eq('doc_type', docType);
    if (statut) q = q.eq('statut', statut);
    const { data, error } = await q;
    if (!error && Array.isArray(data)) return data;
  } catch (_) {}

  // Fallback pré-migration : agrège settings.vclow_quotes + contacts marqués [VCLOW_QUOTE]
  const collected = [];
  try {
    let tq = supabaseAdmin.from('tenants').select('id, nom, settings');
    if (tenantId) tq = tq.eq('id', tenantId);
    const { data: tenants } = await tq;
    for (const t of tenants || []) {
      const list = Array.isArray(t.settings?.vclow_quotes) ? t.settings.vclow_quotes : [];
      for (const item of list) {
        if (docType && item.doc_type !== docType) continue;
        if (statut && item.statut !== statut) continue;
        collected.push(item);
      }
    }
  } catch (_) {}

  if (!tenantId) {
    try {
      const { data: contactQuotes } = await supabaseAdmin
        .from('contacts')
        .select('*')
        .ilike('sujet', '%[DEVIS PREMIUM]%')
        .order('created_at', { ascending: false })
        .limit(50);
      for (const c of contactQuotes || []) {
        let parsed = null;
        try {
          const match = String(c.message || '').match(/<!--VCLOW_JSON:(.+)-->/);
          if (match) parsed = JSON.parse(match[1]);
        } catch (_) {}
        if (parsed && !collected.some((x) => x.numero === parsed.numero)) {
          collected.push({ id: `contact-${c.id}`, ...parsed, created_at: c.created_at });
        }
      }
    } catch (_) {}
  }

  return collected.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

async function getVcLowQuoteById(supabaseAdmin, idOrNumero, tenantId = null) {
  try {
    let q = supabaseAdmin.from('vclow_quotes_invoices').select('*');
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(idOrNumero || ''))) {
      q = q.eq('id', idOrNumero);
    } else {
      q = q.eq('numero', idOrNumero);
    }
    if (tenantId) q = q.eq('tenant_id', tenantId);
    const { data, error } = await q.maybeSingle();
    if (!error && data) return data;
  } catch (_) {}

  const all = await listVcLowQuoteRecords(supabaseAdmin, { tenantId });
  return all.find((x) => x.id === idOrNumero || x.numero === idOrNumero) || null;
}

module.exports = {
  MODULE_LABELS,
  isMissingSchemaError,
  loadTenantSubscriptionAndAddons,
  evaluateEntitlementsFromData,
  resolveTenantEntitlements,
  computeCommissionSummary,
  syncTenantPlanAndAddons,
  generateVcLowDocNumber,
  createVcLowQuoteRecord,
  listVcLowQuoteRecords,
  getVcLowQuoteById,
};
