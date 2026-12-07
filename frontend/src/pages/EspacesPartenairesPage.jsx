// pages/EspacesPartenairesPage.jsx — Parcours partenaire B2B fluide en 2 étapes :
// Étape 1 : Choix du pack (Essentiel / Pro / Premium Sur Devis) + panneau détaillé dynamique
// Étape 2 : Informations de l'établissement (ou Simulateur À la Carte si Premium Sur Devis)
import React, { useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import { guestApi } from '../services/api/guests';
import { PLANS, DEFAULT_TVA_PCT, computeTTC, normalizePlanCode } from '../config/plans';
import { quarterlySavings, nextSteps } from '../config/packUi';
import Money from '../components/common/Money';
import { formatPrice } from '../utils/format';
import PackDetailPanel from '../components/packs/PackDetailPanel';
import PremiumQuoteSimulator from '../components/landing/PremiumQuoteSimulator';
import { gsap, useGSAP, scrollToSection, prefersReducedMotion } from '../lib/gsap';

const TUNISIA_CITIES = [
  'Tunis', 'Ariana', 'Ben Arous', 'Manouba', 'Nabeul', 'Hammamet',
  'Sousse', 'Monastir', 'Mahdia', 'Sfax', 'Bizerte', 'Gabès', 'Gafsa', 'Kairouan',
];

const PACK_CARDS = [
  {
    key: 'essentiel',
    icon: 'rocket_launch',
    highlights: ['Gestion complète interne', 'Fiche établissement publique', '1er mois gratuit · 0 DT installation'],
  },
  {
    key: 'pro',
    icon: 'workspace_premium',
    highlights: ['Tout Essentiel + espaces illimités', 'Visibilité permanente Landing Page', 'Badge Recommandé + Support prioritaire'],
  },
  {
    key: 'premium_custom',
    icon: 'extension',
    highlights: ['Briques indépendantes à la carte', 'Réservation offerte dès 20j/30j', 'Remise groupée jusqu\'à −15%'],
  },
];

export default function EspacesPartenairesPage({ session }) {
  const [searchParams] = useSearchParams();
  const rawPackParam = searchParams.get('pack');
  const rawCycleParam = searchParams.get('cycle');
  const initialPack = rawPackParam ? normalizePlanCode(rawPackParam) : 'pro';
  const initialCycle = rawCycleParam === 'quarterly' ? 'quarterly' : 'monthly';

  const [step, setStep] = useState(rawPackParam ? 2 : 1);
  const [billingCycle, setBillingCycle] = useState(initialCycle);
  const [form, setForm] = useState({
    nom_etablissement: '',
    ville: 'Tunis',
    adresse: '',
    nb_espaces: 5,
    activite: 'coworking',
    pack_saas: initialPack,
    nom_contact: '',
    email: '',
    telephone: '+216 ',
    notes: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  const pageRef = useRef(null);
  const cardsGridRef = useRef(null);
  const billingMountedRef = useRef(false);

  useGSAP(
    () => {
      if (prefersReducedMotion() || !pageRef.current) return;
      const cards = gsap.utils.toArray('.gsap-partner-pack-card', pageRef.current);
      if (cards.length) {
        gsap.fromTo(
          cards,
          { opacity: 0, y: 20 },
          { opacity: 1, y: 0, duration: 0.42, stagger: 0.08, ease: 'power3.out', clearProps: 'transform,opacity' }
        );
      }
    },
    { scope: pageRef, dependencies: [step, Boolean(success)] }
  );

  useGSAP(
    () => {
      if (!billingMountedRef.current) {
        billingMountedRef.current = true;
        return;
      }
      if (prefersReducedMotion() || !pageRef.current) return;
      gsap.fromTo(
        '.gsap-partner-price',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.26, stagger: 0.04, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: pageRef, dependencies: [billingCycle] }
  );

  const selectedPlan = PLANS[form.pack_saas] || PLANS.pro;
  const isCustom = selectedPlan.key === 'premium_custom';
  const isQuarterly = billingCycle === 'quarterly';
  const priceHt = isCustom ? 0 : (isQuarterly ? selectedPlan.prix_trimestriel_ht : selectedPlan.prix_mensuel_ht);
  const priceTtc = computeTTC(priceHt, selectedPlan.tva_pct ?? DEFAULT_TVA_PCT);
  const savings = quarterlySavings(selectedPlan.key);

  const selectPack = (packKey) => {
    setForm((prev) => ({ ...prev, pack_saas: packKey }));
    setError('');
  };

  const goToStep = (nextStep) => {
    setError('');
    setStep(nextStep);
    if (typeof window !== 'undefined') {
      scrollToSection('top', { duration: 0.55 });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.nom_etablissement.trim() || !form.ville.trim() || !form.adresse.trim() || !form.nom_contact.trim() || !form.email.trim() || !form.telephone.trim()) {
      setError('Veuillez remplir tous les champs obligatoires.');
      return;
    }
    setLoading(true);
    try {
      const cycleLabel = isQuarterly ? 'Trimestriel' : 'Mensuel';
      const payload = {
        ...form,
        notes: [
          `Formule : Pack ${selectedPlan.name} (${cycleLabel})`,
          form.notes.trim(),
        ].filter(Boolean).join(' · '),
      };
      const res = await guestApi.submitPartnerRequest(payload);
      setSuccess(res);
      if (typeof window !== 'undefined') scrollToSection('top', { duration: 0.55 });
    } catch (err) {
      setError(err.message || 'Impossible d’envoyer la demande.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={pageRef} className="min-h-screen bg-[#f6f4f1] font-inter text-[#100f0d]">
      <Navbar session={session} activeLink="/espaces-partenaires" />

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6">
        {/* En-tête & Stepper fluide */}
        <div className="mb-8 text-center space-y-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#f95d00]/12 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#f95d00]">
            <span className="material-symbols-outlined text-[16px]">domain</span>
            Espaces Partenaires DESKYWORK · VC LOW
          </span>
          <h1 className="font-sora text-3xl font-extrabold tracking-tight text-[#100f0d] sm:text-4xl">
            Digitalisez et développez votre espace en toute souplesse
          </h1>
          <p className="mx-auto max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
            Comparez les formules, explorez chaque module inclus et lancez votre espace avec 1 mois d&apos;essai gratuit et 0 DT de frais d&apos;installation.
          </p>

          {!success && (
            <div className="pt-2 flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
              {[
                { num: 1, label: '1. Choisir votre offre & détails' },
                { num: 2, label: isCustom ? '2. Simulateur Sur Devis' : '2. Fiche établissement' },
              ].map((s, idx) => {
                const isActive = step === s.num;
                const isDone = step > s.num;
                return (
                  <React.Fragment key={s.num}>
                    {idx > 0 && <span className="text-stone-400 text-xs font-bold">→</span>}
                    <button
                      type="button"
                      onClick={() => goToStep(s.num)}
                      className="px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border"
                      style={{
                        backgroundColor: isActive ? '#100f0d' : isDone ? '#ecfdf5' : '#ffffff',
                        color: isActive ? '#ffffff' : isDone ? '#047857' : '#57534e',
                        borderColor: isActive ? '#100f0d' : isDone ? '#a7f3d0' : 'rgba(16,15,13,0.12)',
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 15 }}>
                        {isDone ? 'check_circle' : s.num === 1 ? 'workspace_premium' : 'edit_document'}
                      </span>
                      {s.label}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>

        {/* ÉTAT SUCCÈS — Résumé clair + feuille de route */}
        {success ? (
          <div className="max-w-4xl mx-auto rounded-3xl border border-emerald-200 bg-white p-6 sm:p-10 shadow-sm space-y-6">
            <div className="text-center space-y-3">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <span className="material-symbols-outlined text-[36px]">check_circle</span>
              </div>
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200">
                Pack retenu : {selectedPlan.name} {!isCustom && `(${isQuarterly ? 'Trimestriel' : 'Mensuel'})`}
              </span>
              <h2 className="font-sora text-2xl sm:text-3xl font-bold text-[#100f0d]">
                Demande enregistrée avec succès !
              </h2>
              <p className="mx-auto max-w-xl text-sm leading-relaxed text-stone-600">{success.message}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
              {nextSteps(selectedPlan.key, billingCycle).map((st, idx) => (
                <div key={st.title} className="rounded-2xl border border-stone-200 bg-[#f6f4f1]/70 p-3.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="w-6 h-6 rounded-lg bg-[#f95d00] text-white text-xs font-bold flex items-center justify-center">{idx + 1}</span>
                    <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 17 }}>{st.icon}</span>
                  </div>
                  <p className="font-sora font-bold text-xs text-[#100f0d]">{st.title}</p>
                  <p className="text-xs text-stone-600 mt-1">{st.desc}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link to="/" className="rounded-xl border border-stone-200 px-5 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50 no-underline">
                Retour à l&apos;accueil
              </Link>
              <Link
                to={`/register?type=coworking&pack=${selectedPlan.key}`}
                style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                className="rounded-xl px-6 py-3 text-sm font-bold shadow-sm hover:opacity-95 no-underline"
              >
                Créer mon compte administrateur dès maintenant
              </Link>
            </div>
          </div>
        ) : step === 1 ? (
          /* ══════════════════════════════════════════════════════════════════
             ÉTAPE 1 : Sélecteur des 3 offres + Panneau détaillé fluide
             ══════════════════════════════════════════════════════════════════ */
          <div className="space-y-6">
            {/* Switch Mensuel / Trimestriel */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Cliquez sur une offre pour afficher tous ses détails et modules
              </p>
              <div className="inline-flex p-1 rounded-full bg-white border border-stone-200 shadow-xs">
                {[
                  { key: 'monthly', label: 'Facturation mensuelle' },
                  { key: 'quarterly', label: 'Trimestrielle (Économisez jusqu’à 13%)' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setBillingCycle(opt.key)}
                    className="px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer"
                    style={{
                      backgroundColor: billingCycle === opt.key ? '#f95d00' : 'transparent',
                      color: billingCycle === opt.key ? '#ffffff' : '#57534e',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3 cartes de sélection rapide */}
            <div ref={cardsGridRef} className="grid gap-4 md:grid-cols-3">
              {PACK_CARDS.map((card) => {
                const p = PLANS[card.key];
                const active = form.pack_saas === card.key;
                const cardCustom = card.key === 'premium_custom';
                const pHt = cardCustom ? 0 : (isQuarterly ? p.prix_trimestriel_ht : p.prix_mensuel_ht);
                const cardSavings = quarterlySavings(card.key);

                return (
                  <button
                    key={card.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectPack(card.key)}
                    className="rounded-3xl p-5 text-left transition-colors duration-200 cursor-pointer flex flex-col justify-between relative gsap-partner-pack-card"
                    style={{
                      backgroundColor: active ? '#ffffff' : 'rgba(255,255,255,0.78)',
                      border: active ? '2px solid #f95d00' : '1.5px solid rgba(16,15,13,0.1)',
                      boxShadow: active ? '0 14px 36px rgba(249,93,0,0.14)' : '0 2px 8px rgba(16,15,13,0.03)',
                      transform: active ? 'translateY(-3px)' : 'none',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span
                          className="w-10 h-10 rounded-2xl flex items-center justify-center"
                          style={{
                            backgroundColor: active ? '#f95d00' : '#f6f4f1',
                            color: active ? '#ffffff' : '#f95d00',
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 21 }}>{card.icon}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {p.badge && (
                            <span className="rounded-full bg-[#f95d00] px-2.5 py-0.5 text-xs font-bold text-white">
                              {p.badge}
                            </span>
                          )}
                          <span
                            className="material-symbols-outlined"
                            style={{ fontSize: 20, color: active ? '#f95d00' : '#d6d3d1' }}
                          >
                            {active ? 'check_circle' : 'radio_button_unchecked'}
                          </span>
                        </div>
                      </div>

                      <h3 className="font-sora font-bold text-lg text-[#100f0d]">{p.name}</h3>
                      <p className="text-xs text-stone-600 mt-0.5 min-h-[34px]">{p.tagline}</p>

                      <div className="my-3.5 gsap-partner-price">
                        {cardCustom ? (
                          <p className="font-sora font-extrabold text-2xl text-[#f95d00]">Sur devis</p>
                        ) : (
                          <div>
                            <p className="font-sora font-extrabold text-2xl text-[#f95d00]">
                              {formatPrice(pHt)} <span className="text-xs font-normal text-stone-500">
                                HT / {isQuarterly ? 'trimestre' : 'mois'}
                              </span>
                            </p>
                            {isQuarterly && cardSavings.amount > 0 && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                                Économie -{cardSavings.pct}%
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <ul className="space-y-1.5 mb-4">
                        {card.highlights.map((h) => (
                          <li key={h} className="flex items-center gap-2 text-xs text-stone-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#f95d00] shrink-0" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div
                      className="pt-3 border-t border-stone-200/70 flex items-center justify-between text-xs font-bold"
                      style={{ color: active ? '#f95d00' : '#57534e' }}
                    >
                      <span>{active ? 'Offre sélectionnée · Voir les détails ci-dessous' : 'Cliquer pour explorer'}</span>
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                        {active ? 'south' : 'chevron_right'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Panneau détaillé complet après choix du pack */}
            <PackDetailPanel
              planKey={form.pack_saas}
              billingCycle={billingCycle}
              onBillingCycleChange={setBillingCycle}
              onPlanChange={selectPack}
              continueLabel={
                isCustom
                  ? 'Configurer mes briques sur mesure →'
                  : `Continuer avec le Pack ${selectedPlan.name} →`
              }
              onContinue={() => goToStep(2)}
            />
          </div>
        ) : (
          /* ══════════════════════════════════════════════════════════════════
             ÉTAPE 2 : Récapitulatif fixe du pack choisi + Formulaire fluide (ou Simulateur)
             ══════════════════════════════════════════════════════════════════ */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Colonne gauche sticky : Récapitulatif du pack choisi */}
            <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
              <div className="rounded-3xl bg-white border border-stone-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[#f95d00]/12 text-[#f95d00] text-xs font-bold uppercase">
                    Offre choisie
                  </span>
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="text-xs font-bold text-[#f95d00] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 15 }}>swap_horiz</span>
                    Changer d&apos;offre
                  </button>
                </div>

                <div>
                  <h2 className="font-sora font-extrabold text-xl text-[#100f0d]">
                    Pack {selectedPlan.name}
                  </h2>
                  <p className="text-xs text-stone-600 mt-1">{selectedPlan.tagline}</p>
                </div>

                {!isCustom && (
                  <div className="p-3.5 rounded-2xl bg-[#f6f4f1] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-600">Facturation</span>
                      <div className="inline-flex p-0.5 rounded-full bg-white border border-stone-200">
                        {['monthly', 'quarterly'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setBillingCycle(c)}
                            className="px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer"
                            style={{
                              backgroundColor: billingCycle === c ? '#f95d00' : 'transparent',
                              color: billingCycle === c ? '#ffffff' : '#57534e',
                            }}
                          >
                            {c === 'monthly' ? 'Mensuel' : 'Trimestriel'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs text-stone-600">Tarif après essai</span>
                      <span className="font-sora font-extrabold text-lg text-[#f95d00]">
                        {formatPrice(priceHt, { showTaxType: 'HT' })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-stone-600">
                      <span>TVA 19% incluse</span>
                      <strong className="text-[#100f0d]"><Money amount={priceTtc} showTaxType="TTC" /></strong>
                    </div>
                    {isQuarterly && savings.amount > 0 && (
                      <p className="text-xs font-bold text-emerald-700">
                        ✓ -{savings.pct}% par rapport au tarif mensuel
                      </p>
                    )}
                  </div>
                )}

                <ul className="space-y-2">
                  {(selectedPlan.features || []).slice(0, 5).map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-stone-700">
                      <span className="material-symbols-outlined text-emerald-600 mt-0.5" style={{ fontSize: 16 }}>
                        check_circle
                      </span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>verified</span>
                    Garanties VC LOW
                  </p>
                  <p>
                    {isCustom
                      ? 'Aucune reconduction tacite · Devis PDF détaillé sous 24h.'
                      : '1er mois d’essai gratuit · 0 DT frais d’installation · Sans engagement.'}
                  </p>
                </div>
              </div>
            </aside>

            {/* Colonne droite : Simulateur (si Premium Sur Devis) OU Formulaire établissement */}
            <div className="lg:col-span-8">
              {isCustom ? (
                <div className="space-y-4">
                  <PremiumQuoteSimulator mode="public" />
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="text-xs font-bold text-stone-600 hover:text-[#f95d00] cursor-pointer"
                    >
                      ← Revenir au comparatif des packs
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-200">
                    <div>
                      <h2 className="font-sora font-bold text-xl text-[#100f0d]">
                        Activez votre essai gratuit 30 jours
                      </h2>
                      <p className="text-xs text-stone-600 mt-0.5">
                        Renseignez les coordonnées de votre espace pour préparer votre back-office.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => goToStep(1)}
                      className="px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50 cursor-pointer"
                    >
                      ← Retour aux packs
                    </button>
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      <span className="material-symbols-outlined text-[18px]">error</span>
                      <span>{error}</span>
                    </div>
                  )}

                  {/* Activité */}
                  <div>
                    <label className="mb-2 block text-xs font-bold text-stone-700">Type d&apos;activité *</label>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      {[
                        { id: 'coworking', icon: 'desk', label: 'Coworking', desc: 'Open space, bureaux, salles' },
                        { id: 'centre_formation', icon: 'school', label: 'Centre de formation', desc: 'Ateliers, sessions & apprenants' },
                        { id: 'mixte', icon: 'hub', label: 'Les deux (Mixte)', desc: 'Coworking + Formations unifiés' },
                      ].map((opt) => {
                        const active = form.activite === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setForm((f) => ({ ...f, activite: opt.id }))}
                            className="rounded-2xl border p-3.5 text-left transition cursor-pointer"
                            style={{
                              borderColor: active ? '#f95d00' : 'rgba(16,15,13,0.12)',
                              backgroundColor: active ? 'rgba(249,93,0,0.06)' : '#ffffff',
                            }}
                          >
                            <div className="flex items-center gap-2 font-bold text-xs text-[#100f0d]">
                              <span className="material-symbols-outlined text-[18px] text-[#f95d00]">{opt.icon}</span>
                              {opt.label}
                            </div>
                            <p className="mt-1 text-xs text-stone-500">{opt.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">Nom de l&apos;établissement *</label>
                      <input
                        type="text"
                        required
                        value={form.nom_etablissement}
                        onChange={(e) => setForm((f) => ({ ...f, nom_etablissement: e.target.value }))}
                        placeholder="Ex : Thirty Three Space"
                        className="form-input"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">Ville *</label>
                      <input
                        type="text"
                        required
                        list="vclow-cities"
                        value={form.ville}
                        onChange={(e) => setForm((f) => ({ ...f, ville: e.target.value }))}
                        placeholder="Ex : Tunis, Sousse, Sfax"
                        className="form-input"
                      />
                      <datalist id="vclow-cities">
                        {TUNISIA_CITIES.map((c) => <option key={c} value={c} />)}
                      </datalist>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">Adresse complète *</label>
                      <input
                        type="text"
                        required
                        value={form.adresse}
                        onChange={(e) => setForm((f) => ({ ...f, adresse: e.target.value }))}
                        placeholder="Ex : Avenue Habib Bourguiba, Tunis"
                        className="form-input"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">Nombre d&apos;espaces *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={form.nb_espaces}
                        onChange={(e) => setForm((f) => ({ ...f, nb_espaces: Number(e.target.value) || 1 }))}
                        className="form-input"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">Nom du responsable *</label>
                      <input
                        type="text"
                        required
                        value={form.nom_contact}
                        onChange={(e) => setForm((f) => ({ ...f, nom_contact: e.target.value }))}
                        placeholder="Prénom & Nom"
                        className="form-input"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">E-mail professionnel *</label>
                      <input
                        type="email"
                        required
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder="direction@espace.tn"
                        className="form-input"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-stone-700">Téléphone *</label>
                      <input
                        type="tel"
                        required
                        value={form.telephone}
                        onChange={(e) => setForm((f) => ({ ...f, telephone: e.target.value }))}
                        placeholder="+216 52 882 880"
                        className="form-input"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-stone-700">Précisions complémentaires (optionnel)</label>
                    <textarea
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Besoins particuliers, date d'ouverture souhaitée, multi-sites…"
                      className="form-input"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                    className="w-full rounded-xl py-3.5 text-sm font-sora font-bold shadow-md flex items-center justify-center gap-2 hover:opacity-95 transition cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">send</span>
                    {loading ? 'Envoi en cours…' : `Valider ma demande — Pack ${selectedPlan.name}`}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
