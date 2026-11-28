import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { memberApi, memberPortalApi, documentsApi, rgpdApi, paymentApi } from '../services/api';
import PortalLayout from '../components/layout/PortalLayout';
import TunisianPhoneInput from '../components/common/TunisianPhoneInput';
import FileUploadField from '../components/common/FileUploadField';
import Money from '../components/common/Money';
import { formatDateDMY } from '../utils/format';

const DOC_TYPE_OPTIONS = [
  { value: 'cin_passeport', label: 'CIN / Passeport', icon: 'badge' },
  { value: 'contrat_abonnement', label: "Contrat d'abonnement", icon: 'description' },
  { value: 'attestation_domiciliation', label: 'Attestation de domiciliation', icon: 'corporate_fare' },
  { value: 'justificatif_etudiant', label: 'Justificatif étudiant', icon: 'school' },
  { value: 'autre', label: 'Autre pièce justificative', icon: 'attach_file' },
];

const RGPD_STATUT_STYLES = {
  en_attente: 'bg-amber-50 text-amber-800 border-amber-200',
  en_cours: 'bg-[#f95d00]/10 text-[#c2410c] border-[#f95d00]/25',
  traite: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  refuse: 'bg-red-50 text-red-700 border-red-200',
};
const RGPD_STATUT_LABELS = {
  en_attente: 'En attente',
  en_cours: 'En cours',
  traite: 'Traitée',
  refuse: 'Refusée',
};

function computeCompleteness(form, photoUrl) {
  const checks = [
    { key: 'prenom', label: 'Prénom', ok: Boolean(String(form.prenom || '').trim()) },
    { key: 'nom', label: 'Nom', ok: Boolean(String(form.nom || '').trim()) },
    { key: 'email', label: 'E-mail', ok: Boolean(String(form.email || '').trim()) },
    { key: 'telephone', label: 'Téléphone (+216)', ok: Boolean(String(form.telephone || '').trim()) },
    { key: 'cin', label: 'CIN', ok: Boolean(String(form.cin || '').trim()) },
    { key: 'entreprise', label: 'Entreprise', ok: Boolean(String(form.entreprise || '').trim()) },
    { key: 'photo_url', label: 'Photo de profil', ok: Boolean(String(photoUrl || '').trim()) },
  ];
  const filled = checks.filter((c) => c.ok).length;
  return {
    percent: Math.round((filled / checks.length) * 100),
    filled,
    total: checks.length,
    missing: checks.filter((c) => !c.ok),
  };
}

export default function MemberProfile({ session }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ['profil', 'documents', 'rgpd'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'profil';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  // Formulaire Profil (RM-33 : nom, prénom, email, téléphone +216, CIN, entreprise, photo)
  const [form, setForm] = useState({
    prenom: '',
    nom: '',
    email: '',
    telephone: '',
    cin: '',
    entreprise: '',
  });
  const [photoPreview, setPhotoPreview] = useState('');

  // Mes documents (RM-34 + RG-73)
  const [docsHub, setDocsHub] = useState({
    contracts: [],
    domiciliation: [],
    invoices: [],
    pieces: [],
    legal: { reglement_interieur: false, politique_confidentialite: false },
  });
  const [uploadForm, setUploadForm] = useState({ type_doc: 'cin_passeport', nom: '', url: '', fileName: '' });
  const [savingDoc, setSavingDoc] = useState(false);
  const [acceptingLegal, setAcceptingLegal] = useState('');
  const [downloadingInvId, setDownloadingInvId] = useState('');

  // Données & RGPD (RM-35 + RT-04)
  const [rgpdDemandes, setRgpdDemandes] = useState([]);
  const [exportingFormat, setExportingFormat] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteMotif, setDeleteMotif] = useState('');
  const [submittingDelete, setSubmittingDelete] = useState(false);
  const [notifications, setNotifications] = useState({
    email_reservations: true,
    email_abonnements: true,
    email_formations: true,
  });
  const [notifSaving, setNotifSaving] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['profil', 'documents', 'rgpd'].includes(t)) setActiveTab(t);
  }, [searchParams]);

  const switchTab = (id) => {
    setActiveTab(id);
    setSearchParams(id === 'profil' ? {} : { tab: id });
  };

  const showToast = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 4000);
  };
  const showError = (msg) => {
    setError(msg);
    setTimeout(() => setError(''), 5000);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      const [meRes, hubRes, rgpdRes] = await Promise.all([
        memberApi.getMe().catch(async () => {
          const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
          return { profile: data };
        }),
        documentsApi.getMyDocumentsHub().catch(() => null),
        rgpdApi.getMyRequests().catch(() => ({ demandes: [] })),
      ]);

      const prof = meRes?.profile || null;
      setProfile(prof);
      if (prof) {
        setForm({
          prenom: prof.prenom || '',
          nom: prof.nom || '',
          email: prof.email || session?.user?.email || '',
          telephone: prof.telephone || '',
          cin: prof.cin || '',
          entreprise: prof.entreprise || prof.notifications?.entreprise || '',
        });
        setPhotoPreview(prof.photo_url || '');
        if (prof.notifications) {
          setNotifications({
            email_reservations: prof.notifications.email_reservations ?? true,
            email_abonnements: prof.notifications.email_abonnements ?? true,
            email_formations: prof.notifications.email_formations ?? true,
          });
        }
      }
      if (hubRes) {
        setDocsHub({
          contracts: hubRes.contracts || [],
          domiciliation: hubRes.domiciliation || [],
          invoices: hubRes.invoices || [],
          pieces: hubRes.pieces || [],
          legal: hubRes.legal || { reglement_interieur: false, politique_confidentialite: false },
        });
      }
      setRgpdDemandes(rgpdRes?.demandes || []);
    } catch (e) {
      showError(e.message || 'Impossible de charger votre compte.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [session?.user?.id]);

  const completeness = useMemo(
    () => computeCompleteness(form, photoPreview || profile?.photo_url),
    [form, photoPreview, profile?.photo_url]
  );

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const updated = await memberApi.updateMe(form);
      const nextProf = updated?.profile || { ...profile, ...form };
      setProfile(nextProf);
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: nextProf }));
      showToast('Votre profil a été mis à jour avec succès.');
    } catch (err) {
      showError(err.message || 'Erreur lors de la mise à jour du profil.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUploaded = async ({ publicUrl }) => {
    try {
      await memberApi.updateMe({ photo_url: publicUrl });
      setPhotoPreview(publicUrl);
      setProfile((p) => ({ ...p, photo_url: publicUrl }));
      try {
        await supabase.auth.updateUser({ data: { photo_url: publicUrl, avatar_url: publicUrl } });
      } catch (_) {}
      window.dispatchEvent(new CustomEvent('profile-updated', { detail: { photo_url: publicUrl } }));
      showToast('Photo de profil mise à jour.');
    } catch (err) {
      showError(err.message || "Impossible d'enregistrer la photo.");
    }
  };

  const handleSaveDocument = async (e) => {
    e.preventDefault();
    if (!uploadForm.nom.trim() || !uploadForm.url) {
      showError('Veuillez déposer un fichier et renseigner son nom.');
      return;
    }
    setSavingDoc(true);
    try {
      await documentsApi.upload({
        type_doc: uploadForm.type_doc,
        nom: uploadForm.nom.trim(),
        url: uploadForm.url,
      });
      setUploadForm({ type_doc: 'cin_passeport', nom: '', url: '', fileName: '' });
      showToast('Pièce justificative ajoutée à votre dossier.');
      await loadData();
    } catch (err) {
      showError(err.message || "Erreur lors de l'enregistrement du document.");
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteUploadedDoc = async (doc) => {
    if (!window.confirm(`Supprimer le document « ${doc.nom} » ?`)) return;
    try {
      if (doc.source === 'profile' && doc.legacy_index !== undefined) {
        await memberApi.removeDocument(doc.legacy_index);
      } else {
        await documentsApi.deleteDocument(doc.id);
      }
      showToast('Document supprimé.');
      await loadData();
    } catch (err) {
      showError(err.message);
    }
  };

  const handleAcceptLegal = async (typeDoc) => {
    setAcceptingLegal(typeDoc);
    try {
      await documentsApi.accept(typeDoc);
      showToast('Document légal accepté.');
      await loadData();
    } catch (err) {
      showError(err.message);
    } finally {
      setAcceptingLegal('');
    }
  };

  const handleDownloadInvoice = async (inv) => {
    setDownloadingInvId(inv.id);
    try {
      await paymentApi.downloadMemberInvoicePdf(inv.id, inv.numero);
    } catch (err) {
      showError(err.message || 'Impossible de télécharger la facture.');
    } finally {
      setDownloadingInvId('');
    }
  };

  const handleExportRgpd = async (format) => {
    setExportingFormat(format);
    setError('');
    try {
      await rgpdApi.exportData(format);
      showToast(`Export ${format.toUpperCase()} téléchargé avec succès.`);
      const reqRes = await rgpdApi.getMyRequests().catch(() => null);
      if (reqRes?.demandes) setRgpdDemandes(reqRes.demandes);
    } catch (err) {
      showError(err.message || "Impossible d'exporter vos données.");
    } finally {
      setExportingFormat('');
    }
  };

  const handleSubmitDeleteRequest = async () => {
    setSubmittingDelete(true);
    setError('');
    try {
      const res = await rgpdApi.submitRequest({
        type_demande: 'suppression',
        motif: deleteMotif.trim() || 'Demande de suppression de compte (RGPD)',
      });
      setShowDeleteModal(false);
      setDeleteMotif('');
      showToast(res?.message || 'Votre demande de suppression de compte a été transmise.');
      const reqRes = await rgpdApi.getMyRequests().catch(() => null);
      if (reqRes?.demandes) setRgpdDemandes(reqRes.demandes);
    } catch (err) {
      showError(err.message || "Impossible d'enregistrer la demande de suppression.");
    } finally {
      setSubmittingDelete(false);
    }
  };

  const handleNotificationToggle = async (key) => {
    const updated = { ...notifications, [key]: !notifications[key] };
    setNotifications(updated);
    setNotifSaving(true);
    try {
      await memberPortalApi.updateSettings({ notifications: updated });
    } catch (_) {
      setNotifications(notifications);
    } finally {
      setNotifSaving(false);
    }
  };

  const pendingDeletion = rgpdDemandes.find(
    (d) => d.type_demande === 'suppression' && ['en_attente', 'en_cours'].includes(d.statut)
  );
  const initials = `${form.prenom?.[0] || ''}${form.nom?.[0] || ''}`.toUpperCase() || 'M';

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
      <div className="max-w-5xl mx-auto overflow-x-hidden space-y-6 pb-8">
        {/* En-tête Mon compte */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-sora font-bold text-2xl sm:text-3xl text-primary">Mon compte</h1>
            <p className="text-sm text-on-surface-variant mt-0.5">
              Gérez votre profil, vos documents et vos droits RGPD.
            </p>
          </div>
          {/* Onglets Profil / Mes documents / Données & RGPD */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'profil', label: 'Profil', icon: 'person' },
              { id: 'documents', label: 'Mes documents', icon: 'folder_open' },
              { id: 'rgpd', label: 'Données & RGPD', icon: 'shield' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                style={activeTab === t.id ? { backgroundColor: '#f95d00', color: '#ffffff' } : undefined}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  activeTab === t.id
                    ? 'shadow-xs'
                    : 'bg-white dark:bg-[#1a1917] border border-outline-variant/20 text-on-surface-variant hover:border-[#f95d00]/40'
                }`}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Alertes */}
        {success && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>check_circle</span>
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>error</span>
            <span>{error}</span>
          </div>
        )}

        {/* ══ ONGLET 1 : PROFIL (RM-33) ══ */}
        {activeTab === 'profil' && (
          <div className="space-y-5">
            {/* Jauge de complétude du profil */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 20 }}>verified_user</span>
                  <h2 className="font-sora font-bold text-sm sm:text-base text-primary">
                    Complétude de votre profil
                  </h2>
                </div>
                <span className={`text-sm font-sora font-bold ${completeness.percent === 100 ? 'text-emerald-600' : 'text-[#f95d00]'}`}>
                  {completeness.percent}% ({completeness.filled}/{completeness.total})
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${completeness.percent}%`,
                    backgroundColor: completeness.percent === 100 ? '#10b981' : '#f95d00',
                  }}
                />
              </div>
              {completeness.missing.length > 0 ? (
                <p className="text-xs text-on-surface-variant mt-2.5">
                  Champs à compléter :{' '}
                  <strong className="text-primary">{completeness.missing.map((m) => m.label).join(', ')}</strong>
                </p>
              ) : (
                <p className="text-xs text-emerald-700 font-semibold mt-2.5">
                  Votre profil est complet à 100 %.
                </p>
              )}
            </div>

            {/* Formulaire Profil éditable RM-33 */}
            <form onSubmit={handleSaveProfile} className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 sm:p-6 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
                {/* Avatar & Upload photo unique RG-73 */}
                <div className="flex flex-col items-center gap-3 shrink-0">
                  <div className="w-24 h-24 rounded-3xl overflow-hidden border-2 border-[#f95d00]/25 flex items-center justify-center bg-[#f95d00]/10">
                    {photoPreview ? (
                      <img src={photoPreview} alt="Photo de profil" className="w-full h-full object-cover" />
                    ) : (
                      <span className="font-sora font-bold text-2xl text-[#f95d00]">{initials}</span>
                    )}
                  </div>
                  <FileUploadField
                    compact
                    accept="image/jpeg,image/png,image/webp"
                    maxSizeMb={5}
                    folder="avatars"
                    label="Changer la photo"
                    onUploaded={handlePhotoUploaded}
                    onError={(m) => m && showError(m)}
                  />
                </div>

                {/* Champs éditables RM-33 */}
                <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Prénom *</label>
                    <input
                      required
                      value={form.prenom}
                      onChange={(e) => setForm((f) => ({ ...f, prenom: e.target.value }))}
                      className="w-full rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-sm text-primary outline-none focus:border-[#f95d00]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Nom *</label>
                    <input
                      required
                      value={form.nom}
                      onChange={(e) => setForm((f) => ({ ...f, nom: e.target.value }))}
                      className="w-full rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-sm text-primary outline-none focus:border-[#f95d00]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Adresse e-mail *</label>
                    <input
                      required
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      className="w-full rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-sm text-primary outline-none focus:border-[#f95d00]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Téléphone (+216)</label>
                    <TunisianPhoneInput
                      value={form.telephone}
                      onChange={(val) => setForm((f) => ({ ...f, telephone: val }))}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">CIN</label>
                    <input
                      value={form.cin}
                      onChange={(e) => setForm((f) => ({ ...f, cin: e.target.value }))}
                      placeholder="Ex : 09876543"
                      className="w-full rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-sm text-primary outline-none focus:border-[#f95d00]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Entreprise / Organisation</label>
                    <input
                      value={form.entreprise}
                      onChange={(e) => setForm((f) => ({ ...f, entreprise: e.target.value }))}
                      placeholder="Nom de votre société ou école"
                      className="w-full rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-sm text-primary outline-none focus:border-[#f95d00]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-outline-variant/15">
                <button
                  type="submit"
                  disabled={saving}
                  style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold shadow-xs hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>save</span>
                  {saving ? 'Enregistrement…' : 'Enregistrer les modifications'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ══ ONGLET 2 : MES DOCUMENTS (RM-34 & RG-73) ══ */}
        {activeTab === 'documents' && (
          <div className="space-y-5">
            {/* Contrats & Attestations de domiciliation */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 space-y-3">
                <h2 className="font-sora font-bold text-primary text-base flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>description</span>
                  Contrats ({docsHub.contracts.length})
                </h2>
                {docsHub.contracts.length === 0 ? (
                  <p className="text-xs text-on-surface-variant py-3">Aucun contrat actif ou archivé.</p>
                ) : (
                  <div className="space-y-2">
                    {docsHub.contracts.map((c) => (
                      <div key={c.id} className="p-3 rounded-xl border border-outline-variant/15 bg-surface-container-low/30 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-primary truncate">{c.nom}</p>
                          <p className="text-xs text-on-surface-variant">
                            {c.date_debut ? `Du ${formatDateDMY(c.date_debut)} au ${formatDateDMY(c.date_fin)}` : 'Document contractuel'}
                          </p>
                        </div>
                        {c.url ? (
                          <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-[#f95d00] hover:underline shrink-0">
                            Ouvrir
                          </a>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 capitalize shrink-0">
                            {c.statut || 'Actif'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 space-y-3">
                <h2 className="font-sora font-bold text-primary text-base flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>corporate_fare</span>
                  Attestations de domiciliation ({docsHub.domiciliation.length})
                </h2>
                {docsHub.domiciliation.length === 0 ? (
                  <p className="text-xs text-on-surface-variant py-3">
                    Aucune attestation de domiciliation disponible. Contactez l&apos;établissement si vous avez souscrit à la domiciliation commerciale.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {docsHub.domiciliation.map((d) => (
                      <div key={d.id} className="p-3 rounded-xl border border-outline-variant/15 bg-surface-container-low/30 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-primary truncate">{d.nom}</p>
                          <p className="text-xs text-on-surface-variant">{formatDateDMY(d.created_at)}</p>
                        </div>
                        {d.url && (
                          <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-[#f95d00] hover:underline shrink-0">
                            Télécharger
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Factures comptables avec en-tête de tableau charte orange */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 space-y-3">
              <h2 className="font-sora font-bold text-primary text-base flex items-center gap-2">
                <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>receipt_long</span>
                Factures &amp; Avoirs ({docsHub.invoices.length})
              </h2>
              {docsHub.invoices.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-2">Aucune facture comptable émise pour le moment.</p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-outline-variant/15">
                  <table className="w-full min-w-[540px] text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-[#fff3eb] dark:bg-[#f95d00]/15 text-[#9a3412] dark:text-[#ffb07c] border-b border-[#f95d00]/25 text-xs uppercase tracking-wider">
                        <th className="px-4 py-3 font-bold">Numéro</th>
                        <th className="px-4 py-3 font-bold">Date</th>
                        <th className="px-4 py-3 font-bold">Montant TTC</th>
                        <th className="px-4 py-3 font-bold text-right">PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/10">
                      {docsHub.invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-4 py-3 font-sora font-bold text-[#f95d00]">{inv.numero}</td>
                          <td className="px-4 py-3">{formatDateDMY(inv.date_emission || inv.created_at)}</td>
                          <td className="px-4 py-3 font-bold"><Money amount={inv.montant_ttc} showTaxType="TTC" /></td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={downloadingInvId === inv.id}
                              onClick={() => handleDownloadInvoice(inv)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant/25 text-xs font-bold hover:border-[#f95d00] hover:text-[#f95d00] cursor-pointer"
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>download</span>
                              {downloadingInvId === inv.id ? 'PDF…' : 'Télécharger'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Documents légaux */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 space-y-3">
              <h2 className="font-sora font-bold text-primary text-base flex items-center gap-2">
                <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>gavel</span>
                Documents obligatoires
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { key: 'reglement_interieur', label: 'Règlement intérieur' },
                  { key: 'politique_confidentialite', label: 'Politique de confidentialité' },
                ].map((doc) => {
                  const accepted = Boolean(docsHub.legal?.[doc.key]);
                  return (
                    <div key={doc.key} className="p-3.5 rounded-2xl border border-outline-variant/15 bg-surface-container-low/30 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-primary">{doc.label}</p>
                        <p className={`text-xs font-semibold ${accepted ? 'text-emerald-600' : 'text-amber-700'}`}>
                          {accepted ? 'Accepté' : 'Acceptation requise'}
                        </p>
                      </div>
                      {!accepted && (
                        <button
                          type="button"
                          disabled={acceptingLegal === doc.key}
                          onClick={() => handleAcceptLegal(doc.key)}
                          style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {acceptingLegal === doc.key ? '…' : 'Accepter'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Dépôt de pièces via composant d'upload unique RG-73 */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 space-y-4">
              <h2 className="font-sora font-bold text-primary text-base flex items-center gap-2">
                <span className="material-symbols-outlined text-[#f95d00]" style={{ fontSize: 19 }}>upload_file</span>
                Mes pièces justificatives ({docsHub.pieces.length})
              </h2>

              {docsHub.pieces.length > 0 && (
                <div className="space-y-2">
                  {docsHub.pieces.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-outline-variant/15">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-primary truncate">{doc.nom}</p>
                        <p className="text-xs text-on-surface-variant">
                          {(DOC_TYPE_OPTIONS.find((o) => o.value === doc.type_doc)?.label) || doc.type_doc}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {doc.url && (
                          <a href={doc.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-[#f95d00] hover:underline">
                            Voir
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteUploadedDoc(doc)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-red-500 hover:bg-red-50 cursor-pointer"
                          title="Supprimer"
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 17 }}>delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleSaveDocument} className="pt-3 border-t border-outline-variant/15 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Type de pièce</label>
                    <select
                      value={uploadForm.type_doc}
                      onChange={(e) => setUploadForm((f) => ({ ...f, type_doc: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] text-sm"
                    >
                      {DOC_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Intitulé du document *</label>
                    <input
                      required
                      value={uploadForm.nom}
                      onChange={(e) => setUploadForm((f) => ({ ...f, nom: e.target.value }))}
                      placeholder="Ex : Copie CIN, Attestation étudiant…"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 bg-white dark:bg-[#141311] text-sm"
                    />
                  </div>
                </div>

                <FileUploadField
                  folder="documents"
                  label="Déposer ou sélectionner un fichier"
                  hint="PDF, JPG, PNG, WebP ou Word — 5 Mo maximum"
                  uploadedFileName={uploadForm.fileName}
                  onUploaded={({ publicUrl, fileName }) => {
                    setUploadForm((f) => ({
                      ...f,
                      url: publicUrl,
                      fileName,
                      nom: f.nom || fileName.replace(/\.[^/.]+$/, ''),
                    }));
                  }}
                  onError={(m) => m && showError(m)}
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDoc || !uploadForm.url || !uploadForm.nom.trim()}
                    style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold disabled:opacity-45 cursor-pointer"
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 17 }}>add_circle</span>
                    {savingDoc ? 'Enregistrement…' : 'Ajouter à mes documents'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ══ ONGLET 3 : DONNÉES & RGPD (RM-35 & RT-04) ══ */}
        {activeTab === 'rgpd' && (
          <div className="space-y-5">
            {/* Export données personnelles JSON / ZIP */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#f95d00]/10 text-[#f95d00] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>download</span>
                </span>
                <div>
                  <h2 className="font-sora font-bold text-primary text-base">Exporter mes données personnelles</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Téléchargez l&apos;intégralité de vos données (profil, réservations, abonnements, paiements, formations et demandes) au format JSON ou archive ZIP.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={Boolean(exportingFormat)}
                  onClick={() => handleExportRgpd('json')}
                  style={{ backgroundColor: '#f95d00', color: '#ffffff' }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>data_object</span>
                  {exportingFormat === 'json' ? 'Export JSON…' : 'Exporter en JSON'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportingFormat)}
                  onClick={() => handleExportRgpd('zip')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#f95d00]/40 bg-[#f95d00]/8 text-[#c2410c] dark:text-[#ffb07c] text-xs sm:text-sm font-bold hover:bg-[#f95d00]/15 disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>folder_zip</span>
                  {exportingFormat === 'zip' ? 'Création du ZIP…' : 'Exporter en ZIP'}
                </button>
              </div>
            </div>

            {/* Préférences de notifications */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 sm:p-6 space-y-3">
              <h2 className="font-sora font-bold text-primary text-base">Préférences de notifications (In-App &amp; E-mail)</h2>
              <div className="space-y-2">
                {[
                  { key: 'email_reservations', label: 'Réservations & rappels de créneau' },
                  { key: 'email_abonnements', label: 'Abonnements & échéances de renouvellement' },
                  { key: 'email_formations', label: 'Formations & ateliers' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-outline-variant/15 cursor-pointer">
                    <span className="text-sm font-medium text-primary">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(notifications[item.key])}
                      disabled={notifSaving}
                      onChange={() => handleNotificationToggle(item.key)}
                      className="w-4 h-4 accent-[#f95d00]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Demande de suppression de compte (RT-04) */}
            <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-red-200 p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>delete_forever</span>
                </span>
                <div>
                  <h2 className="font-sora font-bold text-red-700 text-base">Demander la suppression de mon compte</h2>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    Votre demande est transmise à l&apos;administrateur de l&apos;établissement qui procédera à l&apos;anonymisation de vos données personnelles. Conformément aux obligations légales (RT-04), les pièces comptables (reçus et factures) sont conservées de manière anonymisée.
                  </p>
                </div>
              </div>
              {pendingDeletion ? (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
                  Une demande de suppression est déjà enregistrée ({formatDateDMY(pendingDeletion.created_at)}) — statut : En attente de traitement par l&apos;administrateur.
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs sm:text-sm font-bold hover:bg-red-700 transition cursor-pointer"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>person_remove</span>
                  Demander la suppression de mon compte
                </button>
              )}
            </div>

            {/* Historique des demandes RGPD */}
            {rgpdDemandes.length > 0 && (
              <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/15 p-5 space-y-3">
                <h2 className="font-sora font-bold text-primary text-base">Suivi de mes demandes RGPD</h2>
                <div className="space-y-2">
                  {rgpdDemandes.map((d) => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-outline-variant/15">
                      <div>
                        <p className="text-sm font-bold text-primary capitalize">{String(d.type_demande || '').replace(/_/g, ' ')}</p>
                        <p className="text-xs text-on-surface-variant">{formatDateDMY(d.created_at)}</p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${RGPD_STATUT_STYLES[d.statut] || RGPD_STATUT_STYLES.en_attente}`}>
                        {RGPD_STATUT_LABELS[d.statut] || d.statut}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-on-surface-variant text-center">
              Pour toute question relative à la protection de vos données : <strong className="text-primary">privacy@deskywork.tn</strong>
            </p>
          </div>
        )}
      </div>

      {/* Modale confirmation demande suppression RGPD */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-[#1a1917] rounded-3xl border border-outline-variant/20 w-full max-w-md p-6 space-y-4 shadow-2xl">
            <h3 className="font-sora font-bold text-lg text-red-700">Confirmer la demande de suppression</h3>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Une fois traitée par l&apos;administrateur, votre compte sera désactivé et vos données personnelles seront définitivement anonymisées. Les reçus et factures légaux restent archivés conformément à la règle RT-04.
            </p>
            <div>
              <label className="block text-xs font-bold uppercase text-on-surface-variant mb-1">Motif (facultatif)</label>
              <textarea
                rows={3}
                value={deleteMotif}
                onChange={(e) => setDeleteMotif(e.target.value)}
                placeholder="Précisez si besoin le motif de votre demande…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/30 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowDeleteModal(false)} className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-bold cursor-pointer">
                Annuler
              </button>
              <button
                type="button"
                disabled={submittingDelete}
                onClick={handleSubmitDeleteRequest}
                className="px-5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {submittingDelete ? 'Envoi…' : 'Confirmer la demande'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
