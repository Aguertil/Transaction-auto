import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export const STATUTS = [
  { id: 'a-completer', label: 'À compléter', tone: 'warn' },
  { id: 'pret', label: 'Prêt à générer', tone: 'info' },
  { id: 'genere', label: 'Documents générés', tone: 'ok' },
  { id: 'termine', label: 'Vente terminée', tone: 'done' },
  { id: 'archive', label: 'Archivé', tone: 'muted' }
];

export const statutLabel = (id) => STATUTS.find((s) => s.id === id)?.label || id;
export const statutTone = (id) => STATUTS.find((s) => s.id === id)?.tone || 'muted';

export const dossiersApi = {
  list: (statut) => axios.get(`${API_URL}/api/dossiers`, { params: statut ? { statut } : {} }).then((r) => r.data),
  parcours: () => axios.get(`${API_URL}/api/dossiers/parcours`).then((r) => r.data),
  create: (body) => axios.post(`${API_URL}/api/dossiers`, body).then((r) => r.data.dossier),
  get: (id) => axios.get(`${API_URL}/api/dossiers/${id}`).then((r) => r.data.dossier),
  save: (id, body) => axios.put(`${API_URL}/api/dossiers/${id}`, body).then((r) => r.data.dossier),
  setStatut: (id, statut) => axios.post(`${API_URL}/api/dossiers/${id}/statut`, { statut }).then((r) => r.data.dossier),
  duplicate: (id) => axios.post(`${API_URL}/api/dossiers/${id}/dupliquer`).then((r) => r.data.dossier),
  remove: (id) => axios.delete(`${API_URL}/api/dossiers/${id}`).then((r) => r.data),
  generate: (id, body) => axios.post(`${API_URL}/api/dossiers/${id}/generate`, body, { responseType: 'blob' })
};

export function downloadBlob(data, fileName) {
  const url = window.URL.createObjectURL(new Blob([data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export function formatDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
