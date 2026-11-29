// constants/saasPacks.js — Proxy vers la source unique config/plans.js (VC LOW)
import { PLAN_LIST } from '../config/plans';

export const SAAS_PACKS = PLAN_LIST.map((p) => ({
  id: p.key,
  title: p.name,
  price: p.prix_mensuel_ht,
  quarterlyPrice: p.prix_trimestriel_ht,
  badge: p.badge,
  highlighted: p.highlighted,
  trialDays: p.trial_days,
  desc: p.tagline,
  features: p.features || [],
}));
