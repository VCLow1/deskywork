// pages/TenantManagement.jsx — Cockpit Super Admin DESKYWORK - VC LOW
// Gestion des offres hybrides (Essentiel / Pro / Premium Sur Devis), activation modulaire par briques,
// couplage automatique 20j/30j, générateur de Devis/Factures Éditeur VC LOW (PDF) et Cron d'expirations.
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { superAdminApi } from '../services/superAdminApi';
import { supabase } from '../supabaseClient';
import { useSessionUser } from '../hooks/useSessionUser';
import PortalLayout from '../components/layout/PortalLayout';
import Money from '../components/common/Money';
import { formatDateDMY } from '../utils/format';
import {
  PLANS,
  PLAN_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  normalizePlanCode,
  calculateVcLowQuote,
} from '../config/plans';

const SUB_STATUS_STYLES = {
  trial: 'bg-amber-100 text-amber-900',
  active: 'bg-[#2fbe8f1a] text-[#2fbe8f]',
  pending_payment: 'bg-orange-100 text-orange-900',
  expired: 'bg-red-100 text-red-800',
  suspended: 'bg-[#ff6f591a] text-[#ff6f59]',
};

const PLAN_BADGE_STYLES = {
  essentiel: 'bg-stone-100 text-stone-800',
  pro: 'bg-[#f95d00] text-white',
  premium_custom: 'bg-[#100f0d] text-white',
};

const QUOTE_STATUS_OPTIONS = [
  { value: 'demande', label: 'Demande' },
  { value: 'brouillon', label: 'Brouillon' },
  { value: 'emis', label: 'Émis' },
  { value: 'accepte', label: 'Accepté' },
  { value: 'facture', label: 'Facturé' },
  { value: 'paye', label: 'Payé' },
  { value: 'annule', label: 'Annulé' },
];

function addDaysIsoDate(days) {
  const d = new Date(Date.now() + Number(days || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export default function TenantManagement({ session }) {
  const navigate = useNavigate();
  const { userId, email, metadata } = useSessionUser(session);
  const [profile] = useState(() =>
    userId ? { id: userId, email, role: metadata.role || 'super_admin', ...metadata } : null
  );

  const [activeTab, setActiveTab] = useState('tenants'); // 'tenants' | 'quotes'
  const [tenants, setTenants] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatut, setFilterStatut] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0 });

  const [banner, setBanner] = useState(null);
  const [runningCron, setRunningCron] = useState(false);

  // Modal gestion établissement (3 onglets : plan | quote | info)
  const [modalTenant, setModalTenant] = useState(null);
  const [modalTab, setModalTab] = useState('plan');
  const [infoForm, setInfoForm] = useState({});
  const [planForm, setPlanForm] = useState({});
  const [quoteForm, setQuoteForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = { page, limit: 15 };
      if (filterStatut) params.statut = filterStatut;
      if (search) params.search = search;
      const [data, s, qRes] = await Promise.all([
        superAdminApi.getTenants(params),
        superAdminApi.getStats().catch(() => null),
        superAdminApi.getVcLowQuotes().catch(() => ({ quotes: [] })),
      ]);
      setTenants(data?.tenants || []);
      setPagination(data?.pagination || { total: 0 });
      if (s) setStats(s);
      setQuotes(qRes?.quotes || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [page, filterStatut, search]);

  useEffect(() => {
    if (!userId) {
      navigate('/login');
      return;
    }
    if (profile?.role && profile.role !== 'super_admin') {
      navigate('/admin/dashboard');
    }
  }, [userId, profile, navigate]);

  useEffect(() => {
    if (profile) load();
  }, [load, profile]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const openManageModal = (t, initialTab = 'plan') => {
    const ent = t.entitlements || {};
    const activeAddons = ent.active_addons || [];
    const landingAddon = activeAddons.find((a) => a.addon_code === 'landing_featured');
    const sponsoringAddon = activeAddons.find((a) => a.addon_code === 'sponsoring_meta');
    const bookingAddon = activeAddons.find((a) => a.addon_code === 'booking_only');

    const pCode = normalizePlanCode(ent.plan_code || t.plan_code || t.plan || 'essentiel');
    setModalTenant(t);
    setModalTab(initialTab);
    setInfoForm({ ...t });
    setPlanForm({
      plan_code: pCode,
      subscription_status: ent.subscription_status || t.subscription_status || (t.statut === 'suspendu' ? 'suspended' : 'active'),
      billing_cycle: ent.billing_cycle || (pCode === 'premium_custom' ? 'custom' : 'monthly'),
      trial_ends_at: ent.trial_ends_at ? ent.trial_ends_at.slice(0, 10) : addDaysIsoDate(30),
      landing_enabled: Boolean(landingAddon),
      landing_days: Number(landingAddon?.duration_days || 20),
      landing_valid_from: landingAddon?.valid_from ? landingAddon.valid_from.slice(0, 10) : todayIsoDate(),
      landing_valid_to: landingAddon?.valid_to ? landingAddon.valid_to.slice(0, 10) : addDaysIsoDate(20),
      sponsoring_enabled: Boolean(sponsoringAddon),
      sponsoring_days: Number(sponsoringAddon?.duration_days || 20),
      sponsoring_valid_from: sponsoringAddon?.valid_from ? sponsoringAddon.valid_from.slice(0, 10) : todayIsoDate(),
      sponsoring_valid_to: sponsoringAddon?.valid_to ? sponsoringAddon.valid_to.slice(0, 10) : addDaysIsoDate(20),
      budget_media_ht: Number(sponsoringAddon?.budget_media_ht || 0),
      booking_enabled: Boolean(bookingAddon),
      booking_billing_model: bookingAddon?.booking_billing_model && bookingAddon.booking_billing_model !== 'coupled_free'
        ? bookingAddon.booking_billing_model
        : 'fixed_49',
      notes: '',
    });
    setQuoteForm({
      doc_type: 'devis',
      plan_code: pCode,
      billing_cycle: pCode === 'premium_custom' ? 'custom' : 'monthly',
      landing_enabled: pCode === 'premium_custom' ? Boolean(landingAddon || true) : false,
      landing_days: Number(landingAddon?.duration_days || 20),
      sponsoring_enabled: Boolean(sponsoringAddon),
      sponsoring_days: Number(sponsoringAddon?.duration_days || 20),
      budget_media_ht: Number(sponsoringAddon?.budget_media_ht || 0),
      booking_enabled: Boolean(bookingAddon),
      booking_model: bookingAddon?.booking_billing_model === 'commission_10' ? 'commission_10' : 'fixed_49',
      custom_discount_pct: '',
      notes: '',
    });
  };

  // Calcul auto-couplage live dans le formulaire Offre & Briques
  const planAutoCoupled = useMemo(() => {
    const lDays = Number(planForm.landing_days || 0);
    const sDays = Number(planForm.sponsoring_days || 0);
    return Boolean(
      (planForm.landing_enabled && lDays >= 20) ||
      (planForm.sponsoring_enabled && sDays >= 20)
    );
  }, [planForm.landing_enabled, planForm.landing_days, planForm.sponsoring_enabled, planForm.sponsoring_days]);

  // Aperçu financier live pour l'onglet Devis / Facture VC LOW
  const liveQuotePreview = useMemo(() => {
    if (!modalTenant) return null;
    return calculateVcLowQuote({
      plan_code: quoteForm.plan_code || 'premium_custom',
      billing_cycle: quoteForm.billing_cycle || 'monthly',
      landing_enabled: Boolean(quoteForm.landing_enabled),
      landing_days: Number(quoteForm.landing_days || 20),
      sponsoring_enabled: Boolean(quoteForm.sponsoring_enabled),
      sponsoring_days: Number(quoteForm.sponsoring_days || 20),
      budget_media_ht: quoteForm.sponsoring_enabled ? Number(quoteForm.budget_media_ht || 0) : 0,
      booking_enabled: Boolean(quoteForm.booking_enabled),
      booking_model: quoteForm.booking_model || 'fixed_49',
      custom_discount_pct: quoteForm.custom_discount_pct === '' ? null : Number(quoteForm.custom_discount_pct),
    });
  }, [modalTenant, quoteForm]);

  const handleSavePlan = async () => {
    if (!modalTenant) return;
    setSaving(true);
    try {
      const payload = {
        plan_code: planForm.plan_code,
        subscription_status: planForm.subscription_status,
        billing_cycle: planForm.billing_cycle,
        trial_ends_at: planForm.subscription_status === 'trial' && planForm.trial_ends_at
          ? new Date(`${planForm.trial_ends_at}T23:59:59Z`).toISOString()
          : null,
        notes: planForm.notes,
        addons: {
          landing_featured: {
            enabled: Boolean(planForm.landing_enabled),
            duration_days: Number(planForm.landing_days || 20),
            valid_from: planForm.landing_valid_from ? new Date(`${planForm.landing_valid_from}T00:00:00Z`).toISOString() : undefined,
            valid_to: planForm.landing_valid_to ? new Date(`${planForm.landing_valid_to}T23:59:59Z`).toISOString() : undefined,
          },
          sponsoring_meta: {
            enabled: Boolean(planForm.sponsoring_enabled),
            duration_days: Number(planForm.sponsoring_days || 20),
            valid_from: planForm.sponsoring_valid_from ? new Date(`${planForm.sponsoring_valid_from}T00:00:00Z`).toISOString() : undefined,
            valid_to: planForm.sponsoring_valid_to ? new Date(`${planForm.sponsoring_valid_to}T23:59:59Z`).toISOString() : undefined,
            budget_media_ht: Number(planForm.budget_media_ht || 0),
          },
          booking_only: {
            enabled: Boolean(planForm.booking_enabled || planAutoCoupled),
            booking_billing_model: planAutoCoupled ? 'coupled_free' : (planForm.booking_billing_model || 'fixed_49'),
          },
        },
      };
      const res = await superAdminApi.updateTenantPlan(modalTenant.id, payload);
      setBanner({ type: 'success', text: res.message || 'Offre et droits mis à jour.' });
      setModalTenant(null);
      await load();
    } catch (e) {
      setBanner({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateVcLowQuote = async (downloadImmediately = true) => {
    if (!modalTenant) return;
    setSaving(true);
    try {
      const res = await superAdminApi.createVcLowQuote({
        tenant_id: modalTenant.id,
        client_nom: modalTenant.nom,
        client_email: modalTenant.email,
        client_telephone: modalTenant.telephone,
        client_ville: modalTenant.ville,
        doc_type: quoteForm.doc_type,
        plan_code: quoteForm.plan_code,
        billing_cycle: quoteForm.billing_cycle,
        landing_enabled: Boolean(quoteForm.landing_enabled),
        landing_days: Number(quoteForm.landing_days || 20),
        sponsoring_enabled: Boolean(quoteForm.sponsoring_enabled),
        sponsoring_days: Number(quoteForm.sponsoring_days || 20),
        budget_media_ht: quoteForm.sponsoring_enabled ? Number(quoteForm.budget_media_ht || 0) : 0,
        booking_enabled: Boolean(quoteForm.booking_enabled),
        booking_model: quoteForm.booking_model,
        custom_discount_pct: quoteForm.custom_discount_pct === '' ? null : Number(quoteForm.custom_discount_pct),
        notes: quoteForm.notes,
      });
      setBanner({ type: 'success', text: res.message || `Document ${res.quote?.numero} généré.` });
      await load();
      if (downloadImmediately && res.quote) {
        await superAdminApi.downloadVcLowQuotePdf(res.quote.id || res.quote.numero, `${res.quote.numero}.pdf`);
      }
    } catch (e) {
      setBanner({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInfo = async () => {
    if (!modalTenant) return;
    setSaving(true);
    try {
      await superAdminApi.updateTenant(infoForm.id, {
        nom: infoForm.nom,
        description: infoForm.description,
        adresse: infoForm.adresse,
        ville: infoForm.ville,
        email: infoForm.email,
        telephone: infoForm.telephone,
        limite_membres: infoForm.limite_membres,
        limite_espaces: infoForm.limite_espaces,
      });
      setBanner({ type: 'success', text: `Informations de ${infoForm.nom} mises à jour.` });
      setModalTenant(null);
      await load();
    } catch (e) {
      setBanner({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const handleRunCronExpirations = async () => {
    setRunningCron(true);
    try {
      const res = await superAdminApi.runVcLowExpirations();
      setBanner({ type: 'success', text: res.message || 'Balayage des expirations effectué.' });
      await load();
    } catch (e) {
      setBanner({ type: 'error', text: e.message });
    } finally {
      setRunningCron(false);
    }
  };

  const handleQuoteStatusChange = async (q, newStatut) => {
    try {
      await superAdminApi.updateVcLowQuote(q.id || q.numero, { statut: newStatut });
      await load();
    } catch (e) {
      setBanner({ type: 'error', text: e.message });
    }
  };

  const handleDelete = async (t) => {
    if (!window.confirm(`Supprimer "${t.nom}" ? Cette action est irréversible.`)) return;
    try {
      await superAdminApi.deleteTenant(t.id);
      await load();
    } catch (e) {
      setBanner({ type: 'error', text: e.message });
    }
  };

  if (!profile) return null;

  const featuredCount = tenants.filter((t) => t.is_featured_landing || t.entitlements?.is_featured_landing).length;
  const pendingQuotesCount = quotes.filter((q) => q.statut === 'demande').length;

  return (
    <PortalLayout profile={profile} onLogout={handleLogout}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-sora text-xl sm:text-2xl font-bold text-primary">
            Gestion des Établissements &amp; Offres VC LOW
          </h1>
          <p className="text-on-surface-variant text-sm mt-1">
            Pilotez les packs Essentiel / Pro, activez les briques modulaires Premium Sur Devis et générez les devis/factures éditeur.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningCron}
            onClick={handleRunCronExpirations}
            className="px-4 py-2.5 rounded-xl border border-outline-variant/30 bg-surface-container-lowest text-xs font-bold text-[#100f0d] hover:bg-surface-container-low inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 18 }}>
              {runningCron ? 'sync' : 'schedule'}
            </span>
            {runningCron ? 'Vérification…' : 'Vérifier les expirations (Cron)'}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`mb-5 p-3.5 rounded-2xl text-sm flex items-center justify-between gap-3 ${
            banner.type === 'error'
              ? 'bg-red-50 border border-red-200 text-red-800'
              : 'bg-emerald-50 border border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs font-bold underline">Fermer</button>
        </div>
      )}

      {/* KPIs rapides */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {[
          { label: 'Établissements', value: pagination.total, icon: 'domain', color: '#f95d00' },
          { label: 'Actifs', value: stats?.activeTenants ?? 0, icon: 'check_circle', color: '#2fbe8f' },
          { label: 'À la une (Landing)', value: featuredCount, icon: 'star', color: '#f95d00' },
          { label: 'Demandes de devis', value: pendingQuotesCount, icon: 'request_quote', color: '#100f0d' },
        ].map((s, i) => (
          <div key={i} className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/15">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="material-symbols-outlined" style={{ fontSize: 18, color: s.color }}>{s.icon}</span>
              <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">{s.label}</span>
            </div>
            <p className="font-sora text-xl sm:text-2xl font-bold text-primary">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Onglets principaux */}
      <div className="flex items-center gap-2 mb-5 border-b border-outline-variant/20 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('tenants')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
            activeTab === 'tenants' ? 'bg-[#f95d00] text-white' : 'bg-surface-container-low text-on-surface-variant'
          }`}
        >
          Établissements &amp; Offres ({pagination.total})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('quotes')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition inline-flex items-center gap-2 ${
            activeTab === 'quotes' ? 'bg-[#f95d00] text-white' : 'bg-surface-container-low text-on-surface-variant'
          }`}
        >
          <span>Devis &amp; Factures VC LOW ({quotes.length})</span>
          {pendingQuotesCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#100f0d] text-white text-xs font-bold">{pendingQuotesCount}</span>
          )}
        </button>
      </div>

      {activeTab === 'tenants' ? (
        <>
          <div className="flex flex-col sm:flex-row gap-3 mb-5">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" style={{ fontSize: 20 }}>search</span>
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Rechercher un établissement…"
                className="w-full pl-10 pr-4 py-2.5 rounded-full bg-surface-container-low border border-outline-variant/30 text-sm focus:outline-none focus:border-secondary"
              />
            </div>
            <select
              value={filterStatut}
              onChange={(e) => { setFilterStatut(e.target.value); setPage(1); }}
              className="px-4 py-2.5 rounded-full bg-surface-container-low border border-outline-variant/30 text-sm focus:outline-none focus:border-secondary"
            >
              <option value="">Tous les statuts</option>
              <option value="actif">Actif</option>
              <option value="suspendu">Suspendu</option>
              <option value="inactif">Inactif</option>
            </select>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl shadow-xs border border-outline-variant/15 overflow-hidden">
            <div className="table-responsive-wrapper">
              <table className="w-full text-sm min-w-[780px]">
                <thead>
                  <tr style={{ backgroundColor: '#f95d00', color: '#ffffff' }}>
                    <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Établissement</th>
                    <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Offre VC LOW</th>
                    <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Statut contrat</th>
                    <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Visibilité / Briques</th>
                    <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Volume</th>
                    <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Mensuel HT</th>
                    <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider text-xs">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tenants.map((t) => {
                    const ent = t.entitlements || {};
                    const pCode = normalizePlanCode(ent.plan_code || t.plan_code || t.plan);
                    const sStatus = ent.subscription_status || t.subscription_status || (t.statut === 'suspendu' ? 'suspended' : 'active');
                    return (
                      <tr key={t.id} className="border-b border-outline-variant/15 hover:bg-surface-container-low/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#f95d00]/12 flex items-center justify-center font-sora font-bold text-[#f95d00] text-sm">
                              {(t.nom || '?')[0]}
                            </div>
                            <div>
                              <p className="font-semibold text-primary">{t.nom}</p>
                              <p className="text-xs text-on-surface-variant">{t.ville || '—'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${PLAN_BADGE_STYLES[pCode] || 'bg-stone-100'}`}>
                            {PLAN_LABELS[pCode] || pCode}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${SUB_STATUS_STYLES[sStatus] || 'bg-stone-100'}`}>
                            {SUBSCRIPTION_STATUS_LABELS[sStatus] || sStatus}
                          </span>
                          {sStatus === 'trial' && ent.trial_days_left !== null && (
                            <p className="text-xs text-amber-800 font-semibold mt-0.5">J-{ent.trial_days_left}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {ent.is_featured_landing ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                ★ {ent.featured_badge || 'À la une'}
                              </span>
                              {ent.featured_until && (
                                <p className="text-on-surface-variant">jusqu&apos;au {formatDateDMY(ent.featured_until)}</p>
                              )}
                            </div>
                          ) : (
                            <span className="text-on-surface-variant">Fiche standard</span>
                          )}
                          {ent.active_addons?.length > 0 && (
                            <p className="text-xs text-[#f95d00] font-semibold mt-0.5">
                              {ent.active_addons.length} brique(s) active(s)
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-primary">
                          <p><strong>{t.member_count || 0}</strong> membres</p>
                          <p className="text-on-surface-variant">{t.space_count || 0} espaces</p>
                        </td>
                        <td className="px-4 py-3 font-bold text-primary">
                          <Money amount={t.montant_mensuel || 0} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openManageModal(t, 'plan')}
                              style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold hover:opacity-95"
                            >
                              Offre &amp; Briques
                            </button>
                            <button
                              type="button"
                              onClick={() => openManageModal(t, 'quote')}
                              className="p-2 rounded-lg hover:bg-surface-container-high text-[#100f0d]"
                              title="Générer Devis / Facture VC LOW PDF"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>request_quote</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(t)}
                              className="p-2 rounded-lg hover:bg-[#ff6f591a] text-[#ff6f59]"
                              title="Supprimer"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && tenants.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-12 text-center text-on-surface-variant">Aucun établissement trouvé.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between px-5 py-3 border-t border-outline-variant/15">
              <span className="text-xs text-on-surface-variant">{pagination.total} résultat(s)</span>
              <div className="flex items-center gap-2">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-outline-variant/30 text-xs font-semibold disabled:opacity-40">Précédent</button>
                <span className="text-xs font-semibold text-secondary px-2">Page {page}</span>
                <button disabled={tenants.length < 15} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-outline-variant/30 text-xs font-semibold disabled:opacity-40">Suivant</button>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Onglet Devis & Factures Éditeur VC LOW */
        <div className="bg-surface-container-lowest rounded-3xl shadow-xs border border-outline-variant/15 overflow-hidden">
          <div className="table-responsive-wrapper">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr style={{ backgroundColor: '#f95d00', color: '#ffffff' }}>
                  <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Référence</th>
                  <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Établissement / Lead</th>
                  <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Offre / Source</th>
                  <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Honoraires TTC</th>
                  <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Budget Média (isolé)</th>
                  <th className="px-4 py-3 text-left font-semibold uppercase tracking-wider text-xs">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold uppercase tracking-wider text-xs">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15">
                {quotes.map((q) => (
                  <tr key={q.id || q.numero} className="hover:bg-surface-container-low/40">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-[#100f0d]">{q.numero}</p>
                      <p className="text-xs text-on-surface-variant">{formatDateDMY(q.created_at)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#100f0d]">{q.client_nom}</p>
                      <p className="text-xs text-on-surface-variant">
                        {[q.client_ville, q.client_email, q.client_telephone].filter(Boolean).join(' · ')}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-bold uppercase">{q.doc_type === 'facture' ? 'Facture' : 'Devis'}</span>
                      {' · '}
                      {PLAN_LABELS[q.plan_code] || q.plan_code}
                      {q.source === 'landing_simulator' && (
                        <span className="ml-1.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">Landing</span>
                      )}
                      {q.auto_coupled_booking && (
                        <p className="text-emerald-700 font-semibold mt-0.5">✓ Réservation offerte (20j/30j)</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#f95d00]">
                      <Money amount={q.service_ttc} />
                      {Number(q.discount_pct || 0) > 0 && (
                        <p className="text-xs text-emerald-700 font-semibold">Remise -{q.discount_pct}%</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-amber-900">
                      {Number(q.budget_media_ht || 0) > 0 ? <Money amount={q.budget_media_ht} /> : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={q.statut || 'emis'}
                        onChange={(e) => handleQuoteStatusChange(q, e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-outline-variant/30 bg-surface-container-low text-xs font-bold"
                      >
                        {QUOTE_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => superAdminApi.downloadVcLowQuotePdf(q.id || q.numero, `${q.numero}.pdf`)}
                        className="px-3 py-1.5 rounded-lg bg-[#100f0d] text-white text-xs font-bold inline-flex items-center gap-1 hover:opacity-90"
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>picture_as_pdf</span>
                        PDF
                      </button>
                    </td>
                  </tr>
                ))}
                {quotes.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-on-surface-variant">
                      Aucun devis ou facture éditeur VC LOW enregistré pour le moment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal 3 onglets : Offre & Briques | Devis/Facture VC LOW | Informations */}
      {typeof document !== 'undefined' && modalTenant && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(16,15,13,0.6)' }}
          onClick={() => setModalTenant(null)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: 24, width: '100%', maxWidth: 760, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 60px rgba(0,0,0,0.35)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header modal */}
            <div className="px-6 py-4 bg-[#100f0d] text-white flex items-center justify-between rounded-t-3xl">
              <div>
                <h2 className="font-sora font-bold text-lg text-white">{modalTenant.nom}</h2>
                <p className="text-xs text-white/70">{modalTenant.ville || 'Tunisie'} · {modalTenant.email || '—'}</p>
              </div>
              <button type="button" onClick={() => setModalTenant(null)} className="text-white/80 hover:text-white p-1">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {/* Sous-onglets modal */}
            <div className="px-6 pt-4 flex flex-wrap gap-2 border-b border-stone-200 pb-3">
              {[
                { key: 'plan', label: 'Offre & Briques', icon: 'workspace_premium' },
                { key: 'quote', label: 'Devis / Facture VC LOW (PDF)', icon: 'request_quote' },
                { key: 'info', label: 'Informations', icon: 'tune' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setModalTab(t.key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    modalTab === t.key ? 'bg-[#f95d00] text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{t.icon}</span>
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-6 space-y-5">
              {modalTab === 'plan' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">Statut contrat</label>
                      <select
                        value={planForm.subscription_status || 'active'}
                        onChange={(e) => setPlanForm({ ...planForm, subscription_status: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                      >
                        <option value="trial">Essai gratuit 30j (0 DT)</option>
                        <option value="active">Actif</option>
                        <option value="pending_payment">En attente de paiement</option>
                        <option value="expired">Expiré</option>
                        <option value="suspended">Suspendu</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">Offre principale</label>
                      <select
                        value={planForm.plan_code || 'essentiel'}
                        onChange={(e) => setPlanForm({ ...planForm, plan_code: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                      >
                        <option value="essentiel">Essentiel (79 DT HT/mois · 210 DT/trim.)</option>
                        <option value="pro">Pro — Recommandé (149 DT HT/mois · 390 DT/trim.)</option>
                        <option value="premium_custom">Premium Sur Devis / À la Carte</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        {planForm.subscription_status === 'trial' ? "Fin de l'essai gratuit" : 'Cycle de facturation'}
                      </label>
                      {planForm.subscription_status === 'trial' ? (
                        <input
                          type="date"
                          value={planForm.trial_ends_at || ''}
                          onChange={(e) => setPlanForm({ ...planForm, trial_ends_at: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                        />
                      ) : (
                        <select
                          value={planForm.billing_cycle || 'monthly'}
                          onChange={(e) => setPlanForm({ ...planForm, billing_cycle: e.target.value })}
                          className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                        >
                          <option value="monthly">Mensuel</option>
                          <option value="quarterly">Trimestriel</option>
                          <option value="custom">Sur devis / Briques</option>
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Activation modulaire des briques (toujours visible pour Premium Sur Devis + visibilité ponctuelle) */}
                  <div className="space-y-3 pt-2 border-t border-stone-200">
                    <div className="flex items-center justify-between">
                      <h3 className="font-sora font-bold text-sm text-[#100f0d]">
                        Activation modulaire des briques (Frais d&apos;installation : 0,000 DT)
                      </h3>
                      {planForm.plan_code === 'premium_custom' && (
                        <span className="text-xs font-semibold text-[#f95d00]">Mode À la carte actif</span>
                      )}
                    </div>

                    {/* Brique 1 : Landing Page */}
                    <div className={`p-4 rounded-2xl border ${planForm.landing_enabled ? 'border-[#f95d00] bg-[#f95d00]/[0.03]' : 'border-stone-200'}`}>
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="flex items-center gap-2 font-bold text-xs text-[#100f0d]">
                          <input
                            type="checkbox"
                            checked={Boolean(planForm.landing_enabled)}
                            onChange={(e) => setPlanForm({ ...planForm, landing_enabled: e.target.checked })}
                            className="accent-[#f95d00]"
                          />
                          Brique Mise en avant Landing Page (alimente automatiquement featured_until)
                        </span>
                        <span className="text-xs font-bold text-[#f95d00]">10j: 70 DT · 20j: 120 DT · 30j: 160 DT</span>
                      </label>
                      {planForm.landing_enabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
                          <div>
                            <label className="block text-xs text-stone-600 mb-1">Durée</label>
                            <select
                              value={planForm.landing_days}
                              onChange={(e) => {
                                const d = Number(e.target.value);
                                setPlanForm({ ...planForm, landing_days: d, landing_valid_to: addDaysIsoDate(d) });
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold"
                            >
                              <option value={10}>10 jours (70 DT HT)</option>
                              <option value={20}>20 jours (120 DT HT · Réservation offerte)</option>
                              <option value={30}>30 jours (160 DT HT · Réservation offerte)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-stone-600 mb-1">Date début</label>
                            <input
                              type="date"
                              value={planForm.landing_valid_from || ''}
                              onChange={(e) => setPlanForm({ ...planForm, landing_valid_from: e.target.value })}
                              className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-stone-600 mb-1">Date fin (featured_until)</label>
                            <input
                              type="date"
                              value={planForm.landing_valid_to || ''}
                              onChange={(e) => setPlanForm({ ...planForm, landing_valid_to: e.target.value })}
                              className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Brique 2 : Sponsoring FB/IG */}
                    <div className={`p-4 rounded-2xl border ${planForm.sponsoring_enabled ? 'border-[#f95d00] bg-[#f95d00]/[0.03]' : 'border-stone-200'}`}>
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="flex items-center gap-2 font-bold text-xs text-[#100f0d]">
                          <input
                            type="checkbox"
                            checked={Boolean(planForm.sponsoring_enabled)}
                            onChange={(e) => setPlanForm({ ...planForm, sponsoring_enabled: e.target.checked })}
                            className="accent-[#f95d00]"
                          />
                          Campagne Sponsoring Facebook &amp; Instagram (Meta Ads)
                        </span>
                        <span className="text-xs font-bold text-[#f95d00]">10j: 120 DT · 20j: 200 DT · 30j: 280 DT</span>
                      </label>
                      {planForm.sponsoring_enabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3">
                          <div>
                            <label className="block text-xs text-stone-600 mb-1">Durée honoraires VC LOW</label>
                            <select
                              value={planForm.sponsoring_days}
                              onChange={(e) => {
                                const d = Number(e.target.value);
                                setPlanForm({ ...planForm, sponsoring_days: d, sponsoring_valid_to: addDaysIsoDate(d) });
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold"
                            >
                              <option value={10}>10 jours (120 DT HT)</option>
                              <option value={20}>20 jours (200 DT HT · Réservation offerte)</option>
                              <option value={30}>30 jours (280 DT HT · Réservation offerte)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-amber-900 mb-1">Budget pub Meta isolé (DT)</label>
                            <input
                              type="number"
                              min="0"
                              step="10"
                              value={planForm.budget_media_ht}
                              onChange={(e) => setPlanForm({ ...planForm, budget_media_ht: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-full px-2.5 py-2 rounded-lg border border-amber-400 bg-amber-50 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-stone-600 mb-1">Date fin campagne</label>
                            <input
                              type="date"
                              value={planForm.sponsoring_valid_to || ''}
                              onChange={(e) => setPlanForm({ ...planForm, sponsoring_valid_to: e.target.value })}
                              className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Brique 3 : Module Réservation Seul (si Premium Sur Devis) */}
                    {planForm.plan_code === 'premium_custom' && (
                      <div className={`p-4 rounded-2xl border ${planAutoCoupled ? 'border-emerald-500 bg-emerald-50/70' : planForm.booking_enabled ? 'border-[#f95d00] bg-[#f95d00]/[0.03]' : 'border-stone-200'}`}>
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="flex items-center gap-2 font-bold text-xs text-[#100f0d]">
                            <input
                              type="checkbox"
                              checked={Boolean(planAutoCoupled || planForm.booking_enabled)}
                              disabled={planAutoCoupled}
                              onChange={(e) => setPlanForm({ ...planForm, booking_enabled: e.target.checked })}
                              className="accent-[#f95d00]"
                            />
                            Module Réservation Seul (débloque Aujourd&apos;hui, Réservations, Plan 2D &amp; Espaces)
                          </span>
                          {planAutoCoupled ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold">
                              OFFERT AUTO (20j/30j)
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-[#f95d00]">49 DT/mois ou 10%</span>
                          )}
                        </label>
                        {!planAutoCoupled && planForm.booking_enabled && (
                          <div className="mt-3">
                            <select
                              value={planForm.booking_billing_model || 'fixed_49'}
                              onChange={(e) => setPlanForm({ ...planForm, booking_billing_model: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold"
                            >
                              <option value="fixed_49">Forfait fixe — 49,000 DT HT / mois (0% commission)</option>
                              <option value="commission_10">Modèle Commission — 0,000 DT fixe + 10% / réservation confirmée</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                    <button type="button" onClick={() => setModalTenant(null)} className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-bold">
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSavePlan}
                      style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50"
                    >
                      {saving ? 'Enregistrement…' : "Enregistrer l'offre & les droits"}
                    </button>
                  </div>
                </>
              )}

              {modalTab === 'quote' && liveQuotePreview && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">Type de document</label>
                      <select
                        value={quoteForm.doc_type}
                        onChange={(e) => setQuoteForm({ ...quoteForm, doc_type: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                      >
                        <option value="devis">Devis commercial VC LOW</option>
                        <option value="facture">Facture éditeur VC LOW</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">Offre / Base</label>
                      <select
                        value={quoteForm.plan_code}
                        onChange={(e) => setQuoteForm({ ...quoteForm, plan_code: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                      >
                        <option value="essentiel">Pack Essentiel</option>
                        <option value="pro">Pack Pro</option>
                        <option value="premium_custom">Premium Sur Devis (Briques)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        {quoteForm.plan_code === 'premium_custom' ? 'Remise honoraires % (0-15)' : 'Période'}
                      </label>
                      {quoteForm.plan_code === 'premium_custom' ? (
                        <input
                          type="number"
                          min="0"
                          max="15"
                          placeholder={`Auto (${liveQuotePreview.discount_pct}%)`}
                          value={quoteForm.custom_discount_pct}
                          onChange={(e) => setQuoteForm({ ...quoteForm, custom_discount_pct: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                        />
                      ) : (
                        <select
                          value={quoteForm.billing_cycle}
                          onChange={(e) => setQuoteForm({ ...quoteForm, billing_cycle: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold"
                        >
                          <option value="monthly">Mensuel</option>
                          <option value="quarterly">Trimestriel</option>
                        </select>
                      )}
                    </div>
                  </div>

                  {quoteForm.plan_code === 'premium_custom' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-stone-50 border border-stone-200">
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs font-bold">
                          <input type="checkbox" checked={quoteForm.landing_enabled} onChange={(e) => setQuoteForm({ ...quoteForm, landing_enabled: e.target.checked })} className="accent-[#f95d00]" />
                          Landing Page
                        </label>
                        {quoteForm.landing_enabled && (
                          <select value={quoteForm.landing_days} onChange={(e) => setQuoteForm({ ...quoteForm, landing_days: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded-lg border text-xs">
                            <option value={10}>10j · 70 DT HT</option>
                            <option value={20}>20j · 120 DT HT</option>
                            <option value={30}>30j · 160 DT HT</option>
                          </select>
                        )}
                      </div>
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs font-bold">
                          <input type="checkbox" checked={quoteForm.sponsoring_enabled} onChange={(e) => setQuoteForm({ ...quoteForm, sponsoring_enabled: e.target.checked })} className="accent-[#f95d00]" />
                          Sponsoring FB/IG
                        </label>
                        {quoteForm.sponsoring_enabled && (
                          <>
                            <select value={quoteForm.sponsoring_days} onChange={(e) => setQuoteForm({ ...quoteForm, sponsoring_days: Number(e.target.value) })} className="w-full px-2 py-1.5 rounded-lg border text-xs">
                              <option value={10}>10j · 120 DT HT</option>
                              <option value={20}>20j · 200 DT HT</option>
                              <option value={30}>30j · 280 DT HT</option>
                            </select>
                            <input
                              type="number"
                              min="0"
                              placeholder="Budget pub Meta (DT)"
                              value={quoteForm.budget_media_ht}
                              onChange={(e) => setQuoteForm({ ...quoteForm, budget_media_ht: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-full px-2 py-1.5 rounded-lg border border-amber-400 bg-amber-50 text-xs font-bold"
                            />
                          </>
                        )}
                      </div>
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs font-bold">
                          <input
                            type="checkbox"
                            checked={liveQuotePreview.auto_coupled_booking || quoteForm.booking_enabled}
                            disabled={liveQuotePreview.auto_coupled_booking}
                            onChange={(e) => setQuoteForm({ ...quoteForm, booking_enabled: e.target.checked })}
                            className="accent-[#f95d00]"
                          />
                          Réservation Seul
                        </label>
                        {liveQuotePreview.auto_coupled_booking ? (
                          <p className="text-xs font-bold text-emerald-700">Offert auto (20j/30j)</p>
                        ) : quoteForm.booking_enabled ? (
                          <select value={quoteForm.booking_model} onChange={(e) => setQuoteForm({ ...quoteForm, booking_model: e.target.value })} className="w-full px-2 py-1.5 rounded-lg border text-xs">
                            <option value="fixed_49">Forfait 49 DT HT</option>
                            <option value="commission_10">0 DT + 10%</option>
                          </select>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {/* Récapitulatif financier du PDF */}
                  <div className="p-4 rounded-2xl bg-[#f6f4f1] border border-stone-200 space-y-1.5 text-xs">
                    <div className="flex justify-between"><span>Sous-total honoraires VC LOW HT</span><strong><Money amount={liveQuotePreview.service_subtotal_ht} /></strong></div>
                    {liveQuotePreview.discount_pct > 0 && (
                      <div className="flex justify-between text-emerald-700 font-bold">
                        <span>Remise groupée (-{liveQuotePreview.discount_pct}% sur honoraires uniquement)</span>
                        <span>- <Money amount={liveQuotePreview.discount_amount_ht} /></span>
                      </div>
                    )}
                    <div className="flex justify-between"><span>Honoraires nets HT</span><strong><Money amount={liveQuotePreview.service_net_ht} /></strong></div>
                    <div className="flex justify-between"><span>TVA ({liveQuotePreview.tva_pct}%)</span><strong><Money amount={liveQuotePreview.tva_amount} /></strong></div>
                    <div className="flex justify-between text-sm font-bold text-[#f95d00] pt-1 border-t border-stone-300">
                      <span>Total Honoraires VC LOW TTC</span>
                      <span><Money amount={liveQuotePreview.service_ttc} /></span>
                    </div>
                    {liveQuotePreview.budget_media_ht > 0 && (
                      <div className="flex justify-between font-bold text-amber-900 pt-1">
                        <span>Budget Média Meta isolé (hors honoraires &amp; remise)</span>
                        <span><Money amount={liveQuotePreview.budget_media_ht} /></span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-sora font-extrabold text-[#100f0d] pt-2 border-t border-stone-300">
                      <span>Total Général</span>
                      <span><Money amount={liveQuotePreview.total_a_regler_ttc} /></span>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    placeholder="Conditions particulières ou notes à imprimer sur le PDF…"
                    value={quoteForm.notes}
                    onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                  />

                  <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
                    <button type="button" onClick={() => setModalTenant(null)} className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-bold">
                      Fermer
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleGenerateVcLowQuote(true)}
                      style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>picture_as_pdf</span>
                      {saving ? 'Génération…' : `Créer & Télécharger ${quoteForm.doc_type === 'facture' ? 'la Facture' : 'le Devis'} PDF`}
                    </button>
                  </div>
                </>
              )}

              {modalTab === 'info' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { key: 'nom', label: "Nom de l'établissement" },
                      { key: 'ville', label: 'Ville' },
                      { key: 'adresse', label: 'Adresse' },
                      { key: 'email', label: 'E-mail' },
                      { key: 'telephone', label: 'Téléphone' },
                      { key: 'description', label: 'Description' },
                    ].map((f) => (
                      <div key={f.key}>
                        <label className="block text-xs font-bold text-stone-700 mb-1">{f.label}</label>
                        <input
                          type="text"
                          value={infoForm[f.key] || ''}
                          onChange={(e) => setInfoForm({ ...infoForm, [f.key]: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                    <button type="button" onClick={() => setModalTenant(null)} className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-bold">
                      Annuler
                    </button>
                    <button
                      type="button"
                      disabled={saving || !infoForm.nom}
                      onClick={handleSaveInfo}
                      style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50"
                    >
                      {saving ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </PortalLayout>
  );
}
