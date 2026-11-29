// middleware/requireTenantModule.js — Contrôle d'accès API par offre DESKYWORK - VC LOW
// Retourne HTTP 403 MODULE_LOCKED_BY_PLAN si un établissement en mode Premium Sur Devis
// tente d'accéder à un module réservé aux offres Essentiel / Pro (Membres, Abonnements, Finance, Formations).
const { supabaseAdmin } = require('../config/supabase');
const { resolveTenantEntitlements, MODULE_LABELS } = require('../models/tenantEntitlements');

function requireTenantModule(moduleKey, options = {}) {
  const gatedRoles = Array.isArray(options.roles) ? options.roles : ['admin', 'staff'];

  return async (req, res, next) => {
    try {
      if (!req.profile) {
        return res.status(401).json({ error: 'Authentification requise.' });
      }
      // Le Super Admin conserve toujours un accès total
      if (req.profile.role === 'super_admin') {
        return next();
      }
      // Ne bloque que les rôles back-office concernés (laisse passer member/guest/formateur sur routes partagées)
      if (!gatedRoles.includes(req.profile.role)) {
        return next();
      }

      const tenantId = req.tenantId || req.profile.tenant_id;
      if (!tenantId) return next();

      const entitlements = req.tenantEntitlements || await resolveTenantEntitlements(supabaseAdmin, tenantId);
      req.tenantEntitlements = entitlements;

      if (entitlements.modules?.[moduleKey] === true) {
        return next();
      }

      const label = MODULE_LABELS[moduleKey] || moduleKey;
      const reason = entitlements.subscription_status === 'suspended'
        ? "Votre espace est actuellement suspendu. Contactez l'équipe VC LOW / DeskyWork pour régulariser votre situation."
        : `Le module « ${label} » est verrouillé avec votre offre actuelle (${entitlements.pack_name}). Passez au Pack Essentiel (79,000 DT HT/mois) ou Pro (149,000 DT HT/mois) pour débloquer la gestion complète.`;

      return res.status(403).json({
        error: reason,
        code: 'MODULE_LOCKED_BY_PLAN',
        module: moduleKey,
        module_label: label,
        current_plan: entitlements.plan_code,
        subscription_status: entitlements.subscription_status,
        required_plans: ['essentiel', 'pro'],
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  };
}

module.exports = { requireTenantModule };
