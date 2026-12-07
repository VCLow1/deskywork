// components/packs/PackDetailPanel.jsx — Panneau riche, fluide et animé présentant les détails
// d'un pack DESKYWORK - VC LOW après sélection : récapitulatif financier, capacités, modules inclus,
// feuille de route « Et après ? » et FAQ repliable.
import React, { useState, useRef } from 'react';
import { PLANS, DEFAULT_TVA_PCT, computeTTC, roundMillime } from '../../config/plans';
import {
  PACK_ACCENTS,
  PACK_MODULES,
  PACK_LIMITS,
  PACK_FAQ,
  quarterlySavings,
  nextSteps,
} from '../../config/packUi';
import Money from '../common/Money';
import { formatPrice } from '../../utils/format';
import { gsap, useGSAP, prefersReducedMotion } from '../../lib/gsap';

const DETAIL_TABS = [
  { key: 'overview', label: 'Ce qui est inclus', icon: 'check_circle' },
  { key: 'roadmap', label: 'Et après ?', icon: 'route' },
  { key: 'compare', label: 'Comparer les modules', icon: 'view_column' },
  { key: 'faq', label: 'Questions fréquentes', icon: 'help' },
];

export default function PackDetailPanel({
  planKey = 'pro',
  billingCycle = 'monthly',
  onBillingCycleChange = null,
  onPlanChange = null,
  onContinue = null,
  continueLabel = null,
  secondaryAction = null,
  compact = false,
  className = '',
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [openFaq, setOpenFaq] = useState(0);
  const panelRef = useRef(null);
  const tabBodyRef = useRef(null);
  const priceBoxRef = useRef(null);
  const isTabMountedRef = useRef(false);
  const isCycleMountedRef = useRef(false);

  useGSAP(
    () => {
      if (prefersReducedMotion() || !panelRef.current) return;
      gsap.fromTo(
        panelRef.current,
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.36, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: panelRef, dependencies: [planKey] }
  );

  useGSAP(
    () => {
      if (!isTabMountedRef.current) {
        isTabMountedRef.current = true;
        return;
      }
      if (prefersReducedMotion() || !tabBodyRef.current) return;
      gsap.fromTo(
        tabBodyRef.current,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: panelRef, dependencies: [activeTab] }
  );

  useGSAP(
    () => {
      if (!isCycleMountedRef.current) {
        isCycleMountedRef.current = true;
        return;
      }
      if (prefersReducedMotion() || !priceBoxRef.current) return;
      gsap.fromTo(
        priceBoxRef.current,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.26, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: panelRef, dependencies: [billingCycle] }
  );

  const plan = PLANS[planKey] || PLANS.pro;
  const accent = PACK_ACCENTS[plan.key] || PACK_ACCENTS.essentiel;
  const isPro = plan.key === 'pro';
  const isCustom = plan.key === 'premium_custom';
  const isQuarterly = billingCycle === 'quarterly';

  const priceHt = isCustom
    ? 0
    : isQuarterly
      ? plan.prix_trimestriel_ht
      : plan.prix_mensuel_ht;
  const tvaRate = Number(plan.tva_pct ?? DEFAULT_TVA_PCT);
  const tvaAmount = roundMillime(priceHt * (tvaRate / 100));
  const priceTtc = computeTTC(priceHt, tvaRate);
  const savings = quarterlySavings(plan.key);
  const limits = PACK_LIMITS(plan.key);
  const steps = nextSteps(plan.key, billingCycle);

  const groupedModules = PACK_MODULES.reduce((acc, mod) => {
    if (!acc[mod.group]) acc[mod.group] = [];
    acc[mod.group].push(mod);
    return acc;
  }, {});

  return (
    <div
      ref={panelRef}
      className={`rounded-3xl border overflow-hidden transition-colors duration-300 shadow-sm ${className}`}
      style={{
        borderColor: isPro ? 'rgba(249,93,0,0.45)' : 'rgba(16,15,13,0.12)',
        background: '#ffffff',
      }}
    >
      {/* En-tête héroïque du pack sélectionné */}
      <div
        className="p-5 sm:p-7 border-b"
        style={{
          background: accent.gradient,
          borderColor: isPro ? 'rgba(249,93,0,0.22)' : 'rgba(16,15,13,0.08)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: isPro ? '#f95d00' : 'rgba(249,93,0,0.12)',
                  color: isPro ? '#ffffff' : '#f95d00',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 22 }}>{accent.icon}</span>
              </span>
              <span
                className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: isPro ? '#f95d00' : '#100f0d',
                  color: '#ffffff',
                }}
              >
                {plan.badge || 'Offre sélectionnée'}
              </span>
              {!isCustom && (
                <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 text-xs font-bold border border-emerald-500/25">
                  1er mois d&apos;essai gratuit · 0 DT installation
                </span>
              )}
              {isCustom && (
                <span className="px-3 py-1 rounded-full bg-[#f95d00]/15 text-[#f95d00] text-xs font-bold">
                  Sans engagement · Couplage 20j/30j offert
                </span>
              )}
            </div>

            <div>
              <h3
                className="font-sora font-extrabold text-2xl sm:text-3xl leading-tight"
                style={{ color: isPro ? '#ffffff' : '#100f0d' }}
              >
                Pack {plan.name}
              </h3>
              <p
                className="text-sm mt-1 leading-relaxed"
                style={{ color: isPro ? 'rgba(255,255,255,0.78)' : '#57534e' }}
              >
                {plan.tagline}
              </p>
              {onPlanChange && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2.5">
                  {['essentiel', 'pro', 'premium_custom'].map((k) => {
                    const pOpt = PLANS[k];
                    const selected = k === plan.key;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => onPlanChange(k)}
                        className="px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer border"
                        style={{
                          backgroundColor: selected ? '#f95d00' : (isPro ? 'rgba(255,255,255,0.08)' : '#ffffff'),
                          color: selected ? '#ffffff' : (isPro ? '#e5e0d8' : '#100f0d'),
                          borderColor: selected ? '#f95d00' : (isPro ? 'rgba(255,255,255,0.18)' : 'rgba(16,15,13,0.12)'),
                        }}
                      >
                        {pOpt?.name || k}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Carte tarifaire synthétique + sélecteur Mensuel/Trimestriel */}
          <div
            className="rounded-2xl p-4 sm:p-5 shrink-0 lg:min-w-[290px] border"
            style={{
              background: isPro ? 'rgba(255,255,255,0.07)' : '#ffffff',
              borderColor: isPro ? 'rgba(255,255,255,0.16)' : 'rgba(16,15,13,0.1)',
              backdropFilter: 'blur(8px)',
            }}
          >
            {!isCustom && onBillingCycleChange && (
              <div
                className="inline-flex w-full p-1 rounded-full mb-3 border"
                style={{
                  background: isPro ? 'rgba(255,255,255,0.08)' : '#f6f4f1',
                  borderColor: isPro ? 'rgba(255,255,255,0.14)' : 'rgba(16,15,13,0.08)',
                }}
              >
                {[
                  { key: 'monthly', label: 'Mensuel' },
                  { key: 'quarterly', label: savings.pct > 0 ? `Trimestriel (-${savings.pct}%)` : 'Trimestriel' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onBillingCycleChange(opt.key)}
                    className="flex-1 py-1.5 px-2.5 rounded-full text-xs font-bold transition-all cursor-pointer"
                    style={{
                      backgroundColor: billingCycle === opt.key ? '#f95d00' : 'transparent',
                      color: billingCycle === opt.key ? '#ffffff' : (isPro ? '#e5e0d8' : '#57534e'),
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {isCustom ? (
              <div ref={priceBoxRef}>
                <p className="font-sora font-extrabold text-2xl" style={{ color: '#f95d00' }}>
                  À la carte / Sur devis
                </p>
                <p className="text-xs text-stone-600 mt-1">
                  Briques dès <strong>70 DT HT</strong> · Remise groupée <strong>-10% à -15%</strong>
                </p>
              </div>
            ) : (
              <div ref={priceBoxRef} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className="font-sora font-extrabold text-2xl sm:text-3xl"
                    style={{ color: isPro ? '#ff8a3d' : '#f95d00' }}
                  >
                    {formatPrice(priceHt, { showTaxType: 'HT' })}
                  </span>
                  <span className="text-xs font-semibold" style={{ color: isPro ? 'rgba(255,255,255,0.72)' : '#78716c' }}>
                    / {isQuarterly ? 'trimestre' : 'mois'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs" style={{ color: isPro ? 'rgba(255,255,255,0.72)' : '#57534e' }}>
                  <span>TVA ({tvaRate}%) : <Money amount={tvaAmount} /></span>
                  <strong style={{ color: isPro ? '#ffffff' : '#100f0d' }}>
                    <Money amount={priceTtc} showTaxType="TTC" />
                  </strong>
                </div>
                {isQuarterly && savings.amount > 0 && (
                  <p className="text-xs font-bold text-emerald-500 pt-1">
                    ✓ Vous économisez {formatPrice(savings.amount, { showTaxType: 'HT' })} par trimestre
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 3 jauges de capacité incluses */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mt-5">
          {limits.map((lim) => (
            <div
              key={lim.label}
              className="rounded-2xl px-3.5 py-2.5 border flex items-center gap-2.5"
              style={{
                background: isPro ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.85)',
                borderColor: isPro ? 'rgba(255,255,255,0.12)' : 'rgba(16,15,13,0.08)',
              }}
            >
              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>{lim.icon}</span>
              <div className="min-w-0">
                <p className="text-xs" style={{ color: isPro ? 'rgba(255,255,255,0.68)' : '#78716c' }}>{lim.label}</p>
                <p className="font-sora font-bold text-sm truncate" style={{ color: isPro ? '#ffffff' : '#100f0d' }}>{lim.value}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Barre d'onglets fluide */}
      <div className="px-4 sm:px-6 pt-3 pb-2 bg-[#f6f4f1] border-b border-stone-200/80 flex items-center gap-1.5 overflow-x-auto">
        {DETAIL_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer"
              style={{
                backgroundColor: active ? '#f95d00' : 'transparent',
                color: active ? '#ffffff' : '#57534e',
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{tab.icon}</span>
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Corps des onglets */}
      <div ref={tabBodyRef} className={compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'}>
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(groupedModules).map(([groupName, items]) => (
              <div key={groupName} className="rounded-2xl border border-stone-200/90 bg-stone-50/50 p-4 space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#f95d00]">{groupName}</p>
                <ul className="space-y-2">
                  {items.map((mod) => {
                    const status = mod[plan.key];
                    return (
                      <li key={mod.key} className="flex items-start justify-between gap-2 text-xs">
                        <span className="flex items-start gap-2 text-[#100f0d]">
                          <span
                            className="material-symbols-outlined mt-0.5 shrink-0"
                            style={{
                              fontSize: 17,
                              color: status === true ? '#15803d' : status === 'option' ? '#f95d00' : '#a8a29e',
                            }}
                          >
                            {status === true ? 'check_circle' : status === 'option' ? 'add_circle' : 'lock'}
                          </span>
                          <span className={status === false ? 'text-stone-400 line-through' : 'font-medium text-[#100f0d]'}>
                            {mod.label}
                          </span>
                        </span>
                        {status === 'option' && (
                          <span className="px-2 py-0.5 rounded-full bg-[#f95d00]/12 text-[#f95d00] font-bold shrink-0">
                            À la carte
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'roadmap' && (
          <div className="space-y-4">
            <p className="text-xs text-stone-600">
              Voici exactement comment se déroule la mise en service après votre choix du <strong>Pack {plan.name}</strong> :
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {steps.map((st, idx) => (
                <div
                  key={st.title}
                  className="rounded-2xl border border-stone-200 bg-[#f6f4f1]/70 p-3.5 flex flex-col justify-between relative"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="w-7 h-7 rounded-lg bg-[#f95d00] text-white flex items-center justify-center font-sora font-bold text-xs">
                        {idx + 1}
                      </span>
                      <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 18 }}>{st.icon}</span>
                    </div>
                    <h4 className="font-sora font-bold text-xs text-[#100f0d]">{st.title}</h4>
                    <p className="text-xs text-stone-600 mt-1 leading-relaxed">{st.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'compare' && (
          <div className="overflow-x-auto rounded-2xl border border-stone-200">
            <table className="w-full text-left border-collapse text-xs min-w-[560px]">
              <thead>
                <tr style={{ backgroundColor: '#f95d00', color: '#ffffff' }}>
                  <th className="py-2.5 px-3 font-bold uppercase tracking-wider">Module / Droit</th>
                  <th className="py-2.5 px-3 font-bold text-center">Essentiel (79 DT)</th>
                  <th className="py-2.5 px-3 font-bold text-center">Pro (149 DT)</th>
                  <th className="py-2.5 px-3 font-bold text-center">Premium Sur Devis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/80">
                {PACK_MODULES.map((mod) => (
                  <tr key={mod.key} className="hover:bg-stone-50">
                    <td className="py-2.5 px-3 font-medium text-[#100f0d]">{mod.label}</td>
                    {['essentiel', 'pro', 'premium_custom'].map((k) => {
                      const v = mod[k];
                      const isColSelected = k === plan.key;
                      return (
                        <td
                          key={k}
                          className="py-2.5 px-3 text-center"
                          style={{ backgroundColor: isColSelected ? 'rgba(249,93,0,0.06)' : undefined }}
                        >
                          {v === true ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>check_circle</span>
                              Inclus
                            </span>
                          ) : v === 'option' ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#f95d00]/12 text-[#f95d00] font-bold">
                              Brique
                            </span>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'faq' && (
          <div className="space-y-2.5">
            {PACK_FAQ.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div key={item.q} className="rounded-2xl border border-stone-200 overflow-hidden bg-stone-50/40">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? -1 : idx)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <span className="font-sora font-bold text-xs sm:text-sm text-[#100f0d]">{item.q}</span>
                    <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>
                      {open ? 'expand_less' : 'expand_more'}
                    </span>
                  </button>
                  {open && (
                    <div className="px-4 pb-3.5 text-xs text-stone-600 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pied d'action optionnel */}
        {(onContinue || secondaryAction) && (
          <div className="mt-6 pt-4 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-stone-600 flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-600" style={{ fontSize: 18 }}>verified_user</span>
              <span>Sans engagement · Aucune carte bancaire requise aujourd&apos;hui</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {secondaryAction}
              {onContinue && (
                <button
                  type="button"
                  onClick={onContinue}
                  style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                  className="px-6 py-3 rounded-xl font-sora font-bold text-sm hover:opacity-95 transition-all inline-flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <span>{continueLabel || `Continuer avec le Pack ${plan.name}`}</span>
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_forward</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
