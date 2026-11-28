// controllers/inscriptionsController.js — MODULE G : Inscriptions Formations (RM-28 à RM-30, RG-49)
const { supabaseAdmin } = require('../config/supabase');
const { notifyInscriptionFormation, sendNotification } = require('../services/notificationService');
const { generateEmargementPDF } = require('../utils/generateEmargement');
const { insertWithColumnFallback } = require('../models/helpers');
const { roundMillime, computeTTC, computeHTFromTTC } = require('../models/pricingMath');

async function getFormationDelaiDesinscriptionHeures(formation) {
  if (Number.isFinite(Number(formation?.delai_desinscription_heures)) && Number(formation.delai_desinscription_heures) >= 0) {
    return Number(formation.delai_desinscription_heures);
  }
  if (formation?.tenant_id) {
    try {
      const { data: tRow } = await supabaseAdmin
        .from('tenants')
        .select('settings')
        .eq('id', formation.tenant_id)
        .maybeSingle();
      const raw = tRow?.settings?.delai_desinscription_formation_heures;
      if (raw !== undefined && raw !== null && Number.isFinite(Number(raw)) && Number(raw) >= 0) {
        return Number(raw);
      }
    } catch (_) {}
  }
  return 24;
}

/**
 * Crée la réservation liée côté Admin pour un participant confirmé à une formation,
 * en séparant strictement le nom de la salle (`espaces.nom` via `espace_id`)
 * et le titre de la formation (`notes` JSON structuré `formation_titre`).
 */
async function createLinkedMemberFormationReservation({ formation, userId, tenantId }) {
  try {
    let espaceId = formation?.espace_id || null;
    let salleNom = null;

    if (espaceId) {
      const { data: esp } = await supabaseAdmin
        .from('espaces')
        .select('id, nom, tenant_id')
        .eq('id', espaceId)
        .maybeSingle();
      salleNom = esp?.nom || null;
    } else if (tenantId) {
      const { data: fallbackEsp } = await supabaseAdmin
        .from('espaces')
        .select('id, nom')
        .eq('tenant_id', tenantId)
        .order('type', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (fallbackEsp?.id) {
        espaceId = fallbackEsp.id;
        salleNom = fallbackEsp.nom;
      }
    }

    if (!espaceId) return { reservation: null, salleNom: null };

    const tvaPct = Number.isFinite(Number(formation?.tva_pct)) ? Number(formation.tva_pct) : 19;
    const rawTtc = Number(formation?.prix_ttc ?? formation?.prix_inscription ?? 0);
    const rawHt = Number(formation?.prix_ht ?? 0);
    const montantTtc = rawTtc > 0 ? roundMillime(rawTtc) : (rawHt > 0 ? computeTTC(rawHt, tvaPct) : 0);
    const montantHt = rawHt > 0 ? roundMillime(rawHt) : (montantTtc > 0 ? computeHTFromTTC(montantTtc, tvaPct) : 0);

    // Séparation stricte : `espace_id` pointe sur la salle réelle (espaces.nom),
    // tandis que `formation_titre` est conservé distinctement dans `notes`.
    const structuredNotes = JSON.stringify({
      kind: 'formation_inscription',
      formation_id: formation.id,
      formation_titre: formation.titre,
      salle_nom: salleNom,
    });

    const { data: reservation, error } = await insertWithColumnFallback(
      supabaseAdmin,
      'reservations',
      {
        tenant_id: tenantId || formation.tenant_id || null,
        user_id: userId,
        espace_id: espaceId,
        date_debut: formation.date_debut,
        date_fin: formation.date_fin,
        statut: 'confirmed',
        mode: 'on_site',
        source: 'formation',
        montant_ht: montantHt,
        tva_pct: tvaPct,
        montant_ttc: montantTtc,
        montant_total: montantTtc,
        notes: structuredNotes,
      },
      { select: '*, espaces(id, nom, type)' }
    );

    if (error) {
      console.warn('⚠️ Création réservation liée formation:', error.message);
      return { reservation: null, salleNom };
    }

    return { reservation, salleNom: reservation?.espaces?.nom || salleNom };
  } catch (err) {
    console.warn('⚠️ createLinkedMemberFormationReservation:', err.message);
    return { reservation: null, salleNom: null };
  }
}

async function resolveFormationReservationId(formation) {
  if (formation?.reservation_id) return formation.reservation_id;
  if (formation?.espace_id) {
    const { data: matchedRes } = await supabaseAdmin
      .from('reservations')
      .select('id')
      .eq('espace_id', formation.espace_id)
      .eq('date_debut', formation.date_debut)
      .limit(1)
      .maybeSingle();
    if (matchedRes?.id) return matchedRes.id;
  }

  if (formation?.tenant_id) {
    const { data: tenantRes } = await supabaseAdmin
      .from('reservations')
      .select('id')
      .eq('tenant_id', formation.tenant_id)
      .limit(1)
      .maybeSingle();
    if (tenantRes?.id) return tenantRes.id;
  }

  const { data: anyRes } = await supabaseAdmin
    .from('reservations')
    .select('id')
    .limit(1)
    .maybeSingle();
  if (anyRes?.id) return anyRes.id;

  return null;
}

async function createInscription(req, res) {
  const formationId = req.params.id;
  // CDC v3.0 D1 : règlement 100 % sur place en v1
  const paymentMode = 'cash';

  try {
    const { data: formation, error: fErr } = await supabaseAdmin
      .from('formations')
      .select('*, espaces(id, nom, type)')
      .eq('id', formationId)
      .single();
    if (fErr || !formation) return res.status(404).json({ error: 'Formation introuvable.' });
    if (formation.statut === 'annulee') return res.status(400).json({ error: 'Cette formation est annulée.' });
    if (formation.statut === 'terminee') return res.status(400).json({ error: 'Cette formation est terminée.' });

    const { data: existing } = await supabaseAdmin
      .from('inscriptions_formations').select('id, statut').eq('formation_id', formationId).eq('user_id', req.user.id).maybeSingle();

    if (existing && existing.statut !== 'annulee') {
      return res.status(409).json({ error: 'Vous êtes déjà inscrit à cette formation.' });
    }

    // Ne compter que les inscriptions confirmées pour calculer les places restantes
    const { count: nbInscrits } = await supabaseAdmin
      .from('inscriptions_formations').select('*', { count: 'exact', head: true })
      .eq('formation_id', formationId).eq('statut', 'confirmee');

    const placesRestantes = (formation.capacite_max || 0) - (nbInscrits || 0);
    const effectivePriceTtc = Number(formation.prix_ttc ?? formation.prix_inscription ?? 0);
    const isFree = effectivePriceTtc <= 0;
    const initialPaymentStatut = effectivePriceTtc > 0 ? 'en_attente' : 'gratuit';

    if (placesRestantes <= 0) {
      const { data: attente, error: atErr } = await supabaseAdmin
        .from('inscriptions_formations')
        .upsert({ formation_id: formationId, user_id: req.user.id, statut: 'en_attente', statut_paiement: initialPaymentStatut, updated_at: new Date().toISOString() }, { onConflict: 'formation_id,user_id' })
        .select().single();
      if (atErr) return res.status(400).json({ error: atErr.message });

      // Notifications temps réel pour liste d'attente
      if (formation.formateur_id) {
        const notif = {
          user_id: formation.formateur_id,
          type: 'nouvelle_inscription_formation',
          canal: 'Dashboard',
          message: `Liste d'attente pour « ${formation.titre} » : ${req.profile.prenom || ''} ${req.profile.nom || ''}.`,
        };
        await supabaseAdmin.from('notifications').insert(notif);
        try {
          const { emitNotification } = require('../services/socketService');
          emitNotification(formation.formateur_id, notif);
        } catch {}
      }

      return res.status(201).json({
        inscription: attente,
        message: 'Atelier complet — vous avez été ajouté en liste d\'attente.',
        liste_attente: true,
        salle_nom: formation.espaces?.nom || null,
        formation_titre: formation.titre,
      });
    }

    const { data: inscription, error: insErr } = await supabaseAdmin
      .from('inscriptions_formations')
      .upsert({ formation_id: formationId, user_id: req.user.id, statut: 'confirmee', statut_paiement: initialPaymentStatut, updated_at: new Date().toISOString() }, { onConflict: 'formation_id,user_id' })
      .select().single();

    if (insErr) return res.status(400).json({ error: insErr.message });

    const targetTenantId = formation.tenant_id || req.tenantId || null;

    // Création automatique de la réservation liée côté Admin (salle et titre strictement séparés)
    const { reservation: linkedReservation, salleNom } = await createLinkedMemberFormationReservation({
      formation,
      userId: req.user.id,
      tenantId: targetTenantId,
    });

    if (linkedReservation?.id) {
      // Sauvegarder la référence reservation_id si la colonne existe (résilient pré-migration)
      await supabaseAdmin
        .from('inscriptions_formations')
        .update({ reservation_id: linkedReservation.id })
        .eq('id', inscription.id)
        .then(() => {})
        .catch(() => {});
      inscription.reservation_id = linkedReservation.id;
    }

    let createdPayment = null;
    if (effectivePriceTtc > 0 && !inscription.paiement_id) {
      const reservationId = linkedReservation?.id || await resolveFormationReservationId(formation);

      const { data: payment, error: payErr } = await supabaseAdmin
        .from('paiements')
        .insert({
          user_id: req.user.id,
          reservation_id: reservationId,
          abonnement_id: null,
          montant: roundMillime(effectivePriceTtc),
          mode: paymentMode,
          statut: 'pending',
          tenant_id: targetTenantId,
        })
        .select()
        .single();

      if (payErr) {
        console.error('Erreur création paiement formation:', payErr.message);
        return res.status(500).json({ error: 'Impossible de créer le paiement associé à l\'inscription: ' + payErr.message });
      }

      createdPayment = payment;

      await supabaseAdmin
        .from('inscriptions_formations')
        .update({ paiement_id: payment.id })
        .eq('id', inscription.id);

      inscription.paiement_id = payment.id;
    }

    // Notifications temps réel pour formateur, staff/coworking et membre
    try {
      await notifyInscriptionFormation(supabaseAdmin,
        { id: formationId, titre: formation.titre, date_debut: formation.date_debut, date_fin: formation.date_fin },
        { id: req.user.id, nom: req.profile.nom, prenom: req.profile.prenom, email: req.user.email }
      );

      // 1. Notification au Formateur
      if (formation.formateur_id) {
        const trainerNotif = {
          user_id: formation.formateur_id,
          type: 'nouvelle_inscription_formation',
          canal: 'Dashboard',
          message: `Nouvelle inscription pour votre formation « ${formation.titre} »${salleNom ? ` (salle : ${salleNom})` : ''} : ${req.profile.prenom || ''} ${req.profile.nom || ''}.`,
        };
        await supabaseAdmin.from('notifications').insert(trainerNotif);
        try {
          const { emitNotification } = require('../services/socketService');
          emitNotification(formation.formateur_id, trainerNotif);
        } catch {}
      }

      // 2. Notification aux admins du Coworking (via memberships et profiles)
      if (formation.tenant_id) {
        const { data: memAdmins } = await supabaseAdmin
          .from('memberships')
          .select('user_id')
          .eq('organization_id', formation.tenant_id)
          .in('role', ['admin', 'proprietaire', 'staff'])
          .eq('statut', 'actif');

        const adminIds = new Set((memAdmins || []).map((m) => m.user_id));

        const { data: profAdmins } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .in('role', ['admin', 'staff'])
          .eq('tenant_id', formation.tenant_id);

        (profAdmins || []).forEach((p) => adminIds.add(p.id));

        for (const adminId of adminIds) {
          const adminNotif = {
            user_id: adminId,
            type: 'nouvelle_inscription_formation',
            canal: 'Dashboard',
            message: `Nouvelle inscription formation « ${formation.titre} »${salleNom ? ` · Salle : ${salleNom}` : ''} — ${req.profile.prenom || ''} ${req.profile.nom || ''}. [Lien: /admin/reservations]`,
          };
          await supabaseAdmin.from('notifications').insert(adminNotif);
          try {
            const { emitNotification } = require('../services/socketService');
            emitNotification(adminId, adminNotif);
          } catch {}
        }
      }

      // 3. Notification Dashboard au Membre
      const memberNotif = {
        user_id: req.user.id,
        type: 'inscription_formation',
        canal: 'Dashboard',
        message: `Votre inscription à la formation « ${formation.titre} »${salleNom ? ` (salle : ${salleNom})` : ''} est confirmée. [Lien: /dashboard/formations]`,
      };
      await supabaseAdmin.from('notifications').insert(memberNotif);
      try {
        const { emitNotification } = require('../services/socketService');
        emitNotification(req.user.id, memberNotif);
      } catch {}
    } catch (notifErr) { console.warn('⚠️ Notif inscription formation:', notifErr.message); }

    const confirmMsg = effectivePriceTtc > 0
      ? 'Inscription confirmée ! Règlement à effectuer sur place lors de votre arrivée.'
      : 'Inscription confirmée avec succès (atelier gratuit) !';

    res.status(201).json({
      inscription,
      reservation: linkedReservation,
      salle_nom: salleNom || formation.espaces?.nom || null,
      formation_titre: formation.titre,
      payment: createdPayment,
      message: confirmMsg,
      places_restantes: Math.max(0, placesRestantes - 1),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createInscriptionPayment(req, res) {
  const formationId = req.params.id;
  const paymentMode = 'cash'; // CDC v3.0 D1 : sur place uniquement

  try {
    const { data: inscription, error: insErr } = await supabaseAdmin
      .from('inscriptions_formations')
      .select('*')
      .eq('formation_id', formationId)
      .eq('user_id', req.user.id)
      .single();

    if (insErr || !inscription) return res.status(404).json({ error: 'Inscription introuvable.' });
    if (inscription.statut !== 'confirmee') {
      return res.status(400).json({ error: 'Paiement possible uniquement pour une inscription confirmée.' });
    }

    const { data: formation, error: formationErr } = await supabaseAdmin
      .from('formations')
      .select('id, titre, prix_inscription, espace_id, date_debut, tenant_id')
      .eq('id', formationId)
      .single();

    if (formationErr || !formation) {
      return res.status(500).json({ error: 'Impossible de récupérer la formation liée.' });
    }
    if (parseFloat(formation.prix_inscription) <= 0) {
      return res.status(400).json({ error: 'Cette formation est gratuite, aucun paiement requis.' });
    }

    if (inscription.paiement_id) {
      const { data: existingPayment, error: payErr } = await supabaseAdmin
        .from('paiements')
        .select('*')
        .eq('id', inscription.paiement_id)
        .single();
      if (!payErr && existingPayment) {
        if (existingPayment.mode !== paymentMode) {
          const { data: updatedPay } = await supabaseAdmin
            .from('paiements')
            .update({ mode: paymentMode })
            .eq('id', existingPayment.id)
            .select()
            .single();
          return res.json({ payment: updatedPay || existingPayment });
        }
        return res.json({ payment: existingPayment });
      }
    }

    const reservationId = await resolveFormationReservationId(formation);
    const targetTenantId = formation.tenant_id || req.tenantId || null;

    const { data: payment, error: payErr } = await supabaseAdmin
      .from('paiements')
      .insert({
        user_id: req.user.id,
        reservation_id: reservationId,
        abonnement_id: null,
        montant: parseFloat(formation.prix_inscription),
        mode: paymentMode,
        statut: 'pending',
        tenant_id: targetTenantId,
      })
      .select()
      .single();

    if (payErr) {
      return res.status(500).json({ error: payErr.message || 'Impossible de créer le paiement.' });
    }

    await supabaseAdmin
      .from('inscriptions_formations')
      .update({ paiement_id: payment.id })
      .eq('id', inscription.id);

    res.status(201).json({ payment });
  } catch (err) {
    console.error('Erreur route /inscriptions/payment :', err);
    res.status(500).json({ error: 'Erreur serveur lors de la création du paiement.' });
  }
}

async function cancelInscription(req, res) {
  const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
  const targetUserId = (isStaff && req.body?.user_id) ? req.body.user_id : req.user.id;

  try {
    const [{ data: inscription, error: fetchErr }, { data: formation }] = await Promise.all([
      supabaseAdmin
        .from('inscriptions_formations')
        .select('*')
        .eq('formation_id', req.params.id)
        .eq('user_id', targetUserId)
        .single(),
      supabaseAdmin
        .from('formations')
        .select('*, espaces(id, nom, type)')
        .eq('id', req.params.id)
        .single(),
    ]);

    if (fetchErr || !inscription) return res.status(404).json({ error: 'Inscription introuvable.' });

    // RG-49 : Vérification du délai paramétré de désinscription pour les membres confirmés
    const delaiHeures = await getFormationDelaiDesinscriptionHeures(formation);
    if (!isStaff && inscription.statut === 'confirmee' && formation?.date_debut) {
      const hoursUntilStart = (new Date(formation.date_debut).getTime() - Date.now()) / 3600000;
      if (hoursUntilStart <= 0) {
        return res.status(403).json({
          error: 'Cette formation a déjà commencé ou est terminée : la désinscription n\'est plus possible.',
          code: 'FORMATION_STARTED',
        });
      }
      if (hoursUntilStart < delaiHeures) {
        return res.status(403).json({
          error: `Désinscription impossible : le délai limite de ${delaiHeures} heure${delaiHeures > 1 ? 's' : ''} avant le début de la formation est dépassé (RG-49). Contactez l'établissement.`,
          code: 'RG49_DEADLINE_EXCEEDED',
          delai_heures: delaiHeures,
          hours_until_start: Number(hoursUntilStart.toFixed(1)),
        });
      }
    }

    const { error } = await supabaseAdmin
      .from('inscriptions_formations')
      .update({ statut: 'annulee', updated_at: new Date().toISOString() })
      .eq('id', inscription.id);
    if (error) return res.status(400).json({ error: error.message });

    // Annuler la réservation liée du membre côté Admin
    try {
      if (inscription.reservation_id) {
        await supabaseAdmin
          .from('reservations')
          .update({ statut: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', inscription.reservation_id);
      } else if (formation?.espace_id && formation?.date_debut) {
        await supabaseAdmin
          .from('reservations')
          .update({ statut: 'cancelled', updated_at: new Date().toISOString() })
          .eq('user_id', targetUserId)
          .eq('espace_id', formation.espace_id)
          .eq('date_debut', formation.date_debut)
          .neq('statut', 'cancelled');
      }
      if (inscription.paiement_id) {
        await supabaseAdmin
          .from('paiements')
          .update({ statut: 'cancelled' })
          .eq('id', inscription.paiement_id)
          .eq('statut', 'pending');
      }
    } catch (_) {}

    let promotedUser = null;
    if (inscription.statut === 'confirmee') {
      const { data: premier } = await supabaseAdmin
        .from('inscriptions_formations')
        .select('*')
        .eq('formation_id', req.params.id)
        .eq('statut', 'en_attente')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (premier && formation) {
        promotedUser = premier;
        const updates = { statut: 'confirmee', updated_at: new Date().toISOString() };

        // Créer la réservation liée pour le participant promu depuis la liste d'attente
        const { reservation: promoRes } = await createLinkedMemberFormationReservation({
          formation,
          userId: premier.user_id,
          tenantId: formation.tenant_id || null,
        });
        if (promoRes?.id) {
          updates.reservation_id = promoRes.id;
        }

        const effectivePrice = Number(formation.prix_ttc ?? formation.prix_inscription ?? 0);
        if (effectivePrice > 0 && !premier.paiement_id) {
          const reservationId = promoRes?.id || await resolveFormationReservationId(formation);
          const { data: newPayment, error: payInsertErr } = await supabaseAdmin
            .from('paiements')
            .insert({
              user_id: premier.user_id,
              reservation_id: reservationId,
              abonnement_id: null,
              montant: roundMillime(effectivePrice),
              mode: 'cash',
              statut: 'pending',
              tenant_id: formation.tenant_id || null,
            })
            .select()
            .single();

          if (!payInsertErr && newPayment) {
            updates.paiement_id = newPayment.id;
          }
        }

        const { error: promoUpdErr } = await supabaseAdmin
          .from('inscriptions_formations')
          .update(updates)
          .eq('id', premier.id);
        if (promoUpdErr && /reservation_id/.test(promoUpdErr.message || '')) {
          delete updates.reservation_id;
          await supabaseAdmin.from('inscriptions_formations').update(updates).eq('id', premier.id);
        }

        // Notifier le membre promu
        try {
          const promoNotif = {
            user_id: premier.user_id,
            type: 'inscription_formation',
            canal: 'Dashboard',
            message: `Bonne nouvelle ! Une place s'est libérée : votre inscription à « ${formation.titre} » est désormais confirmée. [Lien: /dashboard/formations]`,
          };
          await supabaseAdmin.from('notifications').insert(promoNotif);
          try {
            const { emitNotification } = require('../services/socketService');
            emitNotification(premier.user_id, promoNotif);
          } catch {}
        } catch (_) {}
      }
    }

    // RG-49 : Notification obligatoire au formateur en cas de désinscription
    if (formation?.formateur_id) {
      try {
        const memberName = `${req.profile?.prenom || ''} ${req.profile?.nom || ''}`.trim() || req.user.email || 'Un participant';
        const trainerMsg = `Désinscription : ${memberName} s'est désinscrit(e) de votre formation « ${formation.titre} »${promotedUser ? ' (le prochain participant en liste d\'attente a été promu automatiquement).' : '.'}`;
        const trainerNotif = {
          user_id: formation.formateur_id,
          type: 'desinscription_formation',
          canal: 'Dashboard',
          message: trainerMsg,
        };
        await supabaseAdmin.from('notifications').insert(trainerNotif);
        try {
          const { emitNotification } = require('../services/socketService');
          emitNotification(formation.formateur_id, trainerNotif);
        } catch {}

        // Envoi e-mail best-effort au formateur
        const { data: trainerProfile } = await supabaseAdmin
          .from('profiles')
          .select('id, email, prenom, nom')
          .eq('id', formation.formateur_id)
          .maybeSingle();
        if (trainerProfile?.email) {
          sendNotification(supabaseAdmin, {
            type: 'desinscription_formation',
            email: trainerProfile.email,
            userId: trainerProfile.id,
            channel: 'email',
            subject: `Désinscription à votre formation « ${formation.titre} »`,
            data: { message: trainerMsg, formation: formation.titre, membre: memberName },
          }).catch(() => {});
        }
      } catch (notifErr) {
        console.warn('⚠️ Notification désinscription formateur:', notifErr.message);
      }
    }

    res.json({
      message: 'Inscription annulée. Le formateur a été informé.',
      promoted: Boolean(promotedUser),
      trainer_notified: Boolean(formation?.formateur_id),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listInscriptions(req, res) {
  try {
    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
    const { data: formation } = await supabaseAdmin.from('formations').select('formateur_id').eq('id', req.params.id).single();
    const isFormateur = req.profile.role === 'formateur' && formation?.formateur_id === req.user.id;
    if (!isStaff && !isFormateur) return res.status(403).json({ error: 'Accès réservé à l\'admin ou au formateur.' });

    const { data, error } = await supabaseAdmin
      .from('inscriptions_formations')
      .select('*, profiles!user_id (id, nom, prenom, email, telephone, type_membre)')
      .eq('formation_id', req.params.id)
      .order('created_at', { ascending: true });

    if (error) return res.status(500).json({ error: error.message });

    const confirmes = (data || []).filter(i => i.statut === 'confirmee');
    const attente = (data || []).filter(i => i.statut === 'en_attente');

    res.json({ participants: confirmes, liste_attente: attente, total: data.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updatePresence(req, res) {
  try {
    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
    const { data: formation } = await supabaseAdmin.from('formations').select('formateur_id').eq('id', req.params.id).single();
    const isFormateur = req.profile.role === 'formateur' && formation?.formateur_id === req.user.id;
    if (!isStaff && !isFormateur) return res.status(403).json({ error: 'Droits insuffisants.' });

    const { data, error } = await supabaseAdmin
      .from('inscriptions_formations')
      .update({ present: req.body.present !== false, updated_at: new Date().toISOString() })
      .eq('formation_id', req.params.id)
      .eq('user_id', req.params.userId)
      .select().single();

    if (error) return res.status(400).json({ error: error.message });
    res.json({ inscription: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getEmargement(req, res) {
  try {
    const isStaff = ['super_admin', 'admin', 'staff'].includes(req.profile.role);
    const { data: formation } = await supabaseAdmin
      .from('formations')
      .select('*, profiles!fk_formations_formateur_profiles (nom, prenom), espaces (nom)')
      .eq('id', req.params.id).single();
    if (!formation) return res.status(404).json({ error: 'Formation introuvable.' });

    const isFormateur = req.profile.role === 'formateur' && formation.formateur_id === req.user.id;
    if (!isStaff && !isFormateur) return res.status(403).json({ error: 'Droits insuffisants.' });

    const { data: inscrits } = await supabaseAdmin
      .from('inscriptions_formations')
      .select('*, profiles!user_id (nom, prenom, email, telephone)')
      .eq('formation_id', req.params.id)
      .in('statut', ['confirmee', 'en_attente'])
      .order('created_at', { ascending: true });

    const confirmed = (inscrits || []).filter((i) => i.statut === 'confirmee');
    const waitlist = (inscrits || []).filter((i) => i.statut === 'en_attente');

    const formationMeta = {
      titre: formation.titre,
      date: new Date(formation.date_debut).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' }),
      horaire: `${new Date(formation.date_debut).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' })} – ${new Date(formation.date_fin).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' })}`,
      formateur: formation.profiles ? `${formation.profiles.prenom} ${formation.profiles.nom}` : '—',
      salle: formation.espaces?.nom || '—',
    };

    const participants = confirmed.map((i, idx) => ({
      numero: idx + 1,
      nom: i.profiles?.nom || '—',
      prenom: i.profiles?.prenom || '—',
      email: i.profiles?.email || '—',
      telephone: i.profiles?.telephone || '—',
      present: i.present,
      statut_paiement: i.statut_paiement,
    }));

    const waitlistList = waitlist.map((i, idx) => ({
      numero: idx + 1,
      nom: i.profiles?.nom || '—',
      prenom: i.profiles?.prenom || '—',
      email: i.profiles?.email || '—',
    }));

    // Format PDF pour le jour J (CDC v3.0 Chantier 5.3)
    if (req.query.format === 'pdf') {
      const pdfBuffer = await generateEmargementPDF(formationMeta, participants, waitlistList);
      const slug = (formation.titre || 'formation').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="emargement-${slug}.pdf"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      return res.send(pdfBuffer);
    }

    res.json({
      formation: formationMeta,
      participants,
      waitlist: waitlistList,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  createInscription,
  createInscriptionPayment,
  cancelInscription,
  listInscriptions,
  updatePresence,
  getEmargement,
  resolveFormationReservationId,
};
