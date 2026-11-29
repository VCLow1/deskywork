// cron/vclowPlanExpirations.js — Automatisations quotidiennes des offres DESKYWORK - VC LOW
// 1. Fin du 1er mois d'essai gratuit (30j) : alerte J-7 puis bascule J0 en `pending_payment`
// 2. Expiration des briques temporaires (10j / 20j / 30j) : retrait automatique de la Landing Page
//    (`featured_until`) + verrouillage automatique du Module Réservation Seul offert par couplage
// 3. Notifications dédupliquées à l'établissement (admin) ET au Super Admin
const cron = require('node-cron');
const {
  isMissingSchemaError,
  loadTenantSubscriptionAndAddons,
  evaluateEntitlementsFromData,
} = require('../models/tenantEntitlements');

async function notifyUsersDedup(supabaseAdmin, {
  userIds = [],
  tenantId = null,
  titre,
  message,
  type = 'warning',
  targetUrl = '/admin/settings?tab=abonnement',
  dedupKey,
}) {
  if (!dedupKey || !userIds.length) return 0;
  let sent = 0;

  for (const uid of userIds) {
    try {
      const { data: existing } = await supabaseAdmin
        .from('notifications')
        .select('id, titre, message, dedup_key, metadata')
        .eq('user_id', uid)
        .gte('created_at', new Date(Date.now() - 48 * 3600000).toISOString())
        .limit(40);

      const already = (existing || []).some(
        (n) =>
          n.dedup_key === dedupKey ||
          n.metadata?.dedup_key === dedupKey ||
          (n.titre === titre && String(n.message || '').includes(String(message || '').slice(0, 36)))
      );
      if (already) continue;

      const fullPayload = {
        user_id: uid,
        tenant_id: tenantId,
        titre,
        message,
        type,
        lu: false,
        target_url: targetUrl,
        dedup_key: dedupKey,
        metadata: { dedup_key: dedupKey, target_url: targetUrl },
      };

      const { error } = await supabaseAdmin.from('notifications').insert(fullPayload);
      if (error && isMissingSchemaError(error)) {
        await supabaseAdmin.from('notifications').insert({
          user_id: uid,
          titre,
          message,
          type,
          lu: false,
        });
      }
      sent += 1;
    } catch (_) {}
  }

  return sent;
}

/**
 * Balayage des expirations d'essai 30j et des briques modulaires (10j / 20j / 30j).
 * Exécutable quotidiennement par Cron, via endpoint Super Admin ou Vercel Cron.
 */
async function runVcLowExpirationsSweep(supabaseAdmin, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const nowIso = now.toISOString();

  const summary = {
    executed_at: nowIso,
    scanned_tenants: 0,
    trial_j7_alerts: 0,
    trials_expired: 0,
    addons_expired: 0,
    featured_removed: 0,
    coupled_bookings_locked: 0,
    notifications_sent: 0,
    details: [],
  };

  let tenantsQuery = supabaseAdmin.from('tenants').select('*');
  if (options.tenantId) tenantsQuery = tenantsQuery.eq('id', options.tenantId);
  const { data: tenants, error } = await tenantsQuery;
  if (error || !tenants) return summary;

  const { data: superAdmins } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('role', 'super_admin');
  const superAdminIds = (superAdmins || []).map((u) => u.id).filter(Boolean);

  for (const tenant of tenants) {
    summary.scanned_tenants += 1;
    const { subscription, addons } = await loadTenantSubscriptionAndAddons(supabaseAdmin, tenant);
    const curSettings = (tenant.settings && typeof tenant.settings === 'object') ? { ...tenant.settings } : {};
    let settingsMutated = false;
    let tenantPatch = {};

    const { data: tenantAdmins } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('tenant_id', tenant.id)
      .in('role', ['admin']);
    const adminIds = (tenantAdmins || []).map((u) => u.id).filter(Boolean);

    // ── 1. Gestion de la fin du 1er mois d'essai gratuit (30 jours) ──────────
    const subStatus = String(
      subscription?.statut || tenant.subscription_status || curSettings.vclow_subscription?.statut || 'active'
    ).toLowerCase();
    const trialEndsRaw = subscription?.trial_ends_at || tenant.trial_ends_at || curSettings.vclow_subscription?.trial_ends_at;
    const trialEnds = trialEndsRaw ? new Date(trialEndsRaw) : null;

    if (subStatus === 'trial' && trialEnds && !Number.isNaN(trialEnds.getTime())) {
      const msLeft = trialEnds.getTime() - now.getTime();
      const daysLeft = Math.ceil(msLeft / 86400000);

      if (msLeft <= 0) {
        // J0 : Bascule en `pending_payment`
        summary.trials_expired += 1;
        tenantPatch.subscription_status = 'pending_payment';
        if (curSettings.vclow_subscription) {
          curSettings.vclow_subscription = { ...curSettings.vclow_subscription, statut: 'pending_payment', updated_at: nowIso };
          settingsMutated = true;
        }
        try {
          if (subscription?.id) {
            await supabaseAdmin
              .from('etablissement_subscriptions')
              .update({ statut: 'pending_payment', updated_at: nowIso })
              .eq('id', subscription.id);
          }
        } catch (_) {}

        summary.notifications_sent += await notifyUsersDedup(supabaseAdmin, {
          userIds: adminIds,
          tenantId: tenant.id,
          titre: "Fin de votre mois d'essai gratuit DeskyWork",
          message: `Votre période d'essai gratuit de 30 jours est arrivée à échéance. Réglez votre abonnement depuis « Mon abonnement DeskyWork » pour maintenir l'accès complet.`,
          type: 'warning',
          targetUrl: '/admin/settings?tab=abonnement',
          dedupKey: `vclow_trial_expired_admin_${tenant.id}_${trialEnds.toISOString().slice(0, 10)}`,
        });
        summary.notifications_sent += await notifyUsersDedup(supabaseAdmin, {
          userIds: superAdminIds,
          tenantId: tenant.id,
          titre: `Fin d'essai 30j — ${tenant.nom}`,
          message: `L'établissement « ${tenant.nom} » est passé en statut « En attente de paiement » suite à la fin de son mois d'essai gratuit.`,
          type: 'info',
          targetUrl: '/super-admin/tenants',
          dedupKey: `vclow_trial_expired_sa_${tenant.id}_${trialEnds.toISOString().slice(0, 10)}`,
        });
        summary.details.push({ tenant_id: tenant.id, tenant_nom: tenant.nom, event: 'trial_expired' });
      } else if (daysLeft <= 7) {
        // J-7 : Alerte préventive
        summary.trial_j7_alerts += 1;
        summary.notifications_sent += await notifyUsersDedup(supabaseAdmin, {
          userIds: adminIds,
          tenantId: tenant.id,
          titre: `Essai gratuit DeskyWork : ${daysLeft} jour(s) restant(s)`,
          message: `Votre 1er mois d'essai gratuit se termine dans ${daysLeft} jour(s). Confirmez votre formule Essentiel ou Pro pour éviter toute interruption.`,
          type: 'info',
          targetUrl: '/admin/settings?tab=abonnement',
          dedupKey: `vclow_trial_j7_admin_${tenant.id}_${trialEnds.toISOString().slice(0, 10)}`,
        });
        summary.notifications_sent += await notifyUsersDedup(supabaseAdmin, {
          userIds: superAdminIds,
          tenantId: tenant.id,
          titre: `Essai J-${daysLeft} — ${tenant.nom}`,
          message: `L'essai gratuit de « ${tenant.nom} » arrive à échéance dans ${daysLeft} jour(s).`,
          type: 'info',
          targetUrl: '/super-admin/tenants',
          dedupKey: `vclow_trial_j7_sa_${tenant.id}_${trialEnds.toISOString().slice(0, 10)}`,
        });
        summary.details.push({ tenant_id: tenant.id, tenant_nom: tenant.nom, event: 'trial_j7_alert', days_left: daysLeft });
      }
    }

    // ── 2. Expiration des briques temporaires (10j / 20j / 30j) ──────────────
    const updatedSettingsAddons = Array.isArray(curSettings.vclow_addons)
      ? curSettings.vclow_addons.map((a) => ({ ...a }))
      : [];

    let expiredLanding = false;
    let expiredAnyCampaign = false;

    for (const addon of addons || []) {
      if (String(addon.statut || '').toLowerCase() !== 'active') continue;
      if (!addon.valid_to) continue;
      const validToDate = new Date(addon.valid_to);
      if (Number.isNaN(validToDate.getTime()) || validToDate.getTime() > now.getTime()) continue;

      // Expirer cette brique
      summary.addons_expired += 1;
      if (addon.addon_code === 'landing_featured') expiredLanding = true;
      if (addon.addon_code === 'landing_featured' || addon.addon_code === 'sponsoring_meta') expiredAnyCampaign = true;

      try {
        if (addon.id && /^[0-9a-f-]{36}$/i.test(String(addon.id))) {
          await supabaseAdmin
            .from('etablissement_addons')
            .update({ statut: 'expired', updated_at: nowIso })
            .eq('id', addon.id);
        }
      } catch (_) {}

      for (const sa of updatedSettingsAddons) {
        if (sa.id === addon.id || (sa.addon_code === addon.addon_code && sa.valid_to === addon.valid_to)) {
          sa.statut = 'expired';
          sa.updated_at = nowIso;
          settingsMutated = true;
        }
      }

      const labelMap = {
        landing_featured: 'Mise en avant Landing Page',
        sponsoring_meta: 'Campagne Sponsoring Facebook & Instagram',
        booking_only: 'Module Réservation Seul',
      };
      const addonLabel = labelMap[addon.addon_code] || addon.addon_code;

      summary.notifications_sent += await notifyUsersDedup(supabaseAdmin, {
        userIds: adminIds,
        tenantId: tenant.id,
        titre: `Brique expirée : ${addonLabel}`,
        message: `Votre brique « ${addonLabel} » est arrivée à échéance. Renouvelez votre campagne ou passez au Pack Pro pour rester mis en avant.`,
        type: 'warning',
        targetUrl: '/admin/settings?tab=abonnement',
        dedupKey: `vclow_addon_exp_admin_${tenant.id}_${addon.addon_code}_${validToDate.toISOString().slice(0, 10)}`,
      });
      summary.notifications_sent += await notifyUsersDedup(supabaseAdmin, {
        userIds: superAdminIds,
        tenantId: tenant.id,
        titre: `Expiration brique ${addonLabel} — ${tenant.nom}`,
        message: `La brique « ${addonLabel} » de « ${tenant.nom} » a expiré automatiquement.`,
        type: 'info',
        targetUrl: '/super-admin/tenants',
        dedupKey: `vclow_addon_exp_sa_${tenant.id}_${addon.addon_code}_${validToDate.toISOString().slice(0, 10)}`,
      });
      summary.details.push({ tenant_id: tenant.id, tenant_nom: tenant.nom, event: 'addon_expired', addon_code: addon.addon_code });
    }

    // ── 3. Retrait Landing Page & verrouillage couplage gratuit 20j/30j ──────
    const remainingActiveAddons = (addons || []).filter((a) => {
      if (String(a.statut || '').toLowerCase() !== 'active') return false;
      if (!a.valid_to) return true;
      return new Date(a.valid_to).getTime() > now.getTime();
    });

    const hasActive20PlusCampaign = remainingActiveAddons.some(
      (a) =>
        (a.addon_code === 'landing_featured' || a.addon_code === 'sponsoring_meta') &&
        Number(a.duration_days || 0) >= 20
    );

    if (!hasActive20PlusCampaign) {
      const coupledBookingsToLock = remainingActiveAddons.filter(
        (a) => a.addon_code === 'booking_only' && (a.is_auto_coupled || a.booking_billing_model === 'coupled_free')
      );
      for (const cb of coupledBookingsToLock) {
        summary.coupled_bookings_locked += 1;
        try {
          if (cb.id && /^[0-9a-f-]{36}$/i.test(String(cb.id))) {
            await supabaseAdmin
              .from('etablissement_addons')
              .update({ statut: 'expired', updated_at: nowIso })
              .eq('id', cb.id);
          }
        } catch (_) {}
        for (const sa of updatedSettingsAddons) {
          if (sa.addon_code === 'booking_only' && (sa.is_auto_coupled || sa.booking_billing_model === 'coupled_free')) {
            sa.statut = 'expired';
            sa.updated_at = nowIso;
            settingsMutated = true;
          }
        }
        tenantPatch.booking_billing_model = 'none';
        summary.details.push({ tenant_id: tenant.id, tenant_nom: tenant.nom, event: 'coupled_booking_locked' });
      }
    }

    const postEnt = evaluateEntitlementsFromData(
      { ...tenant, ...tenantPatch },
      subscription ? { ...subscription, statut: tenantPatch.subscription_status || subscription.statut } : null,
      remainingActiveAddons.filter((a) => !(a.addon_code === 'booking_only' && !hasActive20PlusCampaign && (a.is_auto_coupled || a.booking_billing_model === 'coupled_free'))),
      now
    );

    if (
      (expiredLanding || (tenant.featured_until && new Date(tenant.featured_until) <= now)) &&
      !postEnt.is_featured_landing
    ) {
      tenantPatch.featured_until = null;
      summary.featured_removed += 1;
    }

    if (settingsMutated) {
      curSettings.vclow_addons = updatedSettingsAddons;
      tenantPatch.settings = curSettings;
    }

    if (Object.keys(tenantPatch).length > 0) {
      tenantPatch.updated_at = nowIso;
      const { error: uErr } = await supabaseAdmin.from('tenants').update(tenantPatch).eq('id', tenant.id);
      if (uErr && isMissingSchemaError(uErr) && tenantPatch.settings) {
        await supabaseAdmin
          .from('tenants')
          .update({ settings: tenantPatch.settings, updated_at: nowIso })
          .eq('id', tenant.id);
      }
    }
  }

  return summary;
}

function startVcLowExpirationsCron(supabaseAdmin) {
  // Exécution quotidienne à 06h00
  cron.schedule('0 6 * * *', async () => {
    try {
      const report = await runVcLowExpirationsSweep(supabaseAdmin);
      console.log(
        `✅ [CRON VC LOW] Expirations vérifiées : ${report.scanned_tenants} établissements, ` +
        `${report.trials_expired} essais expirés, ${report.addons_expired} briques expirées.`
      );
    } catch (err) {
      console.error('❌ [CRON VC LOW]', err.message);
    }
  });
}

module.exports = {
  runVcLowExpirationsSweep,
  startVcLowExpirationsCron,
};
