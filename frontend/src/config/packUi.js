// config/packUi.js — Données d'affichage UX des offres DESKYWORK - VC LOW
// (modules inclus par offre, parcours "et après ?", FAQ) — les prix restent dans config/plans.js
import { PLANS } from './plans';

export const PACK_ACCENTS = {
  essentiel: { icon: 'rocket_launch', gradient: 'linear-gradient(135deg,#fff3e8 0%,#ffffff 70%)', ring: '#f9c9a4' },
  pro: { icon: 'workspace_premium', gradient: 'linear-gradient(135deg,#100f0d 0%,#2a1a0e 100%)', ring: '#f95d00' },
  premium_custom: { icon: 'extension', gradient: 'linear-gradient(135deg,#f6f4f1 0%,#ffffff 70%)', ring: '#100f0d' },
};

// Valeurs : true = inclus · false = non inclus · 'option' = via brique à la carte
export const PACK_MODULES = [
  { key: 'dashboard', group: 'Opérations', icon: 'dashboard', label: "Aujourd'hui (tableau de bord)", essentiel: true, pro: true, premium_custom: true },
  { key: 'reservations', group: 'Opérations', icon: 'event_available', label: 'Réservations, Agenda & Plan 2D live', essentiel: true, pro: true, premium_custom: 'option' },
  { key: 'checkin', group: 'Opérations', icon: 'qr_code_scanner', label: 'Check-in QR & sessions chronométrées', essentiel: true, pro: true, premium_custom: 'option' },
  { key: 'espaces', group: 'Opérations', icon: 'meeting_room', label: 'Espaces, unités & offres', essentiel: true, pro: true, premium_custom: 'option' },
  { key: 'membres', group: 'Gestion interne', icon: 'people', label: 'Membres, CRM & fiches 360°', essentiel: true, pro: true, premium_custom: false },
  { key: 'abonnements', group: 'Gestion interne', icon: 'card_membership', label: 'Abonnements membres & quotas', essentiel: true, pro: true, premium_custom: false },
  { key: 'finance', group: 'Gestion interne', icon: 'account_balance_wallet', label: 'Finance : reçus, factures TVA 19%, impayés', essentiel: true, pro: true, premium_custom: false },
  { key: 'formations', group: 'Gestion interne', icon: 'school', label: 'Formations & ateliers', essentiel: true, pro: true, premium_custom: false },
  { key: 'rapports', group: 'Gestion interne', icon: 'analytics', label: 'Rapports & exports', essentiel: true, pro: true, premium_custom: false },
  { key: 'fiche', group: 'Visibilité', icon: 'storefront', label: 'Fiche établissement publique', essentiel: true, pro: true, premium_custom: true },
  { key: 'landing', group: 'Visibilité', icon: 'star', label: 'Mise en avant « À la une »', essentiel: false, pro: true, premium_custom: 'option' },
  { key: 'badge', group: 'Visibilité', icon: 'verified', label: 'Badge Recommandé & priorité recherche', essentiel: false, pro: true, premium_custom: 'option' },
  { key: 'marketplace', group: 'Visibilité', icon: 'insights', label: 'Statistiques Visibilité Marketplace', essentiel: false, pro: true, premium_custom: 'option' },
  { key: 'support', group: 'Accompagnement', icon: 'support_agent', label: 'Support prioritaire VC LOW', essentiel: false, pro: true, premium_custom: true },
];

export const PACK_LIMITS = (planKey) => {
  const p = PLANS[planKey] || PLANS.essentiel;
  return [
    { icon: 'meeting_room', label: 'Espaces', value: p.max_espaces ? `${p.max_espaces}` : 'Illimités' },
    { icon: 'group', label: 'Membres', value: p.max_membres ? `${p.max_membres}` : 'Illimités' },
    { icon: 'badge', label: 'Comptes staff', value: `${p.max_staff ?? 3}` },
  ];
};

export function quarterlySavings(planKey) {
  const p = PLANS[planKey];
  if (!p || !p.prix_mensuel_ht || !p.prix_trimestriel_ht) return { amount: 0, pct: 0 };
  const full = p.prix_mensuel_ht * 3;
  const amount = Math.max(0, Math.round((full - p.prix_trimestriel_ht) * 1000) / 1000);
  return { amount, pct: full > 0 ? Math.round((amount / full) * 100) : 0 };
}

export function nextSteps(planKey, cycle = 'monthly') {
  const p = PLANS[planKey] || PLANS.essentiel;
  if (planKey === 'premium_custom') {
    return [
      { icon: 'tune', title: 'Vous composez vos briques', desc: 'Simulez en direct Landing Page, Sponsoring FB/IG et Module Réservation.' },
      { icon: 'request_quote', title: 'Devis PDF VC LOW sous 24h', desc: 'Honoraires HT, remise groupée, TVA 19% et budget média isolé.' },
      { icon: 'bolt', title: 'Activation à la date choisie', desc: 'Vos briques démarrent avec un compte à rebours visible dans votre espace.' },
      { icon: 'insights', title: 'Suivi de campagne', desc: 'Vues, clics et réservations générées pendant toute la campagne.' },
      { icon: 'autorenew', title: 'Renouvelez ou passez Pro', desc: 'Aucune reconduction automatique : vous décidez à chaque fin de brique.' },
    ];
  }
  const price = cycle === 'quarterly' ? p.prix_trimestriel_ht : p.prix_mensuel_ht;
  const unit = cycle === 'quarterly' ? 'trimestre' : 'mois';
  return [
    { icon: 'send', title: 'Demande envoyée', desc: 'Aujourd’hui — aucune carte bancaire demandée.' },
    { icon: 'verified_user', title: 'Validation sous 24h', desc: 'Un conseiller VC LOW vérifie votre établissement et active votre espace.' },
    { icon: 'celebration', title: `Essai gratuit ${p.trial_days || 30} jours`, desc: 'Toutes les fonctionnalités du pack, 0,000 DT, 0 DT d’installation.' },
    { icon: 'notifications_active', title: 'Rappel J-7', desc: 'Vous êtes prévenu une semaine avant la fin de l’essai.' },
    { icon: 'receipt_long', title: `Puis ${price},000 DT HT / ${unit}`, desc: 'Sans engagement : résiliable à tout moment depuis votre espace.' },
  ];
}

export const PACK_FAQ = [
  { q: 'Puis-je changer d’offre plus tard ?', a: 'Oui, à tout moment depuis Paramètres › Mon abonnement. La montée en gamme est immédiate ; vos données sont toujours conservées.' },
  { q: 'Que se passe-t-il à la fin de l’essai ?', a: 'Vous recevez un rappel à J-7. Sans paiement, votre espace passe en « En attente de paiement » : rien n’est supprimé.' },
  { q: 'Le budget publicitaire Meta est-il inclus ?', a: 'Non. Il est strictement isolé des honoraires VC LOW, jamais remisé, et affiché séparément sur votre devis.' },
  { q: 'Comment régler ?', a: 'Virement bancaire, chèque ou espèces. Une facture conforme (HT, TVA 19%, TTC) est émise à chaque échéance.' },
];
