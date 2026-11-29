// server/config/plans.js — Source unique back-end des offres DESKYWORK - VC LOW
const fs = require('fs');
const path = require('path');

const CANDIDATE_JSON_PATHS = [
  path.join(__dirname, '../../src/config/deskyworkPacks.json'),
  path.join(__dirname, '../../frontend/src/config/deskyworkPacks.json'),
];

const FALLBACK_CONFIG = {
  editor: 'VC LOW',
  product: 'DESKYWORK',
  default_tva_pct: 19,
  currency: 'DT',
  trial_days: 30,
  setup_fee_ht: 0,
  bundle_discounts: { 2: 10, 3: 15, min_pct: 10, max_pct: 15 },
  packs: {
    essentiel: {
      key: 'essentiel',
      rank: 1,
      name: 'Essentiel',
      mode: 'full_management',
      badge: null,
      highlighted: false,
      prix_ht: 79,
      prix_mensuel_ht: 79,
      prix_trimestriel_ht: 210,
      tva_pct: 19,
      trial_days: 30,
      setup_fee_ht: 0,
      max_espaces: 20,
      max_membres: 300,
      max_staff: 3,
      features_flags: {
        full_management: true,
        featured_landing: false,
        recommended_badge: false,
        marketplace_analytics: false,
        priority_support: false,
        advanced_reports: true,
        multi_sites: false,
        api_integrations: false,
      },
      features: [
        "1er mois d'essai gratuit · Sans engagement · 0 DT installation",
        'Fiche établissement publique + gestion interne complète',
      ],
    },
    pro: {
      key: 'pro',
      rank: 2,
      name: 'Pro',
      mode: 'full_management',
      badge: 'Recommandé',
      highlighted: true,
      prix_ht: 149,
      prix_mensuel_ht: 149,
      prix_trimestriel_ht: 390,
      tva_pct: 19,
      trial_days: 30,
      setup_fee_ht: 0,
      max_espaces: null,
      max_membres: null,
      max_staff: 10,
      features_flags: {
        full_management: true,
        featured_landing: true,
        recommended_badge: true,
        marketplace_analytics: true,
        priority_support: true,
        advanced_reports: true,
        multi_sites: true,
        api_integrations: true,
      },
      features: [
        'Tout Essentiel + Mise en avant Landing Page + Badge Recommandé + Visibilité Marketplace',
      ],
    },
    premium_custom: {
      key: 'premium_custom',
      rank: 3,
      name: 'Premium Sur Devis',
      mode: 'modular_addons',
      badge: 'À la carte',
      highlighted: false,
      prix_ht: 0,
      prix_mensuel_ht: 0,
      prix_trimestriel_ht: 0,
      tva_pct: 19,
      trial_days: 0,
      setup_fee_ht: 0,
      max_espaces: null,
      max_membres: null,
      max_staff: 5,
      features_flags: {
        full_management: false,
        featured_landing: false,
        recommended_badge: false,
        marketplace_analytics: false,
        priority_support: true,
        advanced_reports: false,
        multi_sites: true,
        api_integrations: true,
      },
      features: [
        'Activation modulaire : Landing Page, Sponsoring FB/IG, Module Réservation Seul',
      ],
    },
  },
  addons: {
    landing_featured: { code: 'landing_featured', name: 'Mise en avant Landing Page', durations: { 10: 70, 20: 120, 30: 160 }, auto_couples_booking_from_days: 20 },
    sponsoring_meta: { code: 'sponsoring_meta', name: 'Sponsoring Facebook & Instagram', durations: { 10: 120, 20: 200, 30: 280 }, has_separate_media_budget: true, auto_couples_booking_from_days: 20 },
    booking_only: {
      code: 'booking_only',
      name: 'Module Réservation Seul',
      models: {
        fixed_49: { code: 'fixed_49', label: 'Forfait fixe 49,000 DT HT / mois', prix_ht: 49, commission_pct: 0 },
        commission_10: { code: 'commission_10', label: '0,000 DT + 10% commission', prix_ht: 0, commission_pct: 10 },
        coupled_free: { code: 'coupled_free', label: 'Offert (couplage 20j/30j)', prix_ht: 0, commission_pct: 0 },
      },
    },
  },
};

function roundMillime(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function loadConfig() {
  for (const p of CANDIDATE_JSON_PATHS) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf8'));
      }
    } catch (_) {}
  }
  return FALLBACK_CONFIG;
}

const CONFIG = loadConfig();
const DEFAULT_TVA_PCT = Number(CONFIG.default_tva_pct ?? 19);
const TRIAL_DAYS = Number(CONFIG.trial_days ?? 30);
const ADDONS = CONFIG.addons || FALLBACK_CONFIG.addons;

const SAAS_PACKS = {};
for (const [k, p] of Object.entries(CONFIG.packs || FALLBACK_CONFIG.packs)) {
  const monthlyHt = roundMillime(p.prix_mensuel_ht ?? p.prix_ht ?? 0);
  const quarterlyHt = roundMillime(p.prix_trimestriel_ht ?? 0);
  const tva = Number(p.tva_pct ?? DEFAULT_TVA_PCT);
  SAAS_PACKS[k] = {
    ...p,
    prix: monthlyHt,
    prix_ht: monthlyHt,
    prix_mensuel_ht: monthlyHt,
    prix_mensuel_ttc: roundMillime(monthlyHt * (1 + tva / 100)),
    prix_trimestriel_ht: quarterlyHt,
    prix_trimestriel_ttc: roundMillime(quarterlyHt * (1 + tva / 100)),
    prix_ttc: roundMillime(monthlyHt * (1 + tva / 100)),
  };
}

const PACK_LIST = [SAAS_PACKS.essentiel, SAAS_PACKS.pro, SAAS_PACKS.premium_custom].filter(Boolean);

function normalizePlanCode(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'premium_custom' || s.includes('custom') || s.includes('carte') || s.includes('devis')) return 'premium_custom';
  if (s === 'pro' || s === 'standard' || s === 'premium' || s.includes('pro') || s.includes('stand') || s.includes('prem')) return 'pro';
  return 'essentiel';
}

function isOfficialPartnerTenant(tenant) {
  return Boolean(
    tenant?.settings?.partenaire_officiel ||
    tenant?.settings?.tarif_partenaire ||
    tenant?.slug === 'nero-coworking' ||
    tenant?.slug === 'thirty-three-space' ||
    tenant?.id === 'a1111111-1111-4111-8111-111111111111' ||
    tenant?.id === 'a3333333-3333-4333-8333-333333333333'
  );
}

function resolveTenantPack(tenant) {
  const explicitPlan =
    tenant?.plan_code ||
    tenant?.settings?.vclow_subscription?.plan_code ||
    tenant?.settings?.saas_pack ||
    tenant?.plan ||
    'essentiel';
  const isPartner = isOfficialPartnerTenant(tenant);
  let key = normalizePlanCode(explicitPlan);
  // Partenaires historiques : bénéficient au minimum du Pack Pro sauf s'ils ont été basculés manuellement en premium_custom
  if (isPartner && key === 'essentiel' && !tenant?.plan_code && !tenant?.settings?.vclow_subscription?.plan_code) {
    key = 'pro';
  }
  const base = SAAS_PACKS[key] || SAAS_PACKS.essentiel;
  return {
    ...base,
    is_partner: isPartner,
    max_espaces: isPartner ? null : (tenant?.limite_espaces ?? base.max_espaces),
    max_membres: isPartner ? null : (tenant?.limite_membres ?? base.max_membres),
    max_staff: isPartner ? 10 : (tenant?.settings?.limite_staff ?? base.max_staff),
    prix: base.prix_ht,
  };
}

function hasPackFeature(tenant, featureKey) {
  const pack = resolveTenantPack(tenant);
  return Boolean(pack.features_flags?.[featureKey]);
}

function calculateVcLowQuote({
  plan_code = 'premium_custom',
  billing_cycle = 'monthly',
  landing_enabled = false,
  landing_days = 20,
  sponsoring_enabled = false,
  sponsoring_days = 20,
  budget_media_ht = 0,
  booking_enabled = false,
  booking_model = 'fixed_49',
  custom_discount_pct = null,
  tva_pct = DEFAULT_TVA_PCT,
} = {}) {
  const normalizedPlan = normalizePlanCode(plan_code);
  const tvaRate = Number.isFinite(Number(tva_pct)) ? Number(tva_pct) : DEFAULT_TVA_PCT;
  const lines = [];

  if (normalizedPlan === 'essentiel' || normalizedPlan === 'pro') {
    const plan = SAAS_PACKS[normalizedPlan];
    const isQuarterly = billing_cycle === 'quarterly';
    const unitHt = isQuarterly ? plan.prix_trimestriel_ht : plan.prix_mensuel_ht;
    const periodLabel = isQuarterly ? 'Trimestriel (3 mois)' : 'Mensuel (1 mois)';
    lines.push({
      code: normalizedPlan,
      label: `Pack DeskyWork ${plan.name} — ${periodLabel}`,
      category: 'service_vclow',
      amount_ht: unitHt,
      note: "1er mois d'essai gratuit · Sans engagement · 0 DT frais d'installation",
    });

    const serviceSubtotalHt = roundMillime(unitHt);
    const tvaAmount = roundMillime(serviceSubtotalHt * (tvaRate / 100));
    const serviceTtc = roundMillime(serviceSubtotalHt + tvaAmount);

    return {
      plan_code: normalizedPlan,
      billing_cycle: isQuarterly ? 'quarterly' : 'monthly',
      lines,
      paid_bricks_count: 1,
      auto_coupled_booking: false,
      effective_booking_model: 'included',
      service_subtotal_ht: serviceSubtotalHt,
      discount_pct: 0,
      discount_amount_ht: 0,
      service_net_ht: serviceSubtotalHt,
      tva_pct: tvaRate,
      tva_amount: tvaAmount,
      service_ttc: serviceTtc,
      budget_media_ht: 0,
      total_a_regler_ttc: serviceTtc,
    };
  }

  const landingDurations = ADDONS.landing_featured?.durations || { 10: 70, 20: 120, 30: 160 };
  const sponsoringDurations = ADDONS.sponsoring_meta?.durations || { 10: 120, 20: 200, 30: 280 };
  const lDays = Number(landing_days || 0);
  const sDays = Number(sponsoring_days || 0);

  let serviceSubtotalHt = 0;

  if (landing_enabled && landingDurations[String(lDays)] !== undefined) {
    const fee = roundMillime(landingDurations[String(lDays)]);
    serviceSubtotalHt = roundMillime(serviceSubtotalHt + fee);
    lines.push({
      code: 'landing_featured',
      label: `Brique Mise en avant Landing Page (${lDays} jours)`,
      category: 'service_vclow',
      duration_days: lDays,
      amount_ht: fee,
      note: 'Section « À la une » + Badge « Sponsorisé » + Statistiques Marketplace',
    });
  }

  const cleanMediaBudget = sponsoring_enabled ? Math.max(0, roundMillime(budget_media_ht)) : 0;
  if (sponsoring_enabled && sponsoringDurations[String(sDays)] !== undefined) {
    const fee = roundMillime(sponsoringDurations[String(sDays)]);
    serviceSubtotalHt = roundMillime(serviceSubtotalHt + fee);
    lines.push({
      code: 'sponsoring_meta',
      label: `Brique Sponsoring Facebook & Instagram — Honoraires VC LOW (${sDays} jours)`,
      category: 'service_vclow',
      duration_days: sDays,
      amount_ht: fee,
      note: 'Gestion campagne & ciblage Meta Ads (hors budget publicitaire Meta)',
    });
  }

  const autoCoupledBooking = Boolean(
    (landing_enabled && lDays >= 20) || (sponsoring_enabled && sDays >= 20)
  );
  const effectiveBookingEnabled = Boolean(booking_enabled || autoCoupledBooking);
  let effectiveBookingModel = 'none';

  if (effectiveBookingEnabled) {
    if (autoCoupledBooking) {
      effectiveBookingModel = 'coupled_free';
      const maxCampDays = Math.max(landing_enabled ? lDays : 0, sponsoring_enabled ? sDays : 0);
      lines.push({
        code: 'booking_only',
        label: `Module Réservation Seul — Offert (couplage campagne ${maxCampDays}j)`,
        category: 'service_vclow',
        duration_days: maxCampDays,
        amount_ht: 0,
        note: 'Activé automatiquement et gratuitement pendant la campagne 20j/30j',
      });
    } else if (booking_model === 'commission_10') {
      effectiveBookingModel = 'commission_10';
      lines.push({
        code: 'booking_only',
        label: 'Module Réservation Seul — Modèle Commission (0 DT fixe + 10% / réservation confirmée)',
        category: 'service_vclow',
        amount_ht: 0,
        note: '10% sur les réservations confirmées apportées par DeskyWork',
      });
    } else {
      effectiveBookingModel = 'fixed_49';
      const fee = 49;
      serviceSubtotalHt = roundMillime(serviceSubtotalHt + fee);
      lines.push({
        code: 'booking_only',
        label: 'Module Réservation Seul — Forfait fixe mensuel',
        category: 'service_vclow',
        duration_days: 30,
        amount_ht: fee,
        note: 'Aujourd’hui allégé, Réservations, Plan 2D, Check-in/out & Espaces',
      });
    }
  }

  const activeLogicalBricks =
    (landing_enabled ? 1 : 0) +
    (sponsoring_enabled ? 1 : 0) +
    (effectiveBookingEnabled && !autoCoupledBooking ? 1 : 0);

  let discountPct = activeLogicalBricks >= 3 ? 15 : activeLogicalBricks === 2 ? 10 : 0;
  if (custom_discount_pct !== null && custom_discount_pct !== undefined && custom_discount_pct !== '') {
    const parsed = Number(custom_discount_pct);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 15) {
      discountPct = parsed;
    }
  }
  if (serviceSubtotalHt <= 0) discountPct = 0;

  const discountAmountHt = roundMillime(serviceSubtotalHt * (discountPct / 100));
  const serviceNetHt = roundMillime(Math.max(0, serviceSubtotalHt - discountAmountHt));
  const tvaAmount = roundMillime(serviceNetHt * (tvaRate / 100));
  const serviceTtc = roundMillime(serviceNetHt + tvaAmount);

  if (cleanMediaBudget > 0) {
    lines.push({
      code: 'budget_media_meta',
      label: 'Budget média publicitaire Meta (Facebook & Instagram) — Isolé hors honoraires VC LOW',
      category: 'budget_media',
      amount_ht: cleanMediaBudget,
      note: 'Budget pub pur — jamais soumis à remise ni mélangé aux honoraires VC LOW',
    });
  }

  return {
    plan_code: 'premium_custom',
    billing_cycle: 'custom',
    lines,
    paid_bricks_count: activeLogicalBricks,
    auto_coupled_booking: autoCoupledBooking,
    effective_booking_model: effectiveBookingModel,
    service_subtotal_ht: serviceSubtotalHt,
    discount_pct: discountPct,
    discount_amount_ht: discountAmountHt,
    service_net_ht: serviceNetHt,
    tva_pct: tvaRate,
    tva_amount: tvaAmount,
    service_ttc: serviceTtc,
    budget_media_ht: cleanMediaBudget,
    total_a_regler_ttc: roundMillime(serviceTtc + cleanMediaBudget),
  };
}

module.exports = {
  CONFIG,
  DEFAULT_TVA_PCT,
  TRIAL_DAYS,
  SAAS_PACKS,
  PACK_LIST,
  ADDONS,
  roundMillime,
  normalizePlanCode,
  resolveTenantPack,
  hasPackFeature,
  isOfficialPartnerTenant,
  calculateVcLowQuote,
};
