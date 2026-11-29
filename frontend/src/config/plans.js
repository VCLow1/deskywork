// frontend/src/config/plans.js — Source unique front-end de la grille tarifaire DESKYWORK - VC LOW
import rawConfig from './deskyworkPacks.json';

export const VCLOW_CONFIG = rawConfig;
export const DEFAULT_TVA_PCT = Number(rawConfig.default_tva_pct ?? 19);
export const TRIAL_DAYS = Number(rawConfig.trial_days ?? 30);
export const SETUP_FEE_HT = Number(rawConfig.setup_fee_ht ?? 0);

export function roundMillime(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function computeTTC(ht, tvaPct = DEFAULT_TVA_PCT) {
  return roundMillime(roundMillime(ht) * (1 + Number(tvaPct || 0) / 100));
}

export const PLANS = Object.fromEntries(
  Object.entries(rawConfig.packs || {}).map(([key, p]) => {
    const tva = Number(p.tva_pct ?? DEFAULT_TVA_PCT);
    const monthlyHt = roundMillime(p.prix_mensuel_ht ?? p.prix_ht ?? 0);
    const quarterlyHt = roundMillime(p.prix_trimestriel_ht ?? 0);
    return [
      key,
      {
        ...p,
        prix_ht: monthlyHt,
        prix_mensuel_ht: monthlyHt,
        prix_mensuel_ttc: computeTTC(monthlyHt, tva),
        prix_trimestriel_ht: quarterlyHt,
        prix_trimestriel_ttc: computeTTC(quarterlyHt, tva),
        prix_ttc: computeTTC(monthlyHt, tva),
      },
    ];
  })
);

export const PLAN_LIST = [PLANS.essentiel, PLANS.pro, PLANS.premium_custom].filter(Boolean);
export const ADDONS = rawConfig.addons || {};

export const SUBSCRIPTION_STATUS_LABELS = {
  trial: 'Essai gratuit 30j',
  active: 'Actif',
  pending_payment: 'En attente de paiement',
  expired: 'Expiré',
  suspended: 'Suspendu',
};

export const PLAN_LABELS = {
  essentiel: 'Essentiel',
  pro: 'Pro',
  premium_custom: 'Premium Sur Devis',
  // Compatibilité héritée
  starter: 'Essentiel',
  free: 'Essentiel',
  standard: 'Pro',
  premium: 'Pro',
  enterprise: 'Pro',
};

export function normalizePlanCode(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'premium_custom' || s.includes('custom') || s.includes('carte') || s.includes('devis')) return 'premium_custom';
  if (s === 'pro' || s === 'standard' || s === 'premium' || s.includes('pro') || s.includes('stand') || s.includes('prem')) return 'pro';
  return 'essentiel';
}

/**
 * Calcule un devis/facture officiel VC LOW pour :
 * - Un pack standard (`essentiel` / `pro` en mensuel ou trimestriel), OU
 * - Une composition modulaire `premium_custom` (briques Landing Page, Sponsoring FB/IG + budget pub isolé, Module Réservation Seul).
 *
 * Règles métier strictes :
 * 1. Couplage auto : si Landing Page OU Sponsoring >= 20j (20j ou 30j), Module Réservation Seul est offert (0 DT) pendant la campagne.
 * 2. Remise groupée : 10% pour 2 briques payantes, 15% pour 3 briques payantes (ou taux personnalisé 10-15% côté Super Admin),
 *    appliquée UNIQUEMENT sur les honoraires VC LOW (JAMAIS sur le budget média Meta).
 * 3. TVA 19% calculée au millime sur les honoraires nets VC LOW.
 */
export function calculateVcLowQuote({
  plan_code = 'premium_custom',
  billing_cycle = 'monthly',
  landing_enabled = false,
  landing_days = 20,
  sponsoring_enabled = false,
  sponsoring_days = 20,
  budget_media_ht = 0,
  booking_enabled = false,
  booking_model = 'fixed_49', // 'fixed_49' | 'commission_10' | 'coupled_free'
  custom_discount_pct = null,
  tva_pct = DEFAULT_TVA_PCT,
} = {}) {
  const normalizedPlan = normalizePlanCode(plan_code);
  const tvaRate = Number.isFinite(Number(tva_pct)) ? Number(tva_pct) : DEFAULT_TVA_PCT;
  const lines = [];

  if (normalizedPlan === 'essentiel' || normalizedPlan === 'pro') {
    const plan = PLANS[normalizedPlan];
    const isQuarterly = billing_cycle === 'quarterly';
    const unitHt = isQuarterly ? plan.prix_trimestriel_ht : plan.prix_mensuel_ht;
    const periodLabel = isQuarterly ? 'Trimestriel (3 mois)' : 'Mensuel (1 mois)';
    lines.push({
      code: normalizedPlan,
      label: `Pack DeskyWork ${plan.name} — ${periodLabel}`,
      category: 'service_vclow',
      amount_ht: unitHt,
      note: '1er mois d’essai gratuit · Sans engagement · 0 DT frais d’installation',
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

  // Mode Premium Sur Devis / À la Carte
  const landingDurations = ADDONS.landing_featured?.durations || { 10: 70, 20: 120, 30: 160 };
  const sponsoringDurations = ADDONS.sponsoring_meta?.durations || { 10: 120, 20: 200, 30: 280 };

  const lDays = Number(landing_days || 0);
  const sDays = Number(sponsoring_days || 0);

  let paidBricksCount = 0;
  let serviceSubtotalHt = 0;

  if (landing_enabled && landingDurations[String(lDays)] !== undefined) {
    const fee = roundMillime(landingDurations[String(lDays)]);
    paidBricksCount += 1;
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
    paidBricksCount += 1;
    serviceSubtotalHt = roundMillime(serviceSubtotalHt + fee);
    lines.push({
      code: 'sponsoring_meta',
      label: `Brique Sponsoring Facebook & Instagram — Honoraires VC LOW (${sDays} jours)`,
      category: 'service_vclow',
      duration_days: sDays,
      amount_ht: fee,
      note: 'Création, ciblage, pilotage & reporting campagne (hors budget pub Meta)',
    });
  }

  // Règle de couplage automatique : brique Landing ou Sponsoring sur 20j ou 30j -> Module Réservation Seul offert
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
        note: 'Activation automatique gratuite pendant toute la durée de votre campagne 20j/30j',
      });
    } else if (booking_model === 'commission_10') {
      effectiveBookingModel = 'commission_10';
      paidBricksCount += 1;
      lines.push({
        code: 'booking_only',
        label: 'Module Réservation Seul — Modèle Commission (0 DT fixe + 10% / réservation confirmée)',
        category: 'service_vclow',
        amount_ht: 0,
        note: '10% facturés uniquement sur les réservations confirmées apportées par DeskyWork',
      });
    } else {
      effectiveBookingModel = 'fixed_49';
      const fee = 49;
      paidBricksCount += 1;
      serviceSubtotalHt = roundMillime(serviceSubtotalHt + fee);
      lines.push({
        code: 'booking_only',
        label: 'Module Réservation Seul — Forfait fixe mensuel',
        category: 'service_vclow',
        duration_days: 30,
        amount_ht: fee,
        note: 'Aujourd’hui (allégé), Réservations, Plan 2D, Check-in/out & Espaces',
      });
    }
  }

  // Calcul de la remise groupée (10% si 2 briques, 15% si 3 briques — uniquement sur honoraires VC LOW)
  let autoDiscountPct = 0;
  const activeLogicalBricks =
    (landing_enabled ? 1 : 0) +
    (sponsoring_enabled ? 1 : 0) +
    (effectiveBookingEnabled && !autoCoupledBooking ? 1 : 0);

  if (activeLogicalBricks >= 3) autoDiscountPct = 15;
  else if (activeLogicalBricks === 2) autoDiscountPct = 10;

  let discountPct = autoDiscountPct;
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
      note: 'Refacturé à l’euro/dinar réel ou payé directement à Meta — jamais soumis à remise ni aux honoraires',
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
