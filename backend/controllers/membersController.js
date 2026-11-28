// controllers/membersController.js — MODULE A : Profils membres
const { supabaseAdmin } = require('../config/supabase');
const { ensureQrToken, sanitizeProfileForClient } = require('../models/helpers');
const { applyTenantFilter } = require('../middleware/guards');
const { notifyNouveauMembre, sendNotification } = require('../services/notificationService');
const { issueDynamicMemberQr } = require('../models/dynamicQr');

function computeProfileCompleteness(profile = {}) {
  const entreprise = profile.entreprise || profile.notifications?.entreprise || '';
  const checks = [
    { key: 'prenom', label: 'Prénom', ok: Boolean(String(profile.prenom || '').trim()) },
    { key: 'nom', label: 'Nom', ok: Boolean(String(profile.nom || '').trim()) },
    { key: 'email', label: 'Adresse e-mail', ok: Boolean(String(profile.email || '').trim()) },
    { key: 'telephone', label: 'Téléphone (+216)', ok: Boolean(String(profile.telephone || '').trim()) },
    { key: 'cin', label: 'Numéro CIN', ok: Boolean(String(profile.cin || '').trim()) },
    { key: 'entreprise', label: 'Entreprise / Organisation', ok: Boolean(String(entreprise).trim()) },
    { key: 'photo_url', label: 'Photo de profil', ok: Boolean(String(profile.photo_url || '').trim()) },
  ];
  const filled = checks.filter((c) => c.ok).length;
  const percent = Math.round((filled / checks.length) * 100);
  return {
    percent,
    filled,
    total: checks.length,
    missing: checks.filter((c) => !c.ok).map(({ key, label }) => ({ key, label })),
  };
}

async function getMe(req, res) {
  try {
    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
    await ensureQrToken(req.user.id);
    const { data: profile, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', req.user.id)
      .single();

    if (error || !profile) {
      return res.status(404).json({ error: 'Profil introuvable.' });
    }

    const enriched = {
      ...sanitizeProfileForClient(profile, isStaff),
      entreprise: profile.entreprise || profile.notifications?.entreprise || '',
    };
    const completeness = computeProfileCompleteness(enriched);

    res.json({ profile: enriched, completeness });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateMe(req, res) {
  try {
    const allowed = ['nom', 'prenom', 'email', 'telephone', 'cin', 'entreprise', 'type_membre', 'photo_url', 'canal_notification', 'notifications'];
    const updates = {};

    for (const field of allowed) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Aucun champ modifiable fourni.' });
    }

    const validTypes = ['individuel', 'entreprise', 'etudiant'];
    if (updates.type_membre && !validTypes.includes(updates.type_membre)) {
      return res.status(400).json({ error: 'type_membre invalide.' });
    }

    if (updates.email !== undefined) {
      const cleanEmail = String(updates.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: 'Adresse e-mail invalide.' });
      }
      updates.email = cleanEmail;
    }

    // CDC v3.0 — D2 : seul le canal « email » (+ in-app) est supporté en v1.
    if (updates.canal_notification !== undefined) updates.canal_notification = 'email';
    const existingNotifObj = (req.profile?.notifications && typeof req.profile.notifications === 'object')
      ? { ...req.profile.notifications }
      : {};
    if (updates.notifications && typeof updates.notifications === 'object') {
      updates.notifications = { ...existingNotifObj, ...updates.notifications, canal: 'email' };
    }
    if (updates.entreprise !== undefined) {
      const cleanEnt = String(updates.entreprise || '').trim();
      updates.entreprise = cleanEnt || null;
      updates.notifications = {
        ...(updates.notifications || existingNotifObj),
        entreprise: cleanEnt || '',
      };
    }

    updates.updated_at = new Date().toISOString();

    let { data, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', req.user.id)
      .select()
      .single();

    // Résilience pré-migration si la colonne `entreprise` n'est pas encore ajoutée en base
    if (error && /entreprise/i.test(error.message || '')) {
      const retryUpdates = { ...updates };
      delete retryUpdates.entreprise;
      const retry = await supabaseAdmin
        .from('profiles')
        .update(retryUpdates)
        .eq('id', req.user.id)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    // Synchroniser l'adresse e-mail dans Supabase Auth si modifiée
    if (updates.email && updates.email !== req.user.email) {
      try {
        await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
          email: updates.email,
          email_confirm: true,
        });
      } catch (authErr) {
        console.warn('⚠️ Sync email Supabase Auth:', authErr.message);
      }
    }

    const enriched = {
      ...sanitizeProfileForClient(data, false),
      entreprise: data.entreprise || data.notifications?.entreprise || '',
    };
    const completeness = computeProfileCompleteness(enriched);

    res.json({ profile: enriched, completeness });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateMyCompany(req, res) {
  try {
    const {
      raison_sociale,
      secteur_activite,
      matricule_fiscal,
      adresse,
      ville,
      pays,
      contact_nom,
      contact_prenom,
      telephone_pro,
    } = req.body || {};

    if (
      !String(raison_sociale || '').trim() ||
      !String(matricule_fiscal || '').trim() ||
      !String(adresse || '').trim() ||
      !String(contact_nom || '').trim() ||
      !String(contact_prenom || '').trim() ||
      !String(telephone_pro || '').trim()
    ) {
      return res.status(400).json({
        error: 'Raison sociale, matricule fiscal, adresse, interlocuteur et téléphone professionnel sont obligatoires.',
      });
    }

    const now = new Date().toISOString();
    const cleanRaison = String(raison_sociale).trim();
    const cleanMF = String(matricule_fiscal).trim();
    const cleanAdresse = String(adresse).trim();
    const cleanVille = String(ville || 'Tunis').trim();
    const cleanPays = String(pays || 'Tunisie').trim();
    const cleanNom = String(contact_nom).trim();
    const cleanPrenom = String(contact_prenom).trim();
    const cleanTel = String(telephone_pro).trim();
    const cleanSecteur = String(secteur_activite || '').trim();

    const { data: updatedProfile, error: profErr } = await supabaseAdmin
      .from('profiles')
      .update({
        nom: cleanNom,
        prenom: cleanPrenom,
        telephone: cleanTel,
        updated_at: now,
      })
      .eq('id', req.user.id)
      .select()
      .single();

    if (profErr) return res.status(400).json({ error: profErr.message });

    // Rechercher l'organisation entreprise existante
    const { data: mems } = await supabaseAdmin
      .from('memberships')
      .select('id, organization_id, organizations(*)')
      .eq('user_id', req.user.id);

    let existingOrg = mems?.[0]?.organizations || null;
    if (!existingOrg && updatedProfile?.tenant_id) {
      const { data: byTenant } = await supabaseAdmin
        .from('organizations')
        .select('*')
        .eq('id', updatedProfile.tenant_id)
        .maybeSingle();
      existingOrg = byTenant || null;
    }

    let organization = null;
    if (existingOrg) {
      const mergedSettings = {
        ...(existingOrg.settings || {}),
        secteur_activite: cleanSecteur,
      };
      const { data: upOrg, error: orgErr } = await supabaseAdmin
        .from('organizations')
        .update({
          nom: cleanRaison,
          matricule_fiscal: cleanMF,
          adresse: cleanAdresse,
          ville: cleanVille,
          pays: cleanPays,
          telephone: cleanTel,
          settings: mergedSettings,
          updated_at: now,
        })
        .eq('id', existingOrg.id)
        .select()
        .single();
      if (orgErr) return res.status(400).json({ error: orgErr.message });
      organization = upOrg;

      // Synchroniser l'entrée miroir dans tenants si elle existe
      await supabaseAdmin
        .from('tenants')
        .update({
          nom: cleanRaison,
          adresse: cleanAdresse,
          ville: cleanVille,
          pays: cleanPays,
          telephone: cleanTel,
          updated_at: now,
        })
        .eq('id', existingOrg.id);
    } else {
      const slugBase = cleanRaison
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 42) || 'entreprise';
      const slug = `${slugBase}-${String(req.user.id).replace(/-/g, '').slice(0, 6)}`;

      const { data: newOrg, error: newOrgErr } = await supabaseAdmin
        .from('organizations')
        .insert({
          type: 'entreprise',
          nom: cleanRaison,
          slug,
          matricule_fiscal: cleanMF,
          adresse: cleanAdresse,
          ville: cleanVille,
          pays: cleanPays,
          telephone: cleanTel,
          email: updatedProfile.email,
          statut: 'valide',
          owner_id: req.user.id,
          settings: { secteur_activite: cleanSecteur },
        })
        .select()
        .single();
      if (newOrgErr) return res.status(400).json({ error: newOrgErr.message });
      organization = newOrg;

      await supabaseAdmin
        .from('memberships')
        .insert({
          user_id: req.user.id,
          organization_id: newOrg.id,
          role: 'proprietaire',
          statut: 'actif',
        });

      await supabaseAdmin
        .from('profiles')
        .update({ tenant_id: newOrg.id, updated_at: now })
        .eq('id', req.user.id);
    }

    // Mettre à jour user_metadata Auth pour cohérence session
    try {
      const existingMeta = req.user?.user_metadata || {};
      await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
        user_metadata: {
          ...existingMeta,
          nom: cleanNom,
          prenom: cleanPrenom,
          raison_sociale: cleanRaison,
          matricule_fiscal: cleanMF,
        },
      });
    } catch (_) {}

    res.json({
      success: true,
      organization,
      profile: sanitizeProfileForClient(updatedProfile, false),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function addDocument(req, res) {
  try {
    const { name, url, type } = req.body;
    if (!name || !url) {
      return res.status(400).json({ error: 'name et url sont requis.' });
    }

    const doc = {
      name,
      url,
      type: type || 'justificatif',
      uploaded_at: new Date().toISOString(),
    };

    const currentDocs = Array.isArray(req.profile.documents) ? req.profile.documents : [];
    const documents = [...currentDocs, doc];

    const { data, error } = await req.db
      .from('profiles')
      .update({ documents, updated_at: new Date().toISOString() })
      .eq('id', req.user.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    res.status(201).json({ profile: sanitizeProfileForClient(data, false), document: doc });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function deleteDocument(req, res) {
  try {
    const index = Number(req.params.index);
    const currentDocs = Array.isArray(req.profile.documents) ? [...req.profile.documents] : [];

    if (Number.isNaN(index) || index < 0 || index >= currentDocs.length) {
      return res.status(404).json({ error: 'Document introuvable.' });
    }

    currentDocs.splice(index, 1);

    const { data, error } = await req.db
      .from('profiles')
      .update({ documents: currentDocs, updated_at: new Date().toISOString() })
      .eq('id', req.user.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    res.json({ profile: sanitizeProfileForClient(data, false) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateMyCompany(req, res) {
  try {
    const {
      raison_sociale,
      secteur_activite,
      matricule_fiscal,
      adresse,
      ville,
      pays,
      contact_nom,
      contact_prenom,
      telephone_pro,
    } = req.body || {};

    if (
      !String(raison_sociale || '').trim() ||
      !String(matricule_fiscal || '').trim() ||
      !String(adresse || '').trim() ||
      !String(contact_nom || '').trim() ||
      !String(contact_prenom || '').trim() ||
      !String(telephone_pro || '').trim()
    ) {
      return res.status(400).json({
        error: 'Raison sociale, matricule fiscal, adresse, interlocuteur et téléphone professionnel sont obligatoires.',
      });
    }

    const now = new Date().toISOString();
    const cleanRaison = String(raison_sociale).trim();
    const cleanMF = String(matricule_fiscal).trim();
    const cleanAdresse = String(adresse).trim();
    const cleanVille = String(ville || 'Tunis').trim();
    const cleanPays = String(pays || 'Tunisie').trim();
    const cleanNom = String(contact_nom).trim();
    const cleanPrenom = String(contact_prenom).trim();
    const cleanTel = String(telephone_pro).trim();
    const cleanSecteur = String(secteur_activite || '').trim();

    const { data: updatedProfile, error: profErr } = await supabaseAdmin
      .from('profiles')
      .update({
        nom: cleanNom,
        prenom: cleanPrenom,
        telephone: cleanTel,
        updated_at: now,
      })
      .eq('id', req.user.id)
      .select()
      .single();

    if (profErr) return res.status(400).json({ error: profErr.message });

    // Rechercher l'organisation entreprise existante
    const { data: mems } = await supabaseAdmin
      .from('memberships')
      .select('id, organization_id, organizations(*)')
      .eq('user_id', req.user.id);

    let existingOrg = mems?.[0]?.organizations || null;
    if (!existingOrg && updatedProfile?.tenant_id) {
      const { data: byTenant } = await supabaseAdmin
        .from('organizations')
        .select('*')
        .eq('id', updatedProfile.tenant_id)
        .maybeSingle();
      existingOrg = byTenant || null;
    }

    let organization = null;
    if (existingOrg) {
      const mergedSettings = {
        ...(existingOrg.settings || {}),
        secteur_activite: cleanSecteur,
      };
      const { data: upOrg, error: orgErr } = await supabaseAdmin
        .from('organizations')
        .update({
          nom: cleanRaison,
          matricule_fiscal: cleanMF,
          adresse: cleanAdresse,
          ville: cleanVille,
          pays: cleanPays,
          telephone: cleanTel,
          settings: mergedSettings,
          updated_at: now,
        })
        .eq('id', existingOrg.id)
        .select()
        .single();
      if (orgErr) return res.status(400).json({ error: orgErr.message });
      organization = upOrg;

      // Synchroniser l'entrée miroir dans tenants si elle existe
      await supabaseAdmin
        .from('tenants')
        .update({
          nom: cleanRaison,
          adresse: cleanAdresse,
          ville: cleanVille,
          pays: cleanPays,
          telephone: cleanTel,
          updated_at: now,
        })
        .eq('id', existingOrg.id);
    } else {
      const slugBase = cleanRaison
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 42) || 'entreprise';
      const slug = `${slugBase}-${String(req.user.id).replace(/-/g, '').slice(0, 6)}`;

      const { data: newOrg, error: newOrgErr } = await supabaseAdmin
        .from('organizations')
        .insert({
          type: 'entreprise',
          nom: cleanRaison,
          slug,
          matricule_fiscal: cleanMF,
          adresse: cleanAdresse,
          ville: cleanVille,
          pays: cleanPays,
          telephone: cleanTel,
          email: updatedProfile.email,
          statut: 'valide',
          owner_id: req.user.id,
          settings: { secteur_activite: cleanSecteur },
        })
        .select()
        .single();
      if (newOrgErr) return res.status(400).json({ error: newOrgErr.message });
      organization = newOrg;

      await supabaseAdmin
        .from('memberships')
        .insert({
          user_id: req.user.id,
          organization_id: newOrg.id,
          role: 'proprietaire',
          statut: 'actif',
        });

      await supabaseAdmin
        .from('profiles')
        .update({ tenant_id: newOrg.id, updated_at: now })
        .eq('id', req.user.id);
    }

    // Mettre à jour user_metadata Auth pour cohérence session
    try {
      const existingMeta = req.user?.user_metadata || {};
      await supabaseAdmin.auth.admin.updateUserById(req.user.id, {
        user_metadata: {
          ...existingMeta,
          nom: cleanNom,
          prenom: cleanPrenom,
          raison_sociale: cleanRaison,
          matricule_fiscal: cleanMF,
        },
      });
    } catch (_) {}

    res.json({
      success: true,
      organization,
      profile: sanitizeProfileForClient(updatedProfile, false),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getMyQr(req, res) {
  try {
    const result = await issueDynamicMemberQr(supabaseAdmin, {
      userId: req.user.id,
      profile: req.profile,
      tenantId: req.profile?.tenant_id || req.tenantId || null,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateMember(req, res) {
  try {
    const { notes_admin, statut_compte } = req.body;
    const updates = { updated_at: new Date().toISOString() };

    if (notes_admin !== undefined) updates.notes_admin = notes_admin;
    if (statut_compte !== undefined) {
      if (!['actif', 'suspendu', 'expire', 'en_attente'].includes(statut_compte)) {
        return res.status(400).json({ error: 'statut_compte invalide.' });
      }
      updates.statut_compte = statut_compte;
    }

    if (Object.keys(updates).length === 1) {
      return res.status(400).json({ error: 'Aucune mise à jour fournie.' });
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', req.params.id)
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });

    if (updates.statut_compte === 'actif') {
      try {
        await supabaseAdmin.auth.admin.updateUserById(req.params.id, { email_confirm: true });
      } catch (e) {
        console.warn('⚠️ Erreur confirmation email Supabase Auth:', e.message);
      }
    }

    res.json({ profile: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getPendingAccounts(req, res) {
  try {
    let query = supabaseAdmin
      .from('profiles')
      .select('id, nom, prenom, email, role, telephone, specialite, biographie, type_membre, statut_compte, created_at')
      .eq('statut_compte', 'en_attente')
      .order('created_at', { ascending: true });

    query = applyTenantFilter(query, req);

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });
    res.json({ pending: data || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function approveAccount(req, res) {
  try {
    const { action } = req.body;
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action doit être "approve" ou "reject".' });
    }

    const newStatut = action === 'approve' ? 'actif' : 'suspendu';

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update({ statut_compte: newStatut, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select('id, nom, prenom, email, role, statut_compte')
      .single();

    if (error) return res.status(400).json({ error: error.message });

    // Si le statut passe à actif, auto-confirmer l'email dans Supabase Auth
    if (newStatut === 'actif') {
      try {
        await supabaseAdmin.auth.admin.updateUserById(req.params.id, { email_confirm: true });
      } catch (e) {
        console.warn('⚠️ Erreur confirmation email Supabase Auth:', e.message);
      }
    }
    res.json({
      profile: data,
      message: action === 'approve'
        ? `Compte de ${data.prenom} ${data.nom} approuvé avec succès.`
        : `Compte de ${data.prenom} ${data.nom} rejeté.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listMembers(req, res) {
  try {
    let query = supabaseAdmin
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    query = applyTenantFilter(query, req);

    const { data, error } = await query;
    if (error) {
      return res.status(500).json({ error: error.message });
    }
    res.json({ members: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getMember(req, res) {
  try {
    const isSelf = req.params.id === req.user.id;
    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);

    if (!isSelf && !isStaff) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error) {
      return res.status(404).json({ error: 'Membre introuvable.' });
    }

    res.json({ profile: sanitizeProfileForClient(data, isStaff) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function sendWelcomeEmail(req, res) {
  const { userId } = req.body;
  const targetUserId = userId || req.user.id;

  try {
    const { data: membre, error } = await supabaseAdmin
      .from('profiles')
      .select('id, nom, prenom, email')
      .eq('id', targetUserId)
      .single();

    if (error || !membre) {
      return res.status(404).json({ error: 'Membre introuvable.' });
    }

    await notifyNouveauMembre(supabaseAdmin, {
      id: membre.id,
      nom: membre.nom,
      prenom: membre.prenom,
      email: membre.email
    });

    res.json({ message: 'Email de bienvenue envoyé avec succès.', membre });
  } catch (err) {
    console.error('Erreur envoi email bienvenue:', err);
    res.status(500).json({ error: err.message });
  }
}

async function testNotification(req, res) {
  try {
    const { canal, telephone } = req.body;
    const { data: prof, error } = await supabaseAdmin
      .from('profiles')
      .select('id, nom, prenom, email, telephone, canal_notification, notifications')
      .eq('id', req.user.id)
      .single();

    if (error || !prof) return res.status(404).json({ error: 'Profil introuvable.' });

    const chosenChannel = 'email'; // D2 : e-mail uniquement (WhatsApp/SMS en phase 2)
    const chosenPhone = telephone || prof.telephone;

    const sendRes = await sendNotification(supabaseAdmin, {
      type: 'test_notification',
      email: prof.email,
      userId: prof.id,
      phone: chosenPhone,
      channel: chosenChannel,
      data: { nom: `${prof.prenom || ''} ${prof.nom || ''}`.trim() || 'Membre' },
      subject: '✨ Test de notification DeskyWork',
    });

    res.json({
      message: `Notification de test envoyée avec succès sur le canal ${sendRes.canal}.`,
      details: sendRes,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getMe,
  updateMe,
  updateMyCompany,
  addDocument,
  deleteDocument,
  getMyQr,
  updateMember,
  getPendingAccounts,
  approveAccount,
  listMembers,
  getMember,
  sendWelcomeEmail,
  testNotification,
  computeProfileCompleteness,
};
