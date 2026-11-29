// components/common/ModuleLockedWall.jsx — Écran verrouillé pour les modules non inclus
// dans le Pack Premium Sur Devis / À la Carte (Membres, Abonnements, Finance, Formations, Analyses).
import React from 'react';
import { Link } from 'react-router-dom';
import Money from './Money';

const MODULE_DESCRIPTIONS = {
  membres: {
    title: 'Module Membres & CRM verrouillé',
    subtitle: 'La gestion complète des membres, prospects, invités, entreprises et fiches 360° est incluse dans les offres de gestion interne complète.',
    icon: 'people',
  },
  abonnements: {
    title: 'Module Abonnements verrouillé',
    subtitle: 'Le suivi des contrats d’abonnement, jauges d’heures/jours, renouvellements J-7 et bureaux dédiés est inclus dans les offres Essentiel et Pro.',
    icon: 'card_membership',
  },
  finance: {
    title: 'Module Finance complète verrouillé',
    subtitle: 'La facturation conforme TVA 19%, les paiements partiels, les devis/avoirs et les relances d’impayés sont réservés aux offres de gestion complète.',
    icon: 'account_balance_wallet',
  },
  formations: {
    title: 'Module Formations & Ateliers verrouillé',
    subtitle: 'La gestion du catalogue de formations, des formateurs et des listes d’attente est incluse avec les packs Essentiel et Pro.',
    icon: 'school',
  },
  rapports: {
    title: 'Module Rapports & Analyses verrouillé',
    subtitle: 'Les rapports avancés et tableaux de bord financiers sont inclus dans les packs de gestion interne complète.',
    icon: 'analytics',
  },
  reservations: {
    title: 'Module Réservations verrouillé',
    subtitle: 'Activez la brique Module Réservation Seul (49,000 DT HT/mois ou 0 DT + 10% commission) ou profitez du couplage gratuit via une campagne 20j/30j.',
    icon: 'event_available',
  },
  espaces: {
    title: 'Module Espaces et offres verrouillé',
    subtitle: 'Activez le Module Réservation Seul ou passez au Pack Essentiel / Pro pour gérer vos espaces et unités.',
    icon: 'meeting_room',
  },
};

export default function ModuleLockedWall({ moduleKey, entitlements }) {
  const info = MODULE_DESCRIPTIONS[moduleKey] || {
    title: 'Module verrouillé par votre offre actuelle',
    subtitle: 'Ce module n’est pas activé dans votre formule actuelle. Faites évoluer votre offre pour y accéder immédiatement.',
    icon: 'lock',
  };

  return (
    <div className="max-w-3xl mx-auto my-8">
      <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-10 border border-[#f95d00]/25 shadow-sm text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#f95d00]/12 text-[#f95d00] flex items-center justify-center">
          <span className="material-symbols-outlined" style={{ fontSize: 34 }}>{info.icon}</span>
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#100f0d] text-white text-xs font-bold">
            <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 14 }}>lock</span>
            Offre active : {entitlements?.pack_name || 'Premium Sur Devis'}
          </span>
          <h1 className="font-sora font-bold text-2xl sm:text-3xl text-[#100f0d]">
            {info.title}
          </h1>
          <p className="text-sm text-on-surface-variant max-w-xl mx-auto leading-relaxed">
            {info.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left pt-2">
          <div className="rounded-2xl p-4 border border-outline-variant/20 bg-surface-container-low/50">
            <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Pack Essentiel</p>
            <p className="font-sora font-extrabold text-xl text-[#100f0d] mt-1">
              <Money amount={79} showTaxType="HT" /> <span className="text-xs font-normal text-on-surface-variant">/ mois</span>
            </p>
            <p className="text-xs text-on-surface-variant mt-1">
              Gestion interne complète · 1er mois gratuit · Sans engagement · 0 DT installation
            </p>
          </div>
          <div className="rounded-2xl p-4 border-2 border-[#f95d00] bg-[#f95d00]/5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#f95d00]">Pack Pro</p>
              <span className="px-2 py-0.5 rounded-full bg-[#f95d00] text-white text-xs font-bold">Recommandé</span>
            </div>
            <p className="font-sora font-extrabold text-xl text-[#100f0d] mt-1">
              <Money amount={149} showTaxType="HT" /> <span className="text-xs font-normal text-on-surface-variant">/ mois</span>
            </p>
            <p className="text-xs text-on-surface-variant mt-1">
              Tout Essentiel + Mise en avant Landing Page + Visibilité Marketplace + Support prioritaire
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/admin/settings?tab=abonnement"
            style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-bold text-sm hover:opacity-95 transition no-underline"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>workspace_premium</span>
            Découvrir les offres & débloquer
          </Link>
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm border border-outline-variant/30 text-primary hover:bg-surface-container-low transition no-underline"
          >
            Retour à Aujourd&apos;hui
          </Link>
        </div>
      </div>
    </div>
  );
}
