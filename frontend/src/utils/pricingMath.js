// utils/pricingMath.js — Calculs tarifaires HT / TVA / TTC au millime (3 décimales DT)
export const DEFAULT_TVA_PCT = 19;

export function roundMillime(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

export function computeTTC(ht, tvaPct = DEFAULT_TVA_PCT) {
  const h = Number(ht);
  const t = Number(tvaPct);
  if (!Number.isFinite(h) || h < 0) return 0;
  const safeTva = Number.isFinite(t) && t >= 0 ? t : DEFAULT_TVA_PCT;
  return roundMillime(h * (1 + safeTva / 100));
}

export function computeHTFromTTC(ttc, tvaPct = DEFAULT_TVA_PCT) {
  const m = Number(ttc);
  const t = Number(tvaPct);
  if (!Number.isFinite(m) || m < 0) return 0;
  const safeTva = Number.isFinite(t) && t >= 0 ? t : DEFAULT_TVA_PCT;
  return roundMillime(m / (1 + safeTva / 100));
}

export function normalizeTaxMode(mode) {
  return String(mode || '').toUpperCase() === 'HT' ? 'HT' : 'TTC';
}

export function resolveSpaceTaxModes(space, tenantSettings = null) {
  const fallback = tenantSettings?.espaces_tax_modes?.[space?.id] || space?.tax_modes || {};
  return {
    horaire: normalizeTaxMode(space?.tarif_horaire_tax_mode ?? fallback?.horaire ?? 'TTC'),
    journalier: normalizeTaxMode(space?.tarif_journalier_tax_mode ?? fallback?.journalier ?? 'TTC'),
    mensuel: normalizeTaxMode(space?.tarif_mensuel_tax_mode ?? fallback?.mensuel ?? 'TTC'),
  };
}

export function computePairFromInput(value, taxMode, tvaPct = DEFAULT_TVA_PCT) {
  const safeVal = Math.max(0, roundMillime(value));
  const mode = normalizeTaxMode(taxMode);
  if (mode === 'HT') {
    return { mode, ht: safeVal, ttc: computeTTC(safeVal, tvaPct) };
  }
  return { mode, ht: computeHTFromTTC(safeVal, tvaPct), ttc: safeVal };
}

export function getDisplayedSpaceRate(space, period = 'horaire') {
  if (!space) {
    return {
      period,
      mode: 'TTC',
      ht: 0,
      ttc: 0,
      amount: 0,
      secondaryAmount: 0,
      secondaryMode: 'HT',
      tvaPct: DEFAULT_TVA_PCT,
      unitSuffix: period === 'journalier' ? '/ jour' : period === 'mensuel' ? '/ mois' : '/ h',
      isActive: false,
    };
  }
  const tvaPct = Number.isFinite(Number(space.tva_pct)) ? Number(space.tva_pct) : DEFAULT_TVA_PCT;
  const taxModes = resolveSpaceTaxModes(space);
  const mode = taxModes[period] || 'TTC';
  const rawTtcField = period === 'horaire'
    ? (space.tarif_horaire ?? space.tarif_heure)
    : period === 'journalier'
      ? (space.tarif_journalier ?? space.tarif_journee)
      : (space.tarif_mensuel ?? space.tarif_mois);
  const rawHtField = period === 'horaire'
    ? space.tarif_horaire_ht
    : period === 'journalier'
      ? space.tarif_journalier_ht
      : space.tarif_mensuel_ht;

  let ttc = rawTtcField != null ? roundMillime(rawTtcField) : null;
  let ht = rawHtField != null ? roundMillime(rawHtField) : null;
  if (ht == null && ttc != null) ht = computeHTFromTTC(ttc, tvaPct);
  if (ttc == null && ht != null) ttc = computeTTC(ht, tvaPct);
  ht = ht ?? 0;
  ttc = ttc ?? 0;

  const amount = mode === 'HT' ? ht : ttc;
  const secondaryAmount = mode === 'HT' ? ttc : ht;
  const secondaryMode = mode === 'HT' ? 'TTC' : 'HT';
  const actifs = space.tarifs_actifs && typeof space.tarifs_actifs === 'object' ? space.tarifs_actifs : null;
  const flagActive = actifs ? actifs[period] !== false : true;

  return {
    period,
    mode,
    ht,
    ttc,
    amount,
    secondaryAmount,
    secondaryMode,
    tvaPct,
    unitSuffix: period === 'journalier' ? '/ jour' : period === 'mensuel' ? '/ mois' : '/ h',
    isActive: flagActive && amount > 0,
  };
}

/**
 * Alertes non bloquantes de cohérence entre tarif horaire, journalier et mensuel.
 */
export function checkRateCoherence({
  horaire = 0,
  journalier = 0,
  mensuel = 0,
  actifs = { horaire: true, journalier: false, mensuel: false },
} = {}) {
  const warnings = [];
  const h = Number(horaire || 0);
  const j = Number(journalier || 0);
  const m = Number(mensuel || 0);

  if (actifs.horaire && actifs.journalier && h > 0 && j > 0) {
    if (j < h) {
      warnings.push("Le tarif journalier HT est inférieur au tarif horaire HT.");
    } else if (j >= h * 8) {
      warnings.push(`Le tarif journalier HT (${j.toFixed(3)} DT) n'offre pas d'avantage vs 8h au tarif horaire (${(h * 8).toFixed(3)} DT).`);
    }
  }
  if (actifs.journalier && actifs.mensuel && j > 0 && m > 0) {
    if (m < j) {
      warnings.push("Le tarif mensuel HT est inférieur au tarif journalier HT.");
    } else if (m >= j * 20) {
      warnings.push(`Le tarif mensuel HT (${m.toFixed(3)} DT) est supérieur ou égal à 20 journées (${(j * 20).toFixed(3)} DT).`);
    }
  }
  return warnings;
}

export function normalizeCustomPackUnit(unit) {
  const clean = String(unit || '').trim();
  if (!clean) return '/pack';
  return clean.startsWith('/') ? clean : `/${clean}`;
}

export function getDisplayedCustomPackPrice(pack, tvaPct = DEFAULT_TVA_PCT) {
  if (!pack || typeof pack !== 'object') {
    return { mode: 'TTC', amount: 0, secondaryAmount: 0, secondaryMode: 'HT', ht: 0, ttc: 0, unite: '/pack' };
  }
  const mode = normalizeTaxMode(pack.tax_mode || 'TTC');
  const rawInput = pack.prix_input ?? pack.prix ?? (mode === 'HT' ? pack.prix_ht : pack.prix_ttc) ?? 0;
  const pair = computePairFromInput(rawInput, mode, tvaPct);
  const amount = mode === 'HT' ? pair.ht : pair.ttc;
  const secondaryAmount = mode === 'HT' ? pair.ttc : pair.ht;
  const secondaryMode = mode === 'HT' ? 'TTC' : 'HT';
  return {
    mode,
    amount,
    secondaryAmount,
    secondaryMode,
    ht: pair.ht,
    ttc: pair.ttc,
    unite: normalizeCustomPackUnit(pack.unite),
  };
}
