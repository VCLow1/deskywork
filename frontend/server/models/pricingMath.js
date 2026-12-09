// models/pricingMath.js — Calculs HT / TVA / TTC au millime & alertes cohérence
const DEFAULT_TVA_PCT = 19;

function roundMillime(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

function computeTTC(ht, tvaPct = DEFAULT_TVA_PCT) {
  const h = Number(ht);
  const t = Number(tvaPct);
  if (!Number.isFinite(h) || h < 0) return 0;
  const safeTva = Number.isFinite(t) && t >= 0 ? t : DEFAULT_TVA_PCT;
  return roundMillime(h * (1 + safeTva / 100));
}

function computeHTFromTTC(ttc, tvaPct = DEFAULT_TVA_PCT) {
  const m = Number(ttc);
  const t = Number(tvaPct);
  if (!Number.isFinite(m) || m < 0) return 0;
  const safeTva = Number.isFinite(t) && t >= 0 ? t : DEFAULT_TVA_PCT;
  return roundMillime(m / (1 + safeTva / 100));
}

function normalizeTaxMode(mode) {
  return String(mode || '').toUpperCase() === 'HT' ? 'HT' : 'TTC';
}

function resolveSpaceTaxModes(space, tenantSettings = null) {
  const fallback = tenantSettings?.espaces_tax_modes?.[space?.id] || space?.tax_modes || {};
  return {
    horaire: normalizeTaxMode(space?.tarif_horaire_tax_mode ?? fallback?.horaire ?? 'TTC'),
    journalier: normalizeTaxMode(space?.tarif_journalier_tax_mode ?? fallback?.journalier ?? 'TTC'),
    mensuel: normalizeTaxMode(space?.tarif_mensuel_tax_mode ?? fallback?.mensuel ?? 'TTC'),
  };
}

function computePairFromInput(value, taxMode, tvaPct = DEFAULT_TVA_PCT) {
  const safeVal = Math.max(0, roundMillime(value));
  const mode = normalizeTaxMode(taxMode);
  if (mode === 'HT') {
    return { mode, ht: safeVal, ttc: computeTTC(safeVal, tvaPct) };
  }
  return { mode, ht: computeHTFromTTC(safeVal, tvaPct), ttc: safeVal };
}

function getDisplayedSpaceRate(space, period = 'horaire', tenantSettings = null) {
  const tvaPct = Number.isFinite(Number(space?.tva_pct)) ? Number(space.tva_pct) : DEFAULT_TVA_PCT;
  const taxModes = resolveSpaceTaxModes(space, tenantSettings);
  const mode = taxModes[period] || 'TTC';
  const rawTtcField = period === 'horaire'
    ? (space?.tarif_horaire ?? space?.tarif_heure)
    : period === 'journalier'
      ? (space?.tarif_journalier ?? space?.tarif_journee)
      : (space?.tarif_mensuel ?? space?.tarif_mois);
  const rawHtField = period === 'horaire'
    ? space?.tarif_horaire_ht
    : period === 'journalier'
      ? space?.tarif_journalier_ht
      : space?.tarif_mensuel_ht;

  let ttc = rawTtcField != null ? roundMillime(rawTtcField) : null;
  let ht = rawHtField != null ? roundMillime(rawHtField) : null;
  if (ht == null && ttc != null) ht = computeHTFromTTC(ttc, tvaPct);
  if (ttc == null && ht != null) ttc = computeTTC(ht, tvaPct);
  ht = ht ?? 0;
  ttc = ttc ?? 0;

  return {
    period,
    mode,
    ht,
    ttc,
    amount: mode === 'HT' ? ht : ttc,
    tvaPct,
  };
}

function checkRateCoherence({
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
      warnings.push('Le tarif journalier HT est inférieur au tarif horaire HT.');
    } else if (j >= h * 8) {
      warnings.push(`Le tarif journalier HT (${j.toFixed(3)} DT) n'offre pas d'avantage vs 8h au tarif horaire (${(h * 8).toFixed(3)} DT).`);
    }
  }
  if (actifs.journalier && actifs.mensuel && j > 0 && m > 0) {
    if (m < j) {
      warnings.push('Le tarif mensuel HT est inférieur au tarif journalier HT.');
    } else if (m >= j * 20) {
      warnings.push(`Le tarif mensuel HT (${m.toFixed(3)} DT) est supérieur ou égal à 20 journées (${(j * 20).toFixed(3)} DT).`);
    }
  }
  return warnings;
}

const crypto = require('crypto');

function normalizeCustomPackUnit(unit) {
  const clean = String(unit || '').trim();
  if (!clean) return '/pack';
  return clean.startsWith('/') ? clean : `/${clean}`;
}

function normalizePackCategory(cat, unite = '') {
  const c = String(cat || '').toLowerCase().trim();
  if (['horaire', 'journalier', 'mensuel', 'autre'].includes(c)) return c;
  const u = String(unite || '').toLowerCase();
  if (u === '/h' || u.includes('heure')) return 'horaire';
  if (u === '/jour' || u === '/j' || (u.includes('jour') && !u.includes('demi'))) return 'journalier';
  if (u === '/mois' || u.includes('mois')) return 'mensuel';
  return 'autre';
}

function sanitizeCustomPacks(rawPacks, tvaPct = DEFAULT_TVA_PCT) {
  if (!Array.isArray(rawPacks)) return [];
  return rawPacks
    .filter((p) => p && typeof p === 'object')
    .map((p, idx) => {
      const mode = normalizeTaxMode(p.tax_mode || 'TTC');
      const rawInput = p.prix_input ?? p.prix ?? (mode === 'HT' ? p.prix_ht : p.prix_ttc) ?? 0;
      const pair = computePairFromInput(rawInput, mode, tvaPct);
      const id = String(p.id || '').trim() || (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `pack-${Date.now()}-${idx}`);
      const nom = String(p.nom || '').trim() || `Tarif ${idx + 1}`;
      const details = String(p.details || '').trim();
      const unite = normalizeCustomPackUnit(p.unite);
      const categorie = normalizePackCategory(p.categorie, unite);
      return {
        id,
        nom,
        categorie,
        prix: mode === 'HT' ? pair.ht : pair.ttc,
        prix_ht: pair.ht,
        prix_ttc: pair.ttc,
        tax_mode: mode,
        unite,
        details,
        actif: p.actif !== false,
      };
    });
}

function resolveSpaceCustomPacks(space, tenantSettings = null) {
  if (Array.isArray(space?.custom_packs) && space.custom_packs.length > 0) {
    return space.custom_packs;
  }
  const fromSettings = tenantSettings?.espaces_custom_packs?.[space?.id];
  if (Array.isArray(fromSettings)) return fromSettings;
  return Array.isArray(space?.custom_packs) ? space.custom_packs : [];
}

module.exports = {
  DEFAULT_TVA_PCT,
  roundMillime,
  computeTTC,
  computeHTFromTTC,
  normalizeTaxMode,
  resolveSpaceTaxModes,
  computePairFromInput,
  getDisplayedSpaceRate,
  checkRateCoherence,
  normalizeCustomPackUnit,
  sanitizeCustomPacks,
  resolveSpaceCustomPacks,
};
