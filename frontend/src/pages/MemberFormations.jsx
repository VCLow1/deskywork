import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { formationApi } from '../services/api';
import PortalLayout from '../components/layout/PortalLayout';
import Pagination from '../components/Pagination';
import Money from '../components/common/Money';
import { formatDateDMY, formatTime24h, getTodayTunisYmd } from '../utils/format';

const ITEMS_PER_PAGE = 10;

const STATUT_INSCRIPTION_LABELS = {
  confirmee: 'Confirmée',
  en_attente: "Liste d'attente",
  annulee: 'Annulée',
};

function getFormationPrices(f) {
  const tva = Number.isFinite(Number(f?.tva_pct)) ? Number(f.tva_pct) : 19;
  const ttc = Number(f?.prix_ttc ?? f?.prix_inscription ?? 0);
  const ht = Number(f?.prix_ht ?? (ttc > 0 ? Math.round((ttc / (1 + tva / 100)) * 1000) / 1000 : 0));
  const isFree = Boolean(f?.est_gratuit || f?.programme?.includes('[SESSION_GRATUITE]') || (ttc <= 0 && ht <= 0));
  return { ht, ttc, tva, isFree };
}

export default function MemberFormations({ session }) {
  const [profile, setProfile] = useState(null);
  const [formations, setFormations] = useState([]);
  const [myInscriptions, setMyInscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedFormation, setSelectedFormation] = useState(null);
  const [paymentModalFormation, setPaymentModalFormation] = useState(null);
  const [saving, setSaving] = useState(null);
  const [pageCatalogue, setPageCatalogue] = useState(1);
  const [pageInscriptions, setPageInscriptions] = useState(1);

  // Filtres principaux épurés (RM-28) : Recherche, Catégorie, Date + bouton "Plus de filtres"
  const [filterSearch, setFilterSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [filterCity, setFilterCity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDispo, setFilterDispo] = useState('all');

  const navigate = useNavigate();

  useEffect(() => { loadUserData(); }, []);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(''), 6000);
    return () => clearTimeout(t);
  }, [success]);

  const loadUserData = async () => {
    try {
      setLoading(true);
      const { data: prof } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
      setProfile(prof);
      await refreshData();
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  };

  const refreshData = async () => {
    try {
      const [fList, myList] = await Promise.all([
        formationApi.getAll({}),
        formationApi.getMesFormations(),
      ]);
      setFormations(fList.formations || []);
      setMyInscriptions(myList.inscriptions || []);
    } catch (e) {
      setError('Erreur de chargement : ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenRegister = (formation) => {
    const { isFree } = getFormationPrices(formation);
    const remaining = formation.places_restantes ?? Math.max(0, (formation.capacite_max || 0) - (formation.nb_inscrits || 0));
    if (!isFree && remaining > 0) {
      setPaymentModalFormation(formation);
    } else {
      executeRegister(formation.id, 'sur_place');
    }
  };

  const executeRegister = async (formationId, mode = 'sur_place') => {
    setError('');
    setSaving(formationId);
    try {
      const res = await formationApi.inscrire(formationId, { mode });
      setPaymentModalFormation(null);
      if (res.liste_attente) {
        setSuccess("Atelier complet — vous avez été inscrit en liste d'attente.");
      } else {
        setSuccess(res.message || 'Inscription confirmée avec succès !');
      }
      await refreshData();
    } catch (err) {
      setError(err.message || "Une erreur est survenue lors de l'inscription.");
    } finally {
      setSaving(null);
    }
  };

  const handleUnregister = async (formation) => {
    const delai = Number(formation?.delai_desinscription_heures ?? 24);
    if (!window.confirm(`Confirmer votre désinscription de « ${formation.titre} » ? Le formateur sera automatiquement notifié (délai limite : ${delai}h avant le début).`)) {
      return;
    }
    setError('');
    setSaving(formation.id);
    try {
      const res = await formationApi.desinscrire(formation.id);
      setSuccess(res?.message || 'Inscription annulée. Le formateur a été notifié.');
      await refreshData();
    } catch (err) {
      setError(err.message || 'Désinscription impossible.');
    } finally {
      setSaving(null);
    }
  };

  const getInscriptionFor = (formationId) =>
    myInscriptions.find((m) => m.formation_id === formationId && m.statut !== 'annulee') || null;

  const activeInscriptions = useMemo(
    () => myInscriptions.filter((m) => m.statut !== 'annulee'),
    [myInscriptions]
  );

  const availableCities = useMemo(
    () => Array.from(new Set(formations.map((f) => f.ville || f.etablissement).filter(Boolean))),
    [formations]
  );

  const availableCategories = useMemo(
    () => Array.from(new Set(formations.map((f) => f.categorie || f.thematique || 'Atelier').filter(Boolean))),
    [formations]
  );

  const filteredFormations = useMemo(() => {
    return formations.filter((f) => {
      if (filterSearch.trim()) {
        const q = filterSearch.toLowerCase();
        const matchTitle = (f.titre || '').toLowerCase().includes(q);
        const matchDesc = (f.description || '').toLowerCase().includes(q);
        const matchTrainer = (f.profiles ? `${f.profiles.prenom} ${f.profiles.nom}` : '').toLowerCase().includes(q);
        const matchSalle = (f.salle_nom || f.espaces?.nom || '').toLowerCase().includes(q);
        if (!matchTitle && !matchDesc && !matchTrainer && !matchSalle) return false;
      }
      if (filterCategory !== 'all') {
        const cat = (f.categorie || f.thematique || 'Atelier').toLowerCase();
        if (cat !== filterCategory.toLowerCase()) return false;
      }
      if (filterDate && f.date_debut) {
        const fDate = new Date(f.date_debut).toISOString().slice(0, 10);
        if (fDate !== filterDate) return false;
      }
      if (filterCity !== 'all') {
        const city = (f.ville || f.etablissement || '').toLowerCase();
        if (!city.includes(filterCity.toLowerCase())) return false;
      }
      if (filterStatus !== 'all' && f.statut !== filterStatus) return false;
      if (filterDispo === 'available_only') {
        const rem = f.places_restantes ?? Math.max(0, (f.capacite_max || 0) - (f.nb_inscrits || 0));
        if (rem <= 0) return false;
      }
      return true;
    });
  }, [formations, filterSearch, filterCategory, filterDate, filterCity, filterStatus, filterDispo]);

  const activeExtraFilterCount = (filterCity !== 'all' ? 1 : 0) + (filterStatus !== 'all' ? 1 : 0) + (filterDispo !== 'all' ? 1 : 0);
  const hasAnyFilter = Boolean(filterSearch || filterCategory !== 'all' || filterDate || activeExtraFilterCount > 0);

  const pagedFormations = filteredFormations.slice((pageCatalogue - 1) * ITEMS_PER_PAGE, pageCatalogue * ITEMS_PER_PAGE);
  const pagedInscriptions = activeInscriptions.slice((pageInscriptions - 1) * ITEMS_PER_PAGE, pageInscriptions * ITEMS_PER_PAGE);

  if (loading) {
    return (
      <PortalLayout profile={profile} onLogout={() => supabase.auth.signOut()}>
        <div className="flex items-center justify-center py-24">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#f95d00]" />
        </div>
      </PortalLayout>
    );
  }

  return (
    <PortalLayout profile={profile} onLogout={() => supabase.auth.signOut()}>
      <div className="max-w-[1400px] mx-auto overflow-x-hidden space-y-6 pb-8">
        {/* En-tête */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-lg bg-[#f95d00]/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 16 }}>school</span>
            </span>
            <span className="text-xs font-bold uppercase tracking-widest text-[#f95d00]">Catalogue</span>
          </div>
          <h1 className="font-sora font-bold text-primary text-2xl sm:text-3xl">Formations &amp; Ateliers</h1>
          <p className="text-sm text-on-surface-variant mt-0.5">
            Découvrez nos sessions animées par des experts et inscrivez-vous en un clic.
          </p>
        </div>

        {/* Alertes */}
        {error && (
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-red-50 text-red-800 border border-red-200 text-sm">
            <span className="material-symbols-outlined text-red-500 shrink-0" style={{ fontSize: 18 }}>error</span>
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => setError('')} className="text-red-500 shrink-0 cursor-pointer">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
            </button>
          </div>
        )}
        {success && (
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-sm">
            <span className="material-symbols-outlined text-emerald-600 shrink-0" style={{ fontSize: 18 }}>check_circle</span>
            <div className="flex-1">
              <span>{success}</span>
              {success.toLowerCase().includes('règlement') && (
                <button type="button" onClick={() => navigate('/member/payments')} className="ml-3 underline font-bold text-emerald-900 text-xs cursor-pointer">
                  Voir mes paiements →
                </button>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ══ CATALOGUE ÉPURÉ (RM-28) ══ */}
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-sora font-bold text-primary text-base flex items-center gap-2">
                <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 18 }}>explore</span>
                Ateliers &amp; Formations
                <span className="text-xs font-bold text-[#c2410c] bg-[#f95d00]/10 px-2.5 py-0.5 rounded-full">
                  {filteredFormations.length}
                </span>
              </h2>
            </div>

            {/* Barre de filtres épurée : Recherche, Catégorie, Date + bouton "Plus de filtres" */}
            <div className="bg-white dark:bg-[#1a1917] rounded-2xl border border-outline-variant/20 p-3.5 shadow-xs space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                <div className="sm:col-span-5 relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/60" style={{ fontSize: 18 }}>search</span>
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => { setFilterSearch(e.target.value); setPageCatalogue(1); }}
                    placeholder="Rechercher un atelier, formateur…"
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-outline-variant/30 bg-surface-container-low text-primary focus:outline-none focus:border-[#f95d00]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={filterCategory}
                    onChange={(e) => { setFilterCategory(e.target.value); setPageCatalogue(1); }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-outline-variant/30 bg-surface-container-low text-primary focus:outline-none focus:border-[#f95d00]"
                  >
                    <option value="all">Toutes catégories</option>
                    {availableCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="date"
                    min={getTodayTunisYmd()}
                    value={filterDate}
                    onChange={(e) => { setFilterDate(e.target.value); setPageCatalogue(1); }}
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-outline-variant/30 bg-surface-container-low text-primary focus:outline-none focus:border-[#f95d00]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setShowMoreFilters((v) => !v)}
                    className={`w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      showMoreFilters || activeExtraFilterCount > 0
                        ? 'border-[#f95d00] bg-[#f95d00]/10 text-[#c2410c]'
                        : 'border-outline-variant/30 text-on-surface-variant hover:border-[#f95d00]/50'
                    }`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>tune</span>
                    <span>Plus de filtres</span>
                    {activeExtraFilterCount > 0 && (
                      <span className="px-1.5 rounded-full bg-[#f95d00] text-white text-xs">{activeExtraFilterCount}</span>
                    )}
                  </button>
                </div>
              </div>

              {showMoreFilters && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-outline-variant/15">
                  <select
                    value={filterCity}
                    onChange={(e) => { setFilterCity(e.target.value); setPageCatalogue(1); }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-outline-variant/30 bg-surface-container-low text-primary"
                  >
                    <option value="all">Toutes villes / établissements</option>
                    {availableCities.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => { setFilterStatus(e.target.value); setPageCatalogue(1); }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-outline-variant/30 bg-surface-container-low text-primary"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="planifiee">Planifiée</option>
                    <option value="publiee">Publiée</option>
                    <option value="en_cours">En cours</option>
                    <option value="terminee">Terminée</option>
                  </select>
                  <select
                    value={filterDispo}
                    onChange={(e) => { setFilterDispo(e.target.value); setPageCatalogue(1); }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-outline-variant/30 bg-surface-container-low text-primary"
                  >
                    <option value="all">Toutes disponibilités</option>
                    <option value="available_only">Places disponibles uniquement</option>
                  </select>
                </div>
              )}

              {hasAnyFilter && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterSearch('');
                      setFilterCategory('all');
                      setFilterDate('');
                      setFilterCity('all');
                      setFilterStatus('all');
                      setFilterDispo('all');
                      setPageCatalogue(1);
                    }}
                    className="text-xs text-[#f95d00] font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>
                    Réinitialiser les filtres
                  </button>
                </div>
              )}
            </div>

            {/* Grille catalogue */}
            {filteredFormations.length === 0 ? (
              <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/20 p-10 text-center">
                <span className="material-symbols-outlined text-on-surface-variant/30 block mb-3" style={{ fontSize: 44 }}>search_off</span>
                <p className="font-bold text-primary mb-1">Aucune formation ne correspond à vos critères</p>
                <p className="text-sm text-on-surface-variant">Modifiez votre recherche ou réinitialisez les filtres.</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {pagedFormations.map((f) => {
                    const myInsc = getInscriptionFor(f.id);
                    const enrolled = Boolean(myInsc);
                    const isWaitlisted = myInsc?.statut === 'en_attente';
                    const isSaving = saving === f.id;
                    const remaining = f.places_restantes ?? Math.max(0, (f.capacite_max || 0) - (f.nb_inscrits || 0));
                    const isFull = remaining <= 0;
                    const prices = getFormationPrices(f);
                    const salleNom = f.salle_nom || f.espaces?.nom || null;

                    return (
                      <div
                        key={f.id}
                        className={`bg-white dark:bg-[#1a1917] rounded-3xl border flex flex-col transition-all hover:shadow-md ${
                          enrolled ? 'border-[#f95d00]/40' : 'border-outline-variant/20'
                        }`}
                      >
                        <div className={`h-1.5 rounded-t-3xl ${enrolled ? 'bg-emerald-500' : isFull ? 'bg-amber-400' : 'bg-[#f95d00]/75'}`} />

                        <div className="p-5 flex flex-col flex-1 gap-3">
                          {/* Ligne badges : catégorie, badge Inscrit, prix HT/TTC */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="text-xs font-bold text-[#c2410c] bg-[#f95d00]/10 px-2.5 py-0.5 rounded-full">
                                {f.categorie || 'Atelier'}
                              </span>
                              {enrolled && (
                                <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full ${
                                  isWaitlisted ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}>
                                  <span className="material-symbols-outlined" style={{ fontSize: 13 }}>
                                    {isWaitlisted ? 'hourglass_top' : 'check_circle'}
                                  </span>
                                  {isWaitlisted ? "Liste d'attente" : 'Inscrit'}
                                </span>
                              )}
                            </div>

                            {/* Prix HT / TTC (RM-28) */}
                            <div className="text-right shrink-0">
                              {prices.isFree ? (
                                <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                                  Gratuit
                                </span>
                              ) : (
                                <>
                                  <p className="font-sora font-bold text-primary text-sm leading-tight">
                                    <Money amount={prices.ttc} showTaxType="TTC" />
                                  </p>
                                  <p className="text-xs text-on-surface-variant">
                                    <Money amount={prices.ht} showTaxType="HT" />
                                  </p>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Titre strictement séparé du nom de salle */}
                          <div>
                            <h3 className="font-sora font-bold text-primary text-base leading-snug mb-1">{f.titre}</h3>
                            <p className="text-xs text-on-surface-variant line-clamp-2">{f.description || 'Session animée au sein de l\'établissement.'}</p>
                          </div>

                          {/* Métadonnées : Formateur, Salle (séparée), Date, Places restantes */}
                          <div className="space-y-1.5 text-xs text-on-surface-variant mt-auto">
                            <div className="flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 15 }}>person</span>
                              <span>Formateur : <strong className="text-primary">{f.profiles ? `${f.profiles.prenom} ${f.profiles.nom}` : 'Intervenant'}</strong></span>
                            </div>
                            {salleNom && (
                              <div className="flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 15 }}>meeting_room</span>
                                <span>Salle : <strong className="text-primary">{salleNom}</strong></span>
                              </div>
                            )}
                            <div className="flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 15 }}>calendar_today</span>
                              <span>
                                {formatDateDMY(f.date_debut)} · {formatTime24h(f.date_debut)} – {formatTime24h(f.date_fin)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 15 }}>group</span>
                              <span>
                                {isFull ? (
                                  <strong className="text-amber-700">Complet (liste d&apos;attente ouverte)</strong>
                                ) : (
                                  <>
                                    <strong className="text-primary">{remaining}</strong> place{remaining > 1 ? 's' : ''} restante{remaining > 1 ? 's' : ''} / {f.capacite_max}
                                  </>
                                )}
                              </span>
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="flex gap-2 pt-3 border-t border-outline-variant/15">
                            <button
                              type="button"
                              onClick={() => setSelectedFormation(f)}
                              className="flex-1 py-2 border border-outline-variant/30 text-on-surface-variant font-bold rounded-xl text-xs hover:bg-surface-container transition cursor-pointer"
                            >
                              Programme
                            </button>
                            {enrolled ? (
                              <button
                                type="button"
                                disabled
                                className="flex-1 py-2 bg-emerald-50 text-emerald-700 font-bold rounded-xl text-xs border border-emerald-200 flex items-center justify-center gap-1"
                              >
                                <span className="material-symbols-outlined" style={{ fontSize: 14 }}>check_circle</span>
                                {isWaitlisted ? "En attente" : 'Inscrit'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenRegister(f)}
                                disabled={isSaving}
                                style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                                className="flex-1 py-2 font-bold rounded-xl text-xs hover:opacity-95 transition disabled:opacity-60 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                {isSaving ? 'Inscription…' : isFull ? "Liste d'attente" : "S'inscrire"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Pagination
                  currentPage={pageCatalogue}
                  totalItems={filteredFormations.length}
                  itemsPerPage={ITEMS_PER_PAGE}
                  onPageChange={setPageCatalogue}
                  label="formations"
                />
              </>
            )}
          </div>

          {/* ══ MES INSCRIPTIONS & DÉSINSCRIPTION RG-49 ══ */}
          <div className="min-w-0">
            <h2 className="font-sora font-bold text-primary text-base mb-4 flex items-center gap-2">
              <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 18 }}>assignment_turned_in</span>
              Mes inscriptions
              {activeInscriptions.length > 0 && (
                <span className="text-xs font-bold text-[#c2410c] bg-[#f95d00]/10 px-2 py-0.5 rounded-full">
                  {activeInscriptions.length}
                </span>
              )}
            </h2>

            <div className="space-y-3">
              {activeInscriptions.length === 0 ? (
                <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/20 p-6 text-center">
                  <span className="material-symbols-outlined text-on-surface-variant/30 block mb-2" style={{ fontSize: 36 }}>event_busy</span>
                  <p className="text-sm font-semibold text-primary">Aucune inscription active.</p>
                  <p className="text-xs text-on-surface-variant mt-1">Sélectionnez un atelier dans le catalogue.</p>
                </div>
              ) : (
                pagedInscriptions.map((my) => {
                  const item = my.formations;
                  if (!item) return null;
                  const isSaving = saving === item.id;
                  const prices = getFormationPrices(item);
                  const delaiHeures = Number(item.delai_desinscription_heures ?? 24);
                  const hoursLeft = item.date_debut ? (new Date(item.date_debut).getTime() - Date.now()) / 3600000 : 999;
                  const deadlinePassed = my.statut === 'confirmee' && hoursLeft < delaiHeures;

                  return (
                    <div key={my.id} className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/20 p-4 space-y-2.5 shadow-2xs">
                      <div className="flex justify-between items-start gap-2">
                        <h4 className="font-sora font-bold text-primary text-sm leading-snug flex-1">{item.titre}</h4>
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                          my.statut === 'confirmee' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}>
                          {STATUT_INSCRIPTION_LABELS[my.statut] || my.statut}
                        </span>
                      </div>

                      <div className="space-y-1 text-xs text-on-surface-variant">
                        {item.espaces?.nom && (
                          <div className="flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 14 }}>meeting_room</span>
                            <span>Salle : <strong className="text-primary">{item.espaces.nom}</strong></span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 14 }}>calendar_today</span>
                          <span>{formatDateDMY(item.date_debut)} · {formatTime24h(item.date_debut)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/15 text-xs">
                        {prices.isFree ? (
                          <span className="font-bold text-emerald-700">Gratuit</span>
                        ) : (
                          <span className="font-bold text-primary">
                            <Money amount={prices.ttc} showTaxType="TTC" />
                          </span>
                        )}
                        <span className={`font-bold px-2 py-0.5 rounded-md ${
                          my.statut_paiement === 'paye' ? 'bg-emerald-50 text-emerald-700' :
                          my.statut_paiement === 'gratuit' ? 'bg-slate-100 text-slate-600' :
                          'bg-amber-50 text-amber-800'
                        }`}>
                          {my.statut_paiement === 'paye' ? 'Payé' : my.statut_paiement === 'gratuit' ? 'Gratuit' : 'À régler sur place'}
                        </span>
                      </div>

                      {/* Délai RG-49 */}
                      <p className="text-xs text-on-surface-variant">
                        {deadlinePassed
                          ? `Délai de désinscription dépassé (${delaiHeures}h avant le début — RG-49).`
                          : `Désinscription autorisée jusqu'à ${delaiHeures}h avant le début.`}
                      </p>

                      <div className="flex gap-2 pt-1">
                        {deadlinePassed ? (
                          <button
                            type="button"
                            onClick={() => navigate('/dashboard/messages?tab=demandes')}
                            className="flex-1 py-2 border border-outline-variant/30 text-primary font-bold rounded-xl text-xs hover:border-[#f95d00] cursor-pointer"
                          >
                            Contacter l&apos;établissement
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleUnregister(item)}
                            disabled={isSaving}
                            className="flex-1 py-2 border border-red-200 text-red-600 font-bold rounded-xl text-xs hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                          >
                            {isSaving ? 'Annulation…' : 'Se désinscrire'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <Pagination
                currentPage={pageInscriptions}
                totalItems={activeInscriptions.length}
                itemsPerPage={ITEMS_PER_PAGE}
                onPageChange={setPageInscriptions}
                label="inscriptions"
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── Modale Confirmation inscription payante (HT/TTC) ── */}
      {paymentModalFormation && (() => {
        const prices = getFormationPrices(paymentModalFormation);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <div className="relative w-full max-w-lg bg-white dark:bg-[#1a1917] rounded-3xl shadow-2xl overflow-hidden border border-outline-variant/15">
              <div className="p-6 border-b border-outline-variant/15 flex justify-between items-start gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#c2410c] bg-[#f95d00]/10 px-2.5 py-1 rounded-full">
                    Inscription formation
                  </span>
                  <h3 className="font-sora font-bold text-xl text-primary mt-2">{paymentModalFormation.titre}</h3>
                  {paymentModalFormation.espaces?.nom && (
                    <p className="text-xs text-on-surface-variant mt-0.5">Salle : {paymentModalFormation.espaces.nom}</p>
                  )}
                </div>
                <button type="button" onClick={() => setPaymentModalFormation(null)} className="w-8 h-8 rounded-full border border-outline-variant/30 flex items-center justify-center cursor-pointer">
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div className="p-4 rounded-2xl bg-[#fff3eb] dark:bg-[#f95d00]/10 border border-[#f95d00]/25 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-on-surface-variant">Tarif de l&apos;atelier</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      HT : <Money amount={prices.ht} showTaxType="HT" /> · TVA {prices.tva}%
                    </p>
                  </div>
                  <p className="font-sora font-bold text-xl text-[#f95d00]">
                    <Money amount={prices.ttc} showTaxType="TTC" />
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  <strong>Règlement sur place</strong> (espèces, chèque ou virement) lors de votre arrivée à l&apos;établissement. Un reçu PDF numéroté sera disponible dans <strong>Mes paiements</strong> après encaissement.
                </div>
              </div>
              <div className="p-5 border-t border-outline-variant/15 flex gap-3">
                <button type="button" onClick={() => setPaymentModalFormation(null)} className="flex-1 py-3 border border-outline-variant/30 rounded-2xl text-xs font-bold cursor-pointer">
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => executeRegister(paymentModalFormation.id, 'sur_place')}
                  disabled={saving === paymentModalFormation.id}
                  style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                  className="flex-1 py-3 rounded-2xl text-xs font-bold shadow-xs disabled:opacity-60 cursor-pointer"
                >
                  {saving === paymentModalFormation.id ? 'Validation…' : "Confirmer l'inscription"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Modale Programme ── */}
      {selectedFormation && (() => {
        const prices = getFormationPrices(selectedFormation);
        const enrolled = Boolean(getInscriptionFor(selectedFormation.id));
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
            <div className="relative w-full max-w-3xl bg-white dark:bg-[#1a1917] rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden border border-outline-variant/15">
              <div className="p-5 sm:p-6 border-b border-outline-variant/15 flex justify-between items-start gap-4">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#c2410c] bg-[#f95d00]/10 px-3 py-1 rounded-full">
                    Programme · {selectedFormation.categorie || 'Atelier'}
                  </span>
                  <h2 className="font-sora font-bold text-xl sm:text-2xl text-primary mt-3 leading-tight">
                    {selectedFormation.titre}
                  </h2>
                </div>
                <button type="button" onClick={() => setSelectedFormation(null)} className="h-9 w-9 rounded-full border border-outline-variant/25 flex items-center justify-center shrink-0 cursor-pointer">
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-1.5">Description</p>
                      <p className="text-sm leading-6 text-primary">{selectedFormation.description || 'Aucune description renseignée pour cet atelier.'}</p>
                    </div>
                    {selectedFormation.programme && (
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-1.5">Déroulement</p>
                        <div className="space-y-2 text-sm leading-6 text-primary">
                          {selectedFormation.programme.replace(/🎓 \[SESSION_GRATUITE\]\n?/g, '').split('\n').map((line, idx) => (
                            <p key={idx} className="break-words">{line || '\u00A0'}</p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 rounded-2xl bg-surface-container-low/50 border border-outline-variant/15 p-4 text-xs">
                    <p className="font-bold uppercase tracking-widest text-on-surface-variant">Informations clés</p>
                    <p><strong>Formateur :</strong> {selectedFormation.profiles ? `${selectedFormation.profiles.prenom} ${selectedFormation.profiles.nom}` : 'Intervenant'}</p>
                    {selectedFormation.espaces?.nom && <p><strong>Salle :</strong> {selectedFormation.espaces.nom}</p>}
                    <p><strong>Date :</strong> {formatDateDMY(selectedFormation.date_debut)} · {formatTime24h(selectedFormation.date_debut)} – {formatTime24h(selectedFormation.date_fin)}</p>
                    <p><strong>Tarif :</strong> {prices.isFree ? 'Gratuit' : <><Money amount={prices.ttc} showTaxType="TTC" /> (<Money amount={prices.ht} showTaxType="HT" />)</>}</p>
                    <p><strong>Désinscription (RG-49) :</strong> jusqu&apos;à {Number(selectedFormation.delai_desinscription_heures ?? 24)}h avant le début</p>
                  </div>
                </div>
              </div>
              <div className="p-4 sm:p-5 border-t border-outline-variant/15 flex flex-col sm:flex-row gap-3">
                <button type="button" onClick={() => setSelectedFormation(null)} className="flex-1 py-2.5 border border-outline-variant/30 rounded-2xl text-sm font-bold cursor-pointer">
                  Fermer
                </button>
                {!enrolled && (
                  <button
                    type="button"
                    onClick={() => {
                      const f = selectedFormation;
                      setSelectedFormation(null);
                      handleOpenRegister(f);
                    }}
                    style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                    className="flex-1 py-2.5 rounded-2xl text-sm font-bold cursor-pointer"
                  >
                    S&apos;inscrire à cet atelier
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </PortalLayout>
  );
}
