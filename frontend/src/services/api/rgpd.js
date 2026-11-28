// services/api/rgpd.js — RGPD (Module L — LOT 3 RM-35 & RT-04)
import { apiFetch, getAuthHeaders, API_URL } from './_core';

export const rgpdApi = {
  submitRequest: (payload) =>
    apiFetch('/api/rgpd/request', { method: 'POST', body: JSON.stringify(payload) }),
  getMyRequests: () => apiFetch('/api/rgpd/my-requests'),
  exportData: async (format = 'json') => {
    const fmt = format === 'zip' ? 'zip' : 'json';
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_URL}/api/rgpd/export?format=${fmt}`, {
      headers: { ...headers },
    });
    if (!res.ok) {
      let errMsg = "Impossible d'exporter vos données personnelles.";
      try {
        const j = await res.json();
        if (j?.error) errMsg = j.error;
      } catch (_) {}
      throw new Error(errMsg);
    }
    const blob = await res.blob();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deskywork-donnees-personnelles-${dateStamp}.${fmt}`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
    return { format: fmt, size: blob.size };
  },
  updateMarketing: (payload) =>
    apiFetch('/api/members/me/marketing', { method: 'PATCH', body: JSON.stringify(payload) }),
  getAdminRequests: () => apiFetch('/api/admin/rgpd'),
  anonymizeRequest: (id, payload = {}) =>
    apiFetch(`/api/admin/rgpd/${id}/anonymize`, { method: 'POST', body: JSON.stringify(payload) }),
  processRequest: (id, payload) =>
    apiFetch(`/api/admin/rgpd/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
};
