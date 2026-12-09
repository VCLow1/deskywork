// services/api/superAdmin.js — Super Admin API (Tenants + Offres VC LOW + Devis/Factures + Users + Audit)
import { apiFetch, API_URL, getAuthHeaders } from './_core';

export const superAdminApi = {
  getStats: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/stats${qs ? `?${qs}` : ''}`);
  },

  getReport: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/report${qs ? `?${qs}` : ''}`);
  },

  // Tenants
  getTenants: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/tenants?${qs}`);
  },
  getTenant: (id) => apiFetch(`/api/super-admin/tenants/${id}`),
  createTenant: (data) =>
    apiFetch('/api/super-admin/tenants', { method: 'POST', body: JSON.stringify(data) }),
  updateTenant: (id, data) =>
    apiFetch(`/api/super-admin/tenants/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateTenantPlan: (id, data) =>
    apiFetch(`/api/super-admin/tenants/${id}/plan`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTenant: (id) =>
    apiFetch(`/api/super-admin/tenants/${id}`, { method: 'DELETE' }),
  onboardTenant: (id, data) =>
    apiFetch(`/api/super-admin/tenants/${id}/onboard`, { method: 'POST', body: JSON.stringify(data) }),

  // Devis & Factures Éditeur VC LOW + Cron expirations
  getVcLowQuotes: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/vclow-quotes${qs ? `?${qs}` : ''}`, { noCache: true });
  },
  createVcLowQuote: (data) =>
    apiFetch('/api/super-admin/vclow-quotes', { method: 'POST', body: JSON.stringify(data) }),
  updateVcLowQuote: (id, data) =>
    apiFetch(`/api/super-admin/vclow-quotes/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  downloadVcLowQuotePdf: async (id, filename = 'VC-LOW-Document.pdf') => {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_URL}/api/super-admin/vclow-quotes/${encodeURIComponent(id)}/pdf`, { headers });
    if (!res.ok) throw new Error('Impossible de télécharger le PDF VC LOW.');
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
  },
  runVcLowExpirations: (tenantId = null) =>
    apiFetch('/api/super-admin/cron/vclow-expirations', {
      method: 'POST',
      body: JSON.stringify(tenantId ? { tenant_id: tenantId } : {}),
    }),

  // Audit
  getAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/audit?${qs}`);
  },

  // Utilisateurs
  getUsers: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/users?${qs}`);
  },
  updateUser: (id, data) =>
    apiFetch(`/api/super-admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  verifyUserEmail: (id) =>
    apiFetch(`/api/super-admin/users/${id}/verify-email`, { method: 'POST' }),
  deleteUser: (id) =>
    apiFetch(`/api/super-admin/users/${id}`, { method: 'DELETE' }),
  getRolesSummary: () => apiFetch('/api/super-admin/users/roles-summary'),
  getContacts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/contacts?${qs}`);
  },
  updateContact: (id, statut) =>
    apiFetch(`/api/super-admin/contacts/${id}`, { method: 'PATCH', body: JSON.stringify({ statut }) }),

  // ── Supervision cross-tenant ──────────────────────────────────────────────

  // Réservations de tous les coworkings
  getAllReservations: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/reservations?${qs}`);
  },
  cancelReservation: (id, motif = '') =>
    apiFetch(`/api/super-admin/reservations/${id}/cancel`, { method: 'POST', body: JSON.stringify({ motif }) }),

  // Paiements membres de tous les coworkings
  getAllPayments: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/payments?${qs}`);
  },

  // Formations de tous les coworkings
  getAllFormations: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/formations?${qs}`);
  },
  cancelFormation: (id) =>
    apiFetch(`/api/super-admin/formations/${id}/cancel`, { method: 'POST' }),

  // Espaces de tous les coworkings
  getAllEspaces: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch(`/api/super-admin/espaces?${qs}`);
  },
  toggleEspace: (id, actif) =>
    apiFetch(`/api/super-admin/espaces/${id}`, { method: 'PATCH', body: JSON.stringify({ actif }) }),
};

