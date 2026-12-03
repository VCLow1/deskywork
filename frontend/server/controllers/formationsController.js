// controllers/formationsController.js — MODULE G : Formations catalogue & creation (RM-28 à RM-30, RG-49)
const { supabaseAdmin } = require('../config/supabase');
const {
  getBookingAvailability,
  createReservationWithPayment,
  insertWithColumnFallback,
  FORMATION_ROOM_UNAVAILABLE,
} = require('../models/helpers');
const { applyTenantFilter } = require('../middleware/guards');
const { broadcastNouvelleFormation } = require('../services/notificationService');
const { roundMillime, computeTTC, computeHTFromTTC } = require('../models/pricingMath');
const { assertNotInPast } = require('../models/bookingAvailability');

function computeFormationPricing(f, defaultTva = 19) {
  const tvaPct = Number.isFinite(Number(f?.tva_pct)) && Number(f.tva_pct) >= 0
    ? Number(f.tva_pct)
    : Number(defaultTva ?? 19);
  const rawPrix = Number(f?.prix_inscription ?? 0);
  const rawHt = Number(f?.prix_ht ?? 0);
  const rawTtc = Number(f?.prix_ttc ?? 0);
  const isMarkedFree = Boolean(f?.est_gratuit || f?.programme?.includes('[SESSION_GRATUITE]'));
  const isFree = isMarkedFree || (rawPrix <= 0 && rawHt <= 0 && rawTtc <= 0);

  if (isFree) {
    return { prix_ht: 0, tva_pct: tvaPct, prix_ttc: 0, prix_inscription: 0, est_gratuit: true };
  }
  if (rawHt > 0) {
    const ht = roundMillime(rawHt);
    const ttc = rawTtc > 0 ? roundMillime(rawTtc) : computeTTC(ht, tvaPct);
    return { prix_ht: ht, tva_pct: tvaPct, prix_ttc: ttc, prix_inscription: ttc, est_gratuit: false };
  }
  const ttc = roundMillime(rawTtc > 0 ? rawTtc : rawPrix);
  const ht = computeHTFromTTC(ttc, tvaPct);
  return { prix_ht: ht, tva_pct: tvaPct, prix_ttc: ttc, prix_inscription: ttc, est_gratuit: false };
}

async function loadTenantSettingsMap(tenantIds) {
  const unique = [...new Set((tenantIds || []).filter(Boolean))];
  if (unique.length === 0) return {};
  try {
    const { data } = await supabaseAdmin.from('tenants').select('id, nom, ville, settings').in('id', unique);
    const map = {};
    (data || []).forEach((t) => { map[t.id] = t; });
    return map;
  } catch (_) {
    return {};
  }
}

async function listFormations(req, res) {
  try {
    const { statut, formateur_id, from, to } = req.query;
    let query = supabaseAdmin
      .from('formations')
      .select(`
        *,
        profiles!fk_formations_formateur_profiles (id, nom, prenom, specialite),
        espaces (id, nom, type),
        inscriptions_formations (count)
      `)
      .order('date_debut', { ascending: true });

    if (statut) query = query.eq('statut', statut);
    if (formateur_id) query = query.eq('formateur_id', formateur_id);
    if (from) query = query.gte('date_debut', from);
    if (to) query = query.lte('date_debut', to);
    query = applyTenantFilter(query, req);

    let { data, error } = await query;
    if (error && (error.code === 'PGRST200' || /relationship/i.test(error.message))) {
      let fb = supabaseAdmin.from('formations').select('*').order('date_debut', { ascending: true });
      if (statut) fb = fb.eq('statut', statut);
      if (formateur_id) fb = fb.eq('formateur_id', formateur_id);
      if (from) fb = fb.gte('date_debut', from);
      if (to) fb = fb.lte('date_debut', to);
      fb = applyTenantFilter(fb, req);
      const fbRes = await fb;
      data = fbRes.data || [];
      error = fbRes.error;

      if (data && data.length > 0) {
        const formateurIds = [...new Set(data.map(f => f.formateur_id).filter(Boolean))];
        const espaceIds = [...new Set(data.map(f => f.espace_id).filter(Boolean))];
        let profMap = {};
        if (formateurIds.length > 0) {
          const { data: profs } = await supabaseAdmin.from('profiles').select('id, nom, prenom, specialite').in('id', formateurIds);
          (profs || []).forEach(p => { profMap[p.id] = p; });
        }
        let espMap = {};
        if (espaceIds.length > 0) {
          const { data: esps } = await supabaseAdmin.from('espaces').select('id, nom, type').in('id', espaceIds);
          (esps || []).forEach(e => { espMap[e.id] = e; });
        }
        data = data.map(f => ({
          ...f,
          profiles: profMap[f.formateur_id] || null,
          espaces: espMap[f.espace_id] || null,
        }));
      }
    }
    if (error) return res.status(500).json({ error: error.message });

    const tenantMap = await loadTenantSettingsMap((data || []).map((f) => f.tenant_id));

    const formatted = await Promise.all((data || []).map(async (f) => {
      const [{ count: confirmedCount }, { count: waitlistCount }] = await Promise.all([
        supabaseAdmin
          .from('inscriptions_formations')
          .select('*', { count: 'exact', head: true })
          .eq('formation_id', f.id)
          .eq('statut', 'confirmee'),
        supabaseAdmin
          .from('inscriptions_formations')
          .select('*', { count: 'exact', head: true })
          .eq('formation_id', f.id)
          .eq('statut', 'en_attente'),
      ]);
      const tInfo = tenantMap[f.tenant_id] || {};
      const tSettings = tInfo.settings || {};
      const pricing = computeFormationPricing(f, tSettings.tva_defaut_pct ?? 19);
      const delaiDesinscription = Number(
        f.delai_desinscription_heures ?? tSettings.delai_desinscription_formation_heures ?? 24
      );
      const confirmed = confirmedCount || 0;
      const cap = Math.max(0, Number(f.capacite_max || 0));
      return {
        ...f,
        ...pricing,
        categorie: f.categorie || f.thematique || f.profiles?.specialite || 'Atelier',
        salle_nom: f.espaces?.nom || null,
        etablissement: tInfo.nom || f.etablissement || null,
        ville: tInfo.ville || f.ville || null,
        delai_desinscription_heures: delaiDesinscription,
        nb_inscrits: confirmed,
        nb_liste_attente: waitlistCount || 0,
        places_restantes: Math.max(0, cap - confirmed),
      };
    }));

    res.json({ formations: formatted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getFormation(req, res) {
  try {
    const { data, error } = await supabaseAdmin
      .from('formations')
      .select(`*, profiles!fk_formations_formateur_profiles (id, nom, prenom, email, specialite, biographie), espaces (id, nom, type, capacite)`)
      .eq('id', req.params.id)
      .single();

    if (error || !data) return res.status(404).json({ error: 'Formation introuvable.' });

    const { data: inscrits } = await supabaseAdmin
      .from('inscriptions_formations')
      .select('*, profiles!user_id (id, nom, prenom, email, telephone)')
      .eq('formation_id', req.params.id)
      .neq('statut', 'annulee');

    const confirmedList = (inscrits || []).filter((i) => i.statut === 'confirmee');
    const waitlistList = (inscrits || []).filter((i) => i.statut === 'en_attente');
    const tenantMap = await loadTenantSettingsMap([data.tenant_id]);
    const tSettings = tenantMap[data.tenant_id]?.settings || {};
    const pricing = computeFormationPricing(data, tSettings.tva_defaut_pct ?? 19);
    const delaiDesinscription = Number(
      data.delai_desinscription_heures ?? tSettings.delai_desinscription_formation_heures ?? 24
    );

    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
    const isFormateur = req.profile.role === 'formateur' && data.formateur_id === req.user.id;

    res.json({
      formation: {
        ...data,
        ...pricing,
        categorie: data.categorie || data.thematique || data.profiles?.specialite || 'Atelier',
        salle_nom: data.espaces?.nom || null,
        delai_desinscription_heures: delaiDesinscription,
        nb_inscrits: confirmedList.length,
        nb_liste_attente: waitlistList.length,
        places_restantes: Math.max(0, (data.capacite_max || 0) - confirmedList.length),
      },
      participants: (isStaff || isFormateur) ? (inscrits || []) : [],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createFormation(req, res) {
  try {
    const { titre, description, formateur_id, espace_id, date_debut, date_fin, capacite_max, prix_inscription, programme, prerequis, materiel, mode, tenant_id, dates_fixes, total_heures } = req.body;

    if (!titre || !formateur_id || !date_debut || !date_fin || !capacite_max) {
      return res.status(400).json({ error: 'titre, formateur_id, date_debut, date_fin et capacite_max sont requis.' });
    }
    try {
      assertNotInPast(date_debut);
    } catch (pastErr) {
      return res.status(pastErr.statusCode || 400).json({
        error: pastErr.message,
        code: pastErr.code || 'PAST_DATE_NOT_ALLOWED',
      });
    }
    if (new Date(date_debut) >= new Date(date_fin)) {
      return res.status(400).json({ error: 'date_fin doit être postérieure à date_debut.' });
    }

    if (formateur_id !== req.user.id) {
      return res.status(403).json({ error: 'Vous ne pouvez créer des formations que pour votre propre compte.' });
    }

    const { data: formateur, error: fErr } = await supabaseAdmin
      .from('profiles').select('id').eq('id', formateur_id).eq('role', 'formateur').single();
    if (fErr || !formateur) return res.status(404).json({ error: 'Formateur introuvable.' });

    let reservationId = null;
    let targetTenantId = tenant_id || req.tenantId;

    if (espace_id) {
      const availability = await getBookingAvailability(espace_id, date_debut, date_fin, null, { exclusive: true });
      if (!availability.isAvailable) {
        return res.status(409).json({
          error: availability.conflictMessage || FORMATION_ROOM_UNAVAILABLE,
          code: 'SALLE_INDISPONIBLE',
        });
      }

      const { reservation, tenantId: bookingTenantId } = await createReservationWithPayment({
        userId: req.user.id,
        espaceId: espace_id,
        dateDebut: date_debut,
        dateFin: date_fin,
        tenantId: targetTenantId,
        mode: 'on_site',
        totalHours: total_heures || null,
      });
      reservationId = reservation.id;
      if (bookingTenantId) targetTenantId = bookingTenantId;

      try {
        let adminsQuery = supabaseAdmin
          .from('profiles')
          .select('id')
          .in('role', ['admin', 'staff']);
        if (reservation.tenant_id || targetTenantId) {
          adminsQuery = adminsQuery.eq('tenant_id', reservation.tenant_id || targetTenantId);
        }
        const { data: admins } = await adminsQuery;
        for (const admin of admins || []) {
          const notif = {
            user_id: admin.id,
            type: 'nouvelle_demande_reservation',
            canal: 'Dashboard',
            message: `📋 Réservation (formation) « ${titre} » — ${reservation.espaces?.nom || 'espace'} (en attente de confirmation).`,
          };
          await supabaseAdmin.from('notifications').insert(notif);
          try {
            const { emitNotification } = require('../services/socketService');
            emitNotification(admin.id, notif);
          } catch {}
        }

        const trainerNotif = {
          user_id: req.user.id,
          type: 'demande_reservation_envoyee',
          canal: 'Dashboard',
          message: `📋 Votre demande de réservation pour la formation « ${titre} » a été transmise au coworking.`,
        };
        await supabaseAdmin.from('notifications').insert(trainerNotif);
        try {
          const { emitNotification } = require('../services/socketService');
          emitNotification(req.user.id, trainerNotif);
        } catch {}
      } catch (notifErr) {
        console.error('⚠️ Notification réservation formation:', notifErr.message);
      }
    }

    const isExplicitlyFree = req.body.est_gratuit === true || req.body.is_gratuit === true;
    const tvaPct = Number.isFinite(Number(req.body.tva_pct)) && Number(req.body.tva_pct) >= 0 ? Number(req.body.tva_pct) : 19;
    let numericPrice = parseFloat(prix_inscription);
    if (isNaN(numericPrice) || numericPrice < 0) numericPrice = 0;
    const rawHt = parseFloat(req.body.prix_ht);
    const rawTtc = parseFloat(req.body.prix_ttc);
    let prixHt = 0;
    let prixTtc = 0;
    if (!isExplicitlyFree) {
      if (!isNaN(rawHt) && rawHt > 0) {
        prixHt = roundMillime(rawHt);
        prixTtc = !isNaN(rawTtc) && rawTtc > 0 ? roundMillime(rawTtc) : computeTTC(prixHt, tvaPct);
      } else {
        prixTtc = roundMillime(!isNaN(rawTtc) && rawTtc > 0 ? rawTtc : numericPrice);
        prixHt = prixTtc > 0 ? computeHTFromTTC(prixTtc, tvaPct) : 0;
      }
      numericPrice = prixTtc;
    } else {
      numericPrice = 0;
    }

    let finalProg = programme || '';
    if (isExplicitlyFree && !finalProg.includes('[SESSION_GRATUITE]')) {
      finalProg = `🎓 [SESSION_GRATUITE]\n${finalProg}`.trim();
    } else if (!isExplicitlyFree && finalProg.includes('[SESSION_GRATUITE]')) {
      finalProg = finalProg.replace(/🎓 \[SESSION_GRATUITE\]\n?/, '').trim();
    }

    const delaiDes = req.body.delai_desinscription_heures !== undefined
      ? Math.max(0, parseInt(req.body.delai_desinscription_heures, 10) || 0)
      : 24;

    const insertPayload = {
      titre,
      description: description || null,
      categorie: req.body.categorie || 'Atelier',
      formateur_id,
      espace_id: espace_id || null,
      date_debut,
      date_fin,
      capacite_max: parseInt(capacite_max),
      prix_inscription: numericPrice,
      prix_ht: prixHt,
      tva_pct: tvaPct,
      prix_ttc: prixTtc,
      delai_desinscription_heures: delaiDes,
      programme: finalProg || null,
      prerequis: prerequis || null,
      materiel: materiel || null,
      statut: 'planifiee',
      tenant_id: targetTenantId,
    };
    if (reservationId) insertPayload.reservation_id = reservationId;

    const { data, error } = await insertWithColumnFallback(
      supabaseAdmin,
      'formations',
      insertPayload,
      { select: `*, profiles!fk_formations_formateur_profiles (id, nom, prenom), espaces (id, nom, type)` }
    );

    if (error) {
      if (reservationId) {
        await supabaseAdmin.from('reservations').update({ statut: 'cancelled' }).eq('id', reservationId);
      }
      return res.status(400).json({ error: error.message });
    }

    // Diffusion de la notification à tous les membres (étudiant, entreprise, individuel)
    broadcastNouvelleFormation(supabaseAdmin, data).catch((notifErr) => {
      console.warn('⚠️ Erreur diffusion notification nouvelle formation:', notifErr.message);
    });

    res.status(201).json({
      formation: data,
      reservation_id: reservationId,
      message: reservationId
        ? 'Formation créée. Une réservation de salle a été enregistrée en parallèle (en attente de confirmation admin).'
        : 'Formation créée.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateFormation(req, res) {
  try {
    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from('formations').select('*').eq('id', req.params.id).single();
    if (fetchErr || !existing) return res.status(404).json({ error: 'Formation introuvable.' });

    const isFormateur = req.profile.role === 'formateur' && existing.formateur_id === req.user.id;
    if (!isStaff && !isFormateur) return res.status(403).json({ error: 'Droits insuffisants.' });

    const allowed = [
      'titre', 'description', 'categorie', 'espace_id', 'date_debut', 'date_fin',
      'capacite_max', 'prix_inscription', 'prix_ht', 'tva_pct', 'prix_ttc',
      'delai_desinscription_heures', 'statut', 'programme', 'prerequis', 'materiel',
    ];
    const updates = { updated_at: new Date().toISOString() };
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    if (req.body.est_gratuit !== undefined || updates.prix_inscription !== undefined) {
      const isFree = req.body.est_gratuit === true || req.body.is_gratuit === true;
      if (isFree) {
        updates.prix_inscription = 0;
        let prog = updates.programme !== undefined ? (updates.programme || '') : (existing.programme || '');
        if (!prog.includes('[SESSION_GRATUITE]')) {
          updates.programme = `🎓 [SESSION_GRATUITE]\n${prog}`.trim();
        }
      } else {
        if (updates.prix_inscription !== undefined) {
          const np = parseFloat(updates.prix_inscription);
          updates.prix_inscription = (!isNaN(np) && np >= 0) ? np : 0;
        }
        let prog = updates.programme !== undefined ? (updates.programme || '') : (existing.programme || '');
        if (prog.includes('[SESSION_GRATUITE]')) {
          updates.programme = prog.replace(/🎓 \[SESSION_GRATUITE\]\n?/, '').trim();
        }
      }
    }

    const newDebut = updates.date_debut || existing.date_debut;
    const newFin = updates.date_fin || existing.date_fin;
    const newEspace = updates.espace_id !== undefined ? (updates.espace_id || null) : existing.espace_id;

    if (updates.date_debut) {
      try {
        assertNotInPast(newDebut, {
          existingDateDebut: existing.date_debut,
          allowUnchangedExisting: true,
        });
      } catch (pastErr) {
        return res.status(pastErr.statusCode || 400).json({
          error: pastErr.message,
          code: pastErr.code || 'PAST_DATE_NOT_ALLOWED',
        });
      }
    }
    if (new Date(newDebut) >= new Date(newFin)) {
      return res.status(400).json({ error: 'date_fin doit être postérieure à date_debut.' });
    }

    const scheduleChanged = updates.date_debut || updates.date_fin || updates.espace_id !== undefined;
    const existingReservationId = existing.reservation_id || null;

    if (scheduleChanged && newEspace) {
      const availability = await getBookingAvailability(newEspace, newDebut, newFin, existingReservationId, {
        exclusive: true,
        excludeFormationId: existing.id,
      });
      if (!availability.isAvailable) {
        return res.status(409).json({
          error: availability.conflictMessage || FORMATION_ROOM_UNAVAILABLE,
          code: 'SALLE_INDISPONIBLE',
        });
      }

      if (existingReservationId) {
        const { error: resErr } = await supabaseAdmin
          .from('reservations')
          .update({
            espace_id: newEspace,
            date_debut: newDebut,
            date_fin: newFin,
          })
          .eq('id', existingReservationId);
        if (resErr) return res.status(400).json({ error: resErr.message });
      } else {
        const { reservation } = await createReservationWithPayment({
          userId: existing.formateur_id,
          espaceId: newEspace,
          dateDebut: newDebut,
          dateFin: newFin,
          tenantId: existing.tenant_id || req.tenantId,
          mode: 'on_site',
        });
        updates.reservation_id = reservation.id;
      }
    }

    if (scheduleChanged && !newEspace && existingReservationId) {
      await supabaseAdmin.from('reservations').update({ statut: 'cancelled' }).eq('id', existingReservationId);
      updates.reservation_id = null;
    }

    if (updates.statut === 'publiee' && existingReservationId) {
      await supabaseAdmin.from('reservations').update({ statut: 'confirmed' }).eq('id', existingReservationId);
      if (isStaff && existing.formateur_id) {
        supabaseAdmin.from('notifications').insert({
          user_id: existing.formateur_id,
          type: 'formation_approuvee',
          canal: 'Dashboard',
          message: `🎉 Votre formation « ${existing.titre} » et sa salle ont été approuvées par le coworking ! Elle est désormais publiée.`,
        }).then(() => {}).catch(() => {});
      }
    }

    if ((updates.statut === 'annulee' || updates.statut === 'refusee') && existingReservationId) {
      await supabaseAdmin.from('reservations').update({ statut: 'cancelled' }).eq('id', existingReservationId);
      if (isStaff && existing.formateur_id) {
        supabaseAdmin.from('notifications').insert({
          user_id: existing.formateur_id,
          type: 'formation_refusee',
          canal: 'Dashboard',
          message: `❌ Votre demande de formation « ${existing.titre} » a été refusée par l'établissement.`,
        }).then(() => {}).catch(() => {});
      }
    }

    const { data, error } = await supabaseAdmin
      .from('formations').update(updates).eq('id', req.params.id)
      .select(`*, profiles!fk_formations_formateur_profiles (id, nom, prenom), espaces (id, nom, type)`).single();

    if (error) return res.status(400).json({ error: error.message });
    res.json({ formation: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function deleteFormation(req, res) {
  try {
    const isAdmin = ['super_admin', 'admin'].includes(req.profile.role);
    const isFormateur = req.profile.role === 'formateur';

    if (!isAdmin && !isFormateur) {
      return res.status(403).json({ error: 'Droits insuffisants pour cette action.' });
    }

    const { data: formation, error: fetchErr } = await supabaseAdmin
      .from('formations').select('*').eq('id', req.params.id).single();
    if (fetchErr || !formation) return res.status(404).json({ error: 'Formation introuvable.' });

    if (isFormateur && formation.formateur_id !== req.user.id) {
      return res.status(403).json({ error: 'Vous ne pouvez supprimer que vos propres formations.' });
    }

    const { count } = await supabaseAdmin
      .from('inscriptions_formations').select('*', { count: 'exact', head: true })
      .eq('formation_id', req.params.id).neq('statut', 'annulee');

    if ((count || 0) > 0) {
      const { error } = await supabaseAdmin
        .from('formations').update({ statut: 'annulee', updated_at: new Date().toISOString() }).eq('id', req.params.id);
      if (error) return res.status(400).json({ error: error.message });
      if (formation.reservation_id) {
        await supabaseAdmin.from('reservations').update({ statut: 'cancelled' }).eq('id', formation.reservation_id);
      }
      return res.json({ message: `Formation "${formation.titre}" marquée comme annulée (${count} inscrit(s) concerné(s)).` });
    }

    if (formation.reservation_id) {
      await supabaseAdmin.from('reservations').update({ statut: 'cancelled' }).eq('id', formation.reservation_id);
    }

    const { error } = await supabaseAdmin.from('formations').delete().eq('id', req.params.id);
    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: 'Formation supprimée.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  listFormations,
  getFormation,
  createFormation,
  updateFormation,
  deleteFormation,
  computeFormationPricing,
};
