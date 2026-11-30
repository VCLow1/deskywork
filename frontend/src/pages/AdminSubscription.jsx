// pages/AdminSubscription.jsx — Paramètres > Mon abonnement DESKYWORK - VC LOW
// UX fluide : carte synthèse offre active, comptes à rebours briques, sélecteur comparatif
// avec panneau détaillé interactif (PackDetailPanel), modale de confirmation avec note,
// historique des demandes et factures/devis VC LOW en PDF.
import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import PortalLayout from '../components/layout/PortalLayout';
import { useSessionUser } from '../hooks/useSessionUser';
import { tenantAdminApi } from '../services/api';
import { formatDateDMY } from '../utils/format';
import Money from '../components/common/Money';
import PackDetailPanel from '../components/packs/PackDetailPanel';
import PremiumQuoteSimulator from '../components/landing/PremiumQuoteSimulator';
import { PLANS, SUBSCRIPTION_STATUS_LABELS } from '../config/plans';
import { quarterlySavings } from '../config/packUi';

function Gauge({ label, used, max, icon }) {
  const unlimited = max === null || max === undefined || Number(max) >= 9999;
  const pct = unlimited ? 100 : Math.min(100, Math.round(((used || 0) / Math.max(1, max)) * 100));
  const near = !unlimited && pct >= 85;
  return (
    <div className="p-4 rounded-2xl bg-surface-container-low/50 border border-outline-variant/10">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold text-on-surface-variant flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 17 }}>{icon}</span>
          {label}
        </span>
        <span className="font-sora font-bold text-sm text-primary">
          {used || 0} / {unlimited ? 'Illimité' : max}
        </span>
      </div>
      <div className="h-2 rounded-full bg-surface-container overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: unlimited ? '100%' : `${pct}%`,
            background: unlimited ? '#2fbe8f' : near ? '#ba1a1a' : '#f95d00',
          }}
        />
      </div>
    </div>
  );
}

const STATUS_BADGE_STYLE = {
  trial: 'bg-amber-100 text-amber-900',
  active: 'bg-emerald-100 text-emerald-800',
  pending_payment: 'bg-orange-100 text-orange-900',
  expired: 'bg-red-100 text-red-800',
  suspended: 'bg-red-100 text-red-800',
};

export default function AdminSubscription({ session, embedded = false }) {
  const { userId, email, metadata } = useSessionUser(session);
  const profile = useMemo(
    () => (userId ? { id: userId, email, role: metadata.role || 'admin', prenom: metadata.prenom || '', nom: metadata.nom || '', ...metadata } : null),
    [userId, email, metadata]
  );

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [inspectedPack, setInspectedPack] = useState(null); // Pack sélectionné pour voir ses détails complets
  const [confirmPack, setConfirmPack] = useState(null);     // Modale confirmation avec message optionnel
  const [upgradeNote, setUpgradeNote] = useState('');
  const [requestingPack, setRequestingPack] = useState(null);
  const [showCustomSimulator, setShowCustomSimulator] = useState(false);

  const loadSub = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await tenantAdminApi.getSubscription();
      setData(res);
      if (res?.entitlements?.billing_cycle === 'quarterly') {
        setBillingCycle('quarterly');
      }
    } catch (e) {
      setError(e.message || 'Erreur lors du chargement de votre abonnement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSub();
  }, []);

  const handleConfirmUpgrade = async () => {
    if (!confirmPack) return;
    setRequestingPack(confirmPack);
    setError('');
    setMsg('');
    try {
      const res = await tenantAdminApi.requestPackUpgrade({
        target_pack: confirmPack,
        billing_cycle: billingCycle,
        note: upgradeNote.trim(),
      });
      setMsg(res.message);
      setConfirmPack(null);
      setUpgradeNote('');
      await loadSub();
    } catch (err) {
      setError(err.message);
    } finally {
      setRequestingPack(null);
    }
  };

  const entitlements = data?.entitlements || null;
  const activePlanCode = entitlements?.plan_code || data?.pack?.key || 'essentiel';
  const activePlanMeta = PLANS[activePlanCode] || PLANS.essentiel;
  const subStatus = entitlements?.subscription_status || 'active';
  const invoices = data?.invoices || [];
  const quotesInvoices = data?.quotes_invoices || [];
  const upgradeRequests = data?.tenant?.upgrade_requests || [];
  const commissionSummary = data?.commission_summary || null;

  const content = (
    <div>
      {!embedded && (
        <div className="mb-6">
          <h1 className="font-sora font-bold text-2xl sm:text-3xl text-primary">Mon abonnement DESKYWORK</h1>
          <p className="text-sm text-on-surface-variant">
            Consultez votre offre active VC LOW, comparez les modules et basculez d&apos;offre en toute fluidité.
          </p>
        </div>
      )}

      {error && <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>}
      {msg && <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">{msg}</div>}

      {loading ? (
        <div className="bg-surface-container-lowest rounded-3xl p-8 text-center text-sm text-on-surface-variant">Chargement…</div>
      ) : (
        <div className="space-y-6">
          {/* 1. Carte Offre Active + Statut + Jauges */}
          <div className="bg-surface-container-lowest rounded-3xl p-6 border border-outline-variant/15 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#f95d00]/12 text-[#f95d00] text-xs font-bold">
                    Offre active
                  </span>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${STATUS_BADGE_STYLE[subStatus] || 'bg-stone-100 text-stone-700'}`}>
                    {SUBSCRIPTION_STATUS_LABELS[subStatus] || subStatus}
                  </span>
                  {entitlements?.is_featured_landing && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-800 text-xs font-bold border border-emerald-500/30">
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>verified</span>
                      Badge Landing Page : {entitlements.featured_badge || 'Recommandé'}
                    </span>
                  )}
                </div>

                <h2 className="font-sora font-bold text-2xl text-primary">
                  {activePlanMeta.name}
                  {activePlanCode !== 'premium_custom' && (
                    <>
                      {' — '}
                      <Money
                        amount={entitlements?.billing_cycle === 'quarterly' ? activePlanMeta.prix_trimestriel_ht : activePlanMeta.prix_mensuel_ht}
                        showTaxType="HT"
                      />{' '}
                      <span className="text-sm font-normal text-on-surface-variant">
                        / {entitlements?.billing_cycle === 'quarterly' ? 'trimestre' : 'mois'} (TVA 19%)
                      </span>
                    </>
                  )}
                </h2>

                {entitlements?.is_in_trial && entitlements?.trial_ends_at && (
                  <p className="text-xs font-semibold text-amber-800 mt-1">
                    1er mois d&apos;essai gratuit en cours — fin le {formatDateDMY(entitlements.trial_ends_at)} ({entitlements.trial_days_left} jour(s) restant(s)).
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:items-end gap-2 text-xs text-on-surface-variant">
                <p>Frais d&apos;installation : <strong className="text-emerald-700">Gratuit (0,000 DT)</strong> · <strong>Sans engagement</strong></p>
                {entitlements?.featured_until && (
                  <p>Mise en avant jusqu&apos;au : <strong className="text-[#f95d00]">{formatDateDMY(entitlements.featured_until)}</strong></p>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedPack((prev) => (prev === activePlanCode ? null : activePlanCode))}
                  className="px-3.5 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-[#100f0d] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>
                    {inspectedPack === activePlanCode ? 'expand_less' : 'visibility'}
                  </span>
                  {inspectedPack === activePlanCode ? 'Masquer les droits inclus' : 'Voir tous les droits de mon offre'}
                </button>
              </div>
            </div>

            {/* Détail des briques actives */}
            {(entitlements?.active_addons?.length > 0 || activePlanCode === 'premium_custom') && (
              <div className="pt-4 border-t border-outline-variant/15 space-y-3">
                <h3 className="font-sora font-bold text-sm text-[#100f0d] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 18 }}>extension</span>
                  Briques modulaires actives &amp; comptes à rebours
                </h3>
                {entitlements?.active_addons?.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {entitlements.active_addons.map((addon) => (
                      <div key={addon.id} className="p-4 rounded-2xl border border-[#f95d00]/25 bg-[#f95d00]/[0.03] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-sora font-bold text-xs text-[#100f0d]">{addon.label}</span>
                          {addon.is_auto_coupled ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">Offert</span>
                          ) : addon.valid_to ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#f95d00] text-white text-xs font-bold">
                              J-{addon.days_remaining}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-on-surface-variant">
                          {addon.fee_ht > 0 ? (
                            <>Honoraires VC LOW : <strong className="text-[#100f0d]"><Money amount={addon.fee_ht} showTaxType="HT" /></strong></>
                          ) : addon.booking_billing_model === 'commission_10' ? (
                            <strong>0,000 DT fixe + 10% commission</strong>
                          ) : (
                            <strong className="text-emerald-700">Inclus gratuitement (couplage 20j/30j)</strong>
                          )}
                        </p>
                        {addon.budget_media_ht > 0 && (
                          <p className="text-xs text-amber-900 font-semibold">
                            Budget média Meta isolé : <Money amount={addon.budget_media_ht} />
                          </p>
                        )}
                        {addon.valid_to && (
                          <p className="text-xs text-on-surface-variant">
                            Expiration : <strong>{formatDateDMY(addon.valid_to)}</strong>
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-on-surface-variant">
                    Aucune brique active pour le moment. Utilisez le simulateur ci-dessous pour activer une campagne ou le Module Réservation Seul.
                  </p>
                )}
              </div>
            )}

            {/* Compteur transparent commission 10% si modèle commission actif */}
            {entitlements?.booking_billing_model === 'commission_10' && commissionSummary && (
              <div className="p-4 rounded-2xl border border-[#f95d00]/30 bg-[#f95d00]/5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <p className="text-xs font-semibold text-on-surface-variant uppercase">Réservations confirmées ({commissionSummary.period_label})</p>
                  <p className="font-sora font-extrabold text-xl text-[#100f0d] mt-1">{commissionSummary.confirmed_bookings_count}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-on-surface-variant uppercase">Volume apporté par DeskyWork</p>
                  <p className="font-sora font-extrabold text-xl text-[#100f0d] mt-1"><Money amount={commissionSummary.gross_revenue_ttc} /></p>
                </div>
                <div>
                  <p className="text-xs font-bold text-[#f95d00] uppercase">Commission due (10% HT)</p>
                  <p className="font-sora font-extrabold text-xl text-[#f95d00] mt-1"><Money amount={commissionSummary.commission_due_ht} showTaxType="HT" /></p>
                </div>
              </div>
            )}

            {/* Jauges d'utilisation */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Gauge label="Espaces & Ressources" used={data?.usage?.espaces?.used} max={data?.usage?.espaces?.max} icon="meeting_room" />
              <Gauge label="Membres actifs" used={data?.usage?.membres?.used} max={data?.usage?.membres?.max} icon="group" />
              <Gauge label="Comptes Staff" used={data?.usage?.staff?.used} max={data?.usage?.staff?.max} icon="badge" />
            </div>
          </div>

          {/* Suivi des demandes en cours */}
          {upgradeRequests.length > 0 && (
            <div className="rounded-3xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-sora font-bold text-sm text-[#100f0d] flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 18 }}>pending_actions</span>
                  Dernière demande d&apos;évolution : {upgradeRequests[0].target_label}
                </p>
                <p className="text-xs text-stone-700">
                  Référence <strong>{upgradeRequests[0].id}</strong> · Envoyée le {formatDateDMY(upgradeRequests[0].created_at)} · Statut :{' '}
                  <strong className="uppercase text-[#f95d00]">{upgradeRequests[0].statut}</strong>
                </p>
              </div>
            </div>
          )}

          {/* 2. Grille interactive des 3 offres VC LOW */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-sora font-bold text-lg text-[#100f0d]">Comparer les offres &amp; évoluer</h2>
                <p className="text-xs text-on-surface-variant">
                  Cliquez sur « Explorer en détail » pour consulter tous les modules, l&apos;échéancier et les économies avant de confirmer.
                </p>
              </div>
              <div className="inline-flex rounded-full p-1 bg-surface-container-low border border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    billingCycle === 'monthly' ? 'bg-[#f95d00] text-white' : 'text-on-surface-variant'
                  }`}
                >
                  Mensuel
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('quarterly')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    billingCycle === 'quarterly' ? 'bg-[#f95d00] text-white' : 'text-on-surface-variant'
                  }`}
                >
                  Trimestriel (-11% à -13%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[PLANS.essentiel, PLANS.pro, PLANS.premium_custom].map((p) => {
                const isCurrent = p.key === activePlanCode;
                const isCustom = p.key === 'premium_custom';
                const isInspected = inspectedPack === p.key;
                const priceHt = billingCycle === 'quarterly' ? p.prix_trimestriel_ht : p.prix_mensuel_ht;
                const sav = quarterlySavings(p.key);
                return (
                  <div
                    key={p.key}
                    className={`rounded-3xl p-5 border flex flex-col justify-between transition-all ${
                      isInspected
                        ? 'bg-surface-container-lowest border-2 border-[#f95d00] ring-4 ring-[#f95d00]/15'
                        : p.highlighted
                          ? 'bg-surface-container-lowest border-2 border-[#f95d00]'
                          : isCurrent
                            ? 'bg-surface-container-lowest border-[#100f0d]'
                            : 'bg-surface-container-lowest border-outline-variant/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h3 className="font-sora font-bold text-lg text-[#100f0d]">{p.name}</h3>
                        {isCurrent ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">Actuel</span>
                        ) : p.badge ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#f95d00] text-white text-xs font-bold">{p.badge}</span>
                        ) : null}
                      </div>

                      <p className="text-xs text-on-surface-variant mb-3">{p.tagline}</p>

                      <div className="mb-4">
                        {isCustom ? (
                          <p className="font-sora font-extrabold text-xl text-[#f95d00]">
                            À la carte / Sur devis
                          </p>
                        ) : (
                          <div>
                            <p className="font-sora font-extrabold text-2xl text-[#f95d00]">
                              <Money amount={priceHt} showTaxType="HT" />{' '}
                              <span className="text-xs font-normal text-on-surface-variant">
                                / {billingCycle === 'quarterly' ? 'trimestre' : 'mois'}
                              </span>
                            </p>
                            <p className="text-xs text-on-surface-variant mt-0.5">
                              soit <Money amount={billingCycle === 'quarterly' ? p.prix_trimestriel_ttc : p.prix_mensuel_ttc} showTaxType="TTC" />
                              {billingCycle === 'quarterly' && sav.amount > 0 && (
                                <span className="ml-1.5 text-emerald-700 font-bold">(-{sav.pct}%)</span>
                              )}
                            </p>
                          </div>
                        )}
                      </div>

                      <ul className="space-y-2 mb-5">
                        {(p.features || []).map((f, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-[#100f0d]">
                            <span className="material-symbols-outlined text-emerald-600 mt-0.5" style={{ fontSize: 16 }}>
                              check_circle
                            </span>
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setInspectedPack((prev) => (prev === p.key ? null : p.key))}
                        className="w-full py-2 rounded-xl border border-outline-variant/25 bg-surface-container-low/70 hover:bg-surface-container text-xs font-bold text-[#100f0d] cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>
                          {isInspected ? 'expand_less' : 'info'}
                        </span>
                        {isInspected ? 'Masquer les détails' : 'Explorer en détail'}
                      </button>

                      {isCustom ? (
                        <button
                          type="button"
                          onClick={() => setShowCustomSimulator((v) => !v)}
                          style={{ backgroundColor: '#100f0d', color: '#ffffff' }}
                          className="w-full py-2.5 rounded-xl font-bold text-xs sm:text-sm hover:opacity-95 cursor-pointer"
                        >
                          {showCustomSimulator ? 'Masquer le simulateur' : 'Composer un devis sur mesure'}
                        </button>
                      ) : !isCurrent ? (
                        <button
                          type="button"
                          disabled={requestingPack === p.key}
                          onClick={() => setConfirmPack(p.key)}
                          style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                          className="w-full py-2.5 rounded-xl font-bold text-xs sm:text-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
                        >
                          Passer au Pack {p.name}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Panneau détaillé fluide après clic sur "Explorer en détail" */}
            {inspectedPack && (
              <div className="pt-2">
                <PackDetailPanel
                  planKey={inspectedPack}
                  billingCycle={billingCycle}
                  onBillingCycleChange={setBillingCycle}
                  onPlanChange={setInspectedPack}
                  compact
                  continueLabel={
                    inspectedPack === 'premium_custom'
                      ? 'Ouvrir le simulateur à la carte'
                      : inspectedPack === activePlanCode
                        ? undefined
                        : `Demander le Pack ${PLANS[inspectedPack]?.name}`
                  }
                  onContinue={
                    inspectedPack === 'premium_custom'
                      ? () => setShowCustomSimulator(true)
                      : inspectedPack === activePlanCode
                        ? null
                        : () => setConfirmPack(inspectedPack)
                  }
                  secondaryAction={
                    <button
                      type="button"
                      onClick={() => setInspectedPack(null)}
                      className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      Fermer l&apos;aperçu
                    </button>
                  }
                />
              </div>
            )}

            {showCustomSimulator && (
              <div className="pt-2">
                <PremiumQuoteSimulator
                  mode="admin"
                  defaultEstablishment={data?.tenant?.nom || ''}
                  onSubmitted={() => {
                    setMsg('Demande de devis Premium Sur Devis envoyée à votre gestionnaire VC LOW.');
                    loadSub();
                  }}
                />
              </div>
            )}
          </div>

          {/* 3. Factures & Devis Éditeur VC LOW */}
          <div className="bg-surface-container-lowest rounded-3xl p-5 border border-outline-variant/15">
            <h2 className="font-sora font-bold text-base text-[#100f0d] mb-3">Factures &amp; Devis Éditeur VC LOW</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr style={{ backgroundColor: '#f95d00', color: '#ffffff' }} className="text-xs uppercase tracking-wider">
                    <th className="py-3 px-4 rounded-tl-xl">Référence</th>
                    <th className="py-3 px-4">Type / Offre</th>
                    <th className="py-3 px-4">Honoraires HT</th>
                    <th className="py-3 px-4">TTC (TVA 19%)</th>
                    <th className="py-3 px-4">Budget Média Meta</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-right rounded-tr-xl">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10">
                  {quotesInvoices.map((q) => (
                    <tr key={q.id || q.numero} className="hover:bg-surface-container-low/40">
                      <td className="py-3 px-4 font-mono font-bold text-[#100f0d]">{q.numero}</td>
                      <td className="py-3 px-4 text-xs">
                        <span className="font-bold uppercase">{q.doc_type === 'facture' ? 'Facture' : 'Devis'}</span>
                        {' · '}
                        {PLANS[q.plan_code]?.name || q.plan_code}
                      </td>
                      <td className="py-3 px-4 font-semibold"><Money amount={q.service_net_ht ?? q.service_subtotal_ht} /></td>
                      <td className="py-3 px-4 font-bold text-[#f95d00]"><Money amount={q.service_ttc} /></td>
                      <td className="py-3 px-4 text-xs">
                        {Number(q.budget_media_ht || 0) > 0 ? <Money amount={q.budget_media_ht} /> : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-stone-100 text-stone-800 uppercase">
                          {q.statut}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => tenantAdminApi.downloadDeskyInvoicePdf(q.id || q.numero)}
                          className="px-3 py-1.5 rounded-xl bg-surface-container-low text-xs font-semibold hover:bg-surface-container inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>download</span>
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-surface-container-low/40">
                      <td className="py-3 px-4 font-mono font-bold text-[#100f0d]">{inv.numero}</td>
                      <td className="py-3 px-4 text-xs capitalize">Facture · {inv.pack} ({inv.periode})</td>
                      <td className="py-3 px-4 font-semibold"><Money amount={inv.montant_ht ?? inv.montant} /></td>
                      <td className="py-3 px-4 font-bold text-[#f95d00]"><Money amount={inv.montant_ttc ?? inv.montant} /></td>
                      <td className="py-3 px-4 text-xs">
                        {Number(inv.budget_media_ht || 0) > 0 ? <Money amount={inv.budget_media_ht} /> : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          inv.statut === 'Payée'
                            ? 'bg-emerald-100 text-emerald-800'
                            : inv.statut === 'En retard'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}>
                          {inv.statut}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => tenantAdminApi.downloadDeskyInvoicePdf(inv.id)}
                          className="px-3 py-1.5 rounded-xl bg-surface-container-low text-xs font-semibold hover:bg-surface-container inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>download</span>
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modale fluide de confirmation de changement d'offre */}
      {typeof document !== 'undefined' && confirmPack && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(16,15,13,0.6)' }}
          onClick={() => setConfirmPack(null)}
        >
          <div
            className="bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#f95d00]/12 text-[#f95d00] text-xs font-bold uppercase">
                  Confirmation
                </span>
                <h3 className="font-sora font-bold text-xl text-[#100f0d] mt-1">
                  Passer au Pack {PLANS[confirmPack]?.name}
                </h3>
              </div>
              <button type="button" onClick={() => setConfirmPack(null)} className="text-stone-400 hover:text-stone-700 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#f6f4f1] space-y-2 text-xs">
              <div className="flex justify-between">
                <span>Périodicité sélectionnée</span>
                <strong className="text-[#100f0d]">{billingCycle === 'quarterly' ? 'Trimestriel' : 'Mensuel'}</strong>
              </div>
              <div className="flex justify-between">
                <span>Montant HT</span>
                <strong className="text-[#f95d00]">
                  <Money
                    amount={billingCycle === 'quarterly' ? PLANS[confirmPack]?.prix_trimestriel_ht : PLANS[confirmPack]?.prix_mensuel_ht}
                    showTaxType="HT"
                  />
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Montant TTC (TVA 19%)</span>
                <strong>
                  <Money
                    amount={billingCycle === 'quarterly' ? PLANS[confirmPack]?.prix_trimestriel_ttc : PLANS[confirmPack]?.prix_mensuel_ttc}
                    showTaxType="TTC"
                  />
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                Précision pour l&apos;équipe VC LOW (optionnel)
              </label>
              <textarea
                rows={2}
                value={upgradeNote}
                onChange={(e) => setUpgradeNote(e.target.value)}
                placeholder="Ex : souhait d'activation immédiate ou question sur la facturation…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-[#f95d00]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPack(null)}
                className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={Boolean(requestingPack)}
                onClick={handleConfirmUpgrade}
                style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                className="px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {requestingPack ? 'Envoi…' : 'Envoyer la demande de changement'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );

  return embedded ? content : <PortalLayout profile={profile}>{content}</PortalLayout>;
}
