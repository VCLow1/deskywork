// components/landing/PremiumQuoteSimulator.jsx — Simulateur interactif "Pack Premium Sur Devis / À la Carte"
// Calcule en temps réel : briques 10j/20j/30j, couplage gratuit 20j/30j, remise groupée 10%-15%
// (uniquement sur honoraires VC LOW), TVA 19% et isolation stricte du budget publicitaire Meta Ads.
import React, { useMemo, useState } from 'react';
import { calculateVcLowQuote } from '../../config/plans';
import { guestApi, tenantAdminApi } from '../../services/api';
import Money from '../common/Money';

const LANDING_OPTIONS = [
  { days: 10, price: 70, tag: 'Flash 10j' },
  { days: 20, price: 120, tag: '20j · Réservation offerte' },
  { days: 30, price: 160, tag: '30j · Réservation offerte' },
];

const SPONSORING_OPTIONS = [
  { days: 10, price: 120, tag: 'Campagne 10j' },
  { days: 20, price: 200, tag: '20j · Réservation offerte' },
  { days: 30, price: 280, tag: '30j · Réservation offerte' },
];

export default function PremiumQuoteSimulator({
  mode = 'public', // 'public' (Landing/Partenaires) | 'admin' (AdminSubscription)
  defaultEstablishment = '',
  defaultCity = '',
  defaultEmail = '',
  defaultPhone = '',
  onSubmitted = null,
}) {
  const [landingEnabled, setLandingEnabled] = useState(true);
  const [landingDays, setLandingDays] = useState(20);
  const [sponsoringEnabled, setSponsoringEnabled] = useState(false);
  const [sponsoringDays, setSponsoringDays] = useState(20);
  const [budgetMediaHt, setBudgetMediaHt] = useState(150);
  const [bookingEnabled, setBookingEnabled] = useState(false);
  const [bookingModel, setBookingModel] = useState('fixed_49');

  // Coordonnées (mode public uniquement)
  const [nomEtablissement, setNomEtablissement] = useState(defaultEstablishment);
  const [ville, setVille] = useState(defaultCity);
  const [nomContact, setNomContact] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [telephone, setTelephone] = useState(defaultPhone);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedQuote, setSubmittedQuote] = useState(null);

  const quote = useMemo(
    () =>
      calculateVcLowQuote({
        plan_code: 'premium_custom',
        landing_enabled: landingEnabled,
        landing_days: landingDays,
        sponsoring_enabled: sponsoringEnabled,
        sponsoring_days: sponsoringDays,
        budget_media_ht: sponsoringEnabled ? Number(budgetMediaHt || 0) : 0,
        booking_enabled: bookingEnabled,
        booking_model: bookingModel,
      }),
    [landingEnabled, landingDays, sponsoringEnabled, sponsoringDays, budgetMediaHt, bookingEnabled, bookingModel]
  );

  const hasSelection = landingEnabled || sponsoringEnabled || bookingEnabled;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!hasSelection) {
      setError('Sélectionnez au moins une brique pour générer votre estimation.');
      return;
    }

    setSubmitting(true);
    try {
      let res;
      if (mode === 'admin') {
        res = await tenantAdminApi.requestPackUpgrade({
          target_pack: 'premium_custom',
          billing_cycle: 'custom',
          landing_enabled: landingEnabled,
          landing_days: landingDays,
          sponsoring_enabled: sponsoringEnabled,
          sponsoring_days: sponsoringDays,
          budget_media_ht: sponsoringEnabled ? Number(budgetMediaHt || 0) : 0,
          booking_enabled: bookingEnabled || quote.auto_coupled_booking,
          booking_model: quote.effective_booking_model,
          note: notes,
        });
      } else {
        if (!nomEtablissement.trim() || !email.trim()) {
          setError("Veuillez indiquer le nom de l'établissement et votre adresse e-mail.");
          setSubmitting(false);
          return;
        }
        res = await guestApi.submitCustomQuote({
          nom_etablissement: nomEtablissement.trim(),
          ville: ville.trim(),
          nom_contact: nomContact.trim(),
          email: email.trim(),
          telephone: telephone.trim(),
          notes: notes.trim(),
          plan_code: 'premium_custom',
          landing_enabled: landingEnabled,
          landing_days: landingDays,
          sponsoring_enabled: sponsoringEnabled,
          sponsoring_days: sponsoringDays,
          budget_media_ht: sponsoringEnabled ? Number(budgetMediaHt || 0) : 0,
          booking_enabled: bookingEnabled || quote.auto_coupled_booking,
          booking_model: quote.effective_booking_model,
        });
      }
      setSubmittedQuote(res.quote || { numero: res.request?.id || 'DEVIS-ENVOYE' });
      if (typeof onSubmitted === 'function') onSubmitted(res);
    } catch (err) {
      setError(err.message || "Erreur lors de l'envoi de la demande de devis.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[#f95d00]/25 bg-white shadow-sm overflow-hidden">
      {/* Header simulateur */}
      <div className="px-6 py-5 bg-[#100f0d] text-white flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#f95d00] text-white text-xs font-bold uppercase tracking-wider mb-1.5">
            Simulateur Sur Mesure · VC LOW
          </span>
          <h3 className="font-sora font-bold text-lg sm:text-xl text-white">
            Composez votre Pack Premium À la Carte
          </h3>
          <p className="text-xs text-white/75 mt-0.5">
            Idéal pour les grands coworkings déjà équipés d&apos;un logiciel interne : activez uniquement vos briques d&apos;acquisition et de réservation.
          </p>
        </div>
        <div className="text-right text-xs text-white/80">
          <p className="font-semibold text-[#f95d00]">Remise groupée 10% à 15%</p>
          <p>sur les honoraires VC LOW (2 ou 3 briques)</p>
        </div>
      </div>

      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Colonne gauche : sélection des 3 briques */}
        <div className="lg:col-span-7 space-y-4">
          {/* Brique 1 : Mise en avant Landing Page */}
          <div className={`rounded-2xl p-4 border-2 transition ${landingEnabled ? 'border-[#f95d00] bg-[#f95d00]/[0.03]' : 'border-stone-200 bg-stone-50/50'}`}>
            <div className="flex items-start justify-between gap-3">
              <label className="flex items-start gap-3 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={landingEnabled}
                  onChange={(e) => setLandingEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#f95d00] rounded"
                />
                <div>
                  <span className="font-sora font-bold text-sm text-[#100f0d] block">
                    1. Brique Mise en avant Landing Page
                  </span>
                  <span className="text-xs text-stone-600 block mt-0.5">
                    Affichage en section « À la une / Recommandés », badge « Sponsorisé » & statistiques Visibilité Marketplace.
                  </span>
                </div>
              </label>
              <span className="text-xs font-bold text-[#f95d00] shrink-0">dès 70,000 DT HT</span>
            </div>

            {landingEnabled && (
              <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-stone-200/80">
                {LANDING_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => setLandingDays(opt.days)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      landingDays === opt.days
                        ? 'border-[#f95d00] bg-[#f95d00] text-white'
                        : 'border-stone-200 bg-white text-[#100f0d] hover:border-[#f95d00]/50'
                    }`}
                  >
                    <p className="font-sora font-bold text-sm">{opt.days} jours</p>
                    <p className={`text-xs font-bold mt-0.5 ${landingDays === opt.days ? 'text-white' : 'text-[#f95d00]'}`}>
                      {opt.price},000 DT HT
                    </p>
                    {opt.days >= 20 && (
                      <p className={`text-xs mt-0.5 ${landingDays === opt.days ? 'text-white/90' : 'text-emerald-700 font-semibold'}`}>
                        + Réservation offerte
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Brique 2 : Sponsoring Facebook & Instagram */}
          <div className={`rounded-2xl p-4 border-2 transition ${sponsoringEnabled ? 'border-[#f95d00] bg-[#f95d00]/[0.03]' : 'border-stone-200 bg-stone-50/50'}`}>
            <div className="flex items-start justify-between gap-3">
              <label className="flex items-start gap-3 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={sponsoringEnabled}
                  onChange={(e) => setSponsoringEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#f95d00] rounded"
                />
                <div>
                  <span className="font-sora font-bold text-sm text-[#100f0d] block">
                    2. Brique Sponsoring Facebook &amp; Instagram (Meta Ads)
                  </span>
                  <span className="text-xs text-stone-600 block mt-0.5">
                    Création, ciblage local et pilotage de campagnes par VC LOW (honoraires distincts du budget pub Meta).
                  </span>
                </div>
              </label>
              <span className="text-xs font-bold text-[#f95d00] shrink-0">dès 120,000 DT HT</span>
            </div>

            {sponsoringEnabled && (
              <div className="mt-3 pt-3 border-t border-stone-200/80 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {SPONSORING_OPTIONS.map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setSponsoringDays(opt.days)}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        sponsoringDays === opt.days
                          ? 'border-[#f95d00] bg-[#f95d00] text-white'
                          : 'border-stone-200 bg-white text-[#100f0d] hover:border-[#f95d00]/50'
                      }`}
                    >
                      <p className="font-sora font-bold text-sm">{opt.days} jours</p>
                      <p className={`text-xs font-bold mt-0.5 ${sponsoringDays === opt.days ? 'text-white' : 'text-[#f95d00]'}`}>
                        {opt.price},000 DT HT
                      </p>
                      {opt.days >= 20 && (
                        <p className={`text-xs mt-0.5 ${sponsoringDays === opt.days ? 'text-white/90' : 'text-emerald-700 font-semibold'}`}>
                          + Réservation offerte
                        </p>
                      )}
                    </button>
                  ))}
                </div>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300/70">
                  <label className="block text-xs font-bold text-amber-950 mb-1">
                    Budget média publicitaire Meta estimé (DT) — strictement isolé des honoraires VC LOW
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min="0"
                      step="10"
                      value={budgetMediaHt}
                      onChange={(e) => setBudgetMediaHt(Math.max(0, Number(e.target.value) || 0))}
                      className="w-40 px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm font-bold text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                    />
                    <span className="text-xs text-amber-900">
                      Budget pub pur payé pour Meta Ads — jamais remisé, jamais mélangé aux honoraires VC LOW.
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Brique 3 : Module Réservation Seul */}
          <div className={`rounded-2xl p-4 border-2 transition ${
            quote.auto_coupled_booking
              ? 'border-emerald-500 bg-emerald-50/60'
              : bookingEnabled
                ? 'border-[#f95d00] bg-[#f95d00]/[0.03]'
                : 'border-stone-200 bg-stone-50/50'
          }`}>
            <div className="flex items-start justify-between gap-3">
              <label className="flex items-start gap-3 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={quote.auto_coupled_booking || bookingEnabled}
                  disabled={quote.auto_coupled_booking}
                  onChange={(e) => setBookingEnabled(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#f95d00] rounded"
                />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-sora font-bold text-sm text-[#100f0d]">
                      3. Brique Module Réservation Seul
                    </span>
                    {quote.auto_coupled_booking && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold">
                        OFFERT automatiquement (campagne 20j/30j)
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-stone-600 block mt-0.5">
                    Débloque Aujourd&apos;hui allégé, Réservations (Agenda, Plan 2D Live, Check-in/Check-out) et Espaces.
                    Les modules Membres, Abonnements, Finance complète et Formations restent verrouillés.
                  </span>
                </div>
              </label>
              <span className={`text-xs font-bold shrink-0 ${quote.auto_coupled_booking ? 'text-emerald-700' : 'text-[#f95d00]'}`}>
                {quote.auto_coupled_booking ? 'Gratuit (0 DT)' : '49 DT/mois ou 10%'}
              </span>
            </div>

            {!quote.auto_coupled_booking && bookingEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 pt-3 border-t border-stone-200/80">
                <button
                  type="button"
                  onClick={() => setBookingModel('fixed_49')}
                  className={`p-3 rounded-xl border text-left transition ${
                    bookingModel === 'fixed_49'
                      ? 'border-[#f95d00] bg-[#f95d00] text-white'
                      : 'border-stone-200 bg-white text-[#100f0d]'
                  }`}
                >
                  <p className="font-sora font-bold text-sm">Forfait fixe mensuel</p>
                  <p className={`text-xs font-bold mt-0.5 ${bookingModel === 'fixed_49' ? 'text-white' : 'text-[#f95d00]'}`}>
                    49,000 DT HT / mois · 0% commission
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setBookingModel('commission_10')}
                  className={`p-3 rounded-xl border text-left transition ${
                    bookingModel === 'commission_10'
                      ? 'border-[#f95d00] bg-[#f95d00] text-white'
                      : 'border-stone-200 bg-white text-[#100f0d]'
                  }`}
                >
                  <p className="font-sora font-bold text-sm">Modèle à la performance</p>
                  <p className={`text-xs font-bold mt-0.5 ${bookingModel === 'commission_10' ? 'text-white' : 'text-[#f95d00]'}`}>
                    0,000 DT fixe + 10% / réservation confirmée
                  </p>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Colonne droite : récapitulatif financier millimes + formulaire d'envoi */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-stone-200 bg-[#f6f4f1] p-5 space-y-4 sticky top-24">
            <h4 className="font-sora font-bold text-base text-[#100f0d] flex items-center justify-between">
              <span>Estimation en direct</span>
              <span className="text-xs font-semibold text-stone-500">TVA {quote.tva_pct}%</span>
            </h4>

            <div className="space-y-2 text-xs">
              {quote.lines.filter((l) => l.category !== 'budget_media').map((l, i) => (
                <div key={i} className="flex items-start justify-between gap-2 py-1.5 border-b border-stone-200/80">
                  <span className="text-[#100f0d] font-medium">{l.label}</span>
                  <span className="font-bold text-[#100f0d] shrink-0">
                    {l.amount_ht === 0 ? (
                      <span className="text-emerald-700">Offert / 0 DT</span>
                    ) : (
                      <Money amount={l.amount_ht} showTaxType="HT" />
                    )}
                  </span>
                </div>
              ))}
              {!hasSelection && (
                <p className="text-xs text-stone-500 py-2">Cochez au moins une brique à gauche pour voir le détail.</p>
              )}
            </div>

            <div className="space-y-1.5 pt-1 text-xs">
              <div className="flex justify-between text-stone-700">
                <span>Sous-total honoraires VC LOW HT</span>
                <span className="font-bold"><Money amount={quote.service_subtotal_ht} /></span>
              </div>
              {quote.discount_pct > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Remise groupée (-{quote.discount_pct}% hors budget média)</span>
                  <span>- <Money amount={quote.discount_amount_ht} /></span>
                </div>
              )}
              <div className="flex justify-between text-stone-700">
                <span>Honoraires nets VC LOW HT</span>
                <span className="font-bold"><Money amount={quote.service_net_ht} /></span>
              </div>
              <div className="flex justify-between text-stone-700">
                <span>TVA ({quote.tva_pct}%)</span>
                <span className="font-bold"><Money amount={quote.tva_amount} /></span>
              </div>
              <div className="flex justify-between text-sm font-sora font-extrabold text-[#100f0d] pt-2 border-t border-stone-300">
                <span>Total honoraires VC LOW TTC</span>
                <span className="text-[#f95d00]"><Money amount={quote.service_ttc} /></span>
              </div>
            </div>

            {quote.budget_media_ht > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1">
                <div className="flex justify-between font-bold text-amber-950">
                  <span>Budget Média Meta (isolé)</span>
                  <span><Money amount={quote.budget_media_ht} /></span>
                </div>
                <p className="text-amber-900">
                  Hors honoraires VC LOW · Non soumis à la remise groupée.
                </p>
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#100f0d] text-white flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider">Total estimé</span>
              <span className="font-sora font-extrabold text-lg text-[#f95d00]">
                <Money amount={quote.total_a_regler_ttc} />
              </span>
            </div>

            {submittedQuote ? (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 space-y-2">
                <p className="font-sora font-bold text-sm flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-emerald-700" style={{ fontSize: 18 }}>check_circle</span>
                  Demande de devis envoyée !
                </p>
                <p className="text-xs">
                  Référence : <strong className="font-mono">{submittedQuote.numero}</strong>. Notre équipe VC LOW / DeskyWork vous recontacte sous 24h avec votre devis PDF finalisé.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedQuote(null)}
                  className="text-xs font-bold text-emerald-800 underline"
                >
                  Faire une nouvelle simulation
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-2.5 pt-2 border-t border-stone-200">
                {mode === 'public' && (
                  <>
                    <input
                      type="text"
                      required
                      value={nomEtablissement}
                      onChange={(e) => setNomEtablissement(e.target.value)}
                      placeholder="Nom de votre coworking / centre *"
                      className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={ville}
                        onChange={(e) => setVille(e.target.value)}
                        placeholder="Ville (ex: Tunis, Sousse)"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                      />
                      <input
                        type="text"
                        value={nomContact}
                        onChange={(e) => setNomContact(e.target.value)}
                        placeholder="Nom & Prénom"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="E-mail professionnel *"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                      />
                      <input
                        type="tel"
                        value={telephone}
                        onChange={(e) => setTelephone(e.target.value)}
                        placeholder="Téléphone (+216)"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                      />
                    </div>
                  </>
                )}
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Précisions éventuelles (dates souhaitées, objectifs de campagne…)"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs text-[#100f0d] focus:outline-none focus:border-[#f95d00]"
                />
                {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting || !hasSelection}
                  style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                  className="w-full py-3 rounded-xl font-sora font-bold text-sm hover:opacity-95 transition disabled:opacity-45 flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>request_quote</span>
                  {submitting ? 'Envoi en cours…' : 'Recevoir mon devis personnalisé VC LOW'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
