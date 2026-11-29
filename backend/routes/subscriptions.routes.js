// routes/subscriptions.routes.js — Routes Abonnements Membres
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/authenticate');
const { requireRoles } = require('../middleware/requireRoles');
const { requirePermission } = require('../middleware/requirePermission');
const { requireTenantModule } = require('../middleware/requireTenantModule');
const ctrl = require('../controllers/subscriptionsController');

// Routes membre
router.get('/subscriptions/me', authenticate, ctrl.getMySubscriptions);
router.get('/subscriptions/me/active', authenticate, ctrl.getMyActiveSubscription);
router.post('/subscriptions/self', authenticate, ctrl.subscribeSelf);
router.post('/subscriptions/:id/cancel-request', authenticate, ctrl.cancelMySubscriptionRequest);
router.post('/subscriptions/:id/resiliate', authenticate, ctrl.resiliateMySubscription);

// Routes administration (verrouillées 403 en mode Premium Sur Devis)
router.post('/subscriptions', authenticate, requireRoles('super_admin', 'admin', 'staff'), requireTenantModule('abonnements'), ctrl.createSubscription);
router.post('/subscriptions/:id/approve-payment', authenticate, requirePermission('paiements_encaissement'), requireTenantModule('abonnements'), ctrl.approveSubscriptionPayment);
router.post('/subscriptions/:id/reject-request', authenticate, requireRoles('super_admin', 'admin', 'staff'), requireTenantModule('abonnements'), ctrl.rejectSubscriptionRequest);
router.patch('/subscriptions/:id', authenticate, requireRoles('super_admin', 'admin', 'staff'), requireTenantModule('abonnements'), ctrl.updateSubscription);
router.post('/subscriptions/:id/archive', authenticate, requirePermission('archivage_fusion_membres'), requireTenantModule('abonnements'), ctrl.archiveSubscription);
router.post('/subscriptions/:id/restore', authenticate, requirePermission('archivage_fusion_membres'), requireTenantModule('abonnements'), ctrl.restoreSubscription);
router.get('/subscriptions/:id/consumptions', authenticate, requireRoles('super_admin', 'admin', 'staff'), requireTenantModule('abonnements'), ctrl.getSubscriptionConsumptions);
router.get('/subscriptions', authenticate, requireRoles('super_admin', 'admin', 'staff'), requireTenantModule('abonnements'), ctrl.listSubscriptions);

module.exports = router;
