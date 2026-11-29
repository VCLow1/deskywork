// routes/formations.routes.js — Routes Formations & Catalogue
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/authenticate');
const { requireRoles } = require('../middleware/requireRoles');
const { requireTenantModule } = require('../middleware/requireTenantModule');
const ctrl = require('../controllers/formationsController');

// Routes catalogue et détails formations (verrouillé 403 pour Admin/Staff en mode Premium Sur Devis)
router.get('/formations', authenticate, requireTenantModule('formations'), ctrl.listFormations);
router.get('/formations/:id', authenticate, requireTenantModule('formations'), ctrl.getFormation);

// Actions d'écriture (Formateur / Admin)
router.post('/formations', authenticate, requireRoles('formateur'), ctrl.createFormation);
router.patch('/formations/:id', authenticate, requireTenantModule('formations'), ctrl.updateFormation);
router.delete('/formations/:id', authenticate, requireTenantModule('formations'), ctrl.deleteFormation);

module.exports = router;
