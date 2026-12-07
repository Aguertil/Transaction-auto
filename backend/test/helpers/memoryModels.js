/**
 * Remplace les accès MongoDB des modèles Dossier, Document et User par un
 * stockage en mémoire, pour les tests et le serveur de démonstration local.
 */
import mongoose from 'mongoose';
import Dossier from '../../src/models/Dossier.js';
import Document from '../../src/models/Document.js';
import User from '../../src/models/User.js';

const get = (doc, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), doc);
const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => {
  const val = get(doc, k);
  if (v && typeof v === 'object' && !(v instanceof mongoose.Types.ObjectId)) {
    if (v.$in) return v.$in.includes(val);
    if (v.$ne) return val !== v.$ne;
    if (v.$gte) return val != null && new Date(val) >= v.$gte;
  }
  return String(val) === String(v);
});

export function installMemoryModels(users = []) {
  const store = new Map();
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  User.findById = async (id) => userMap.get(String(id)) || null;
  Dossier.prototype.save = async function save() {
    if (!this.createdAt) this.createdAt = new Date();
    this.updatedAt = new Date();
    store.set(String(this._id), this.toObject());
    return this;
  };
  Dossier.prototype.deleteOne = async function deleteOne() { store.delete(String(this._id)); };
  Dossier.findOne = async (filter) => {
    const found = [...store.values()].find((d) => matches(d, filter));
    return found ? Dossier.hydrate(found) : null;
  };
  Dossier.countDocuments = async (filter) => [...store.values()].filter((d) => matches(d, filter)).length;
  Dossier.find = (filter) => {
    const rows = [...store.values()].filter((d) => matches(d, filter))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((d) => Dossier.hydrate(d));
    const q = { sort: () => q, limit: () => q, select: () => Promise.resolve(rows) };
    return q;
  };
  Dossier.aggregate = async ([{ $match }]) => {
    const counts = {};
    for (const d of store.values()) if (matches(d, $match)) counts[d.statut] = (counts[d.statut] || 0) + 1;
    return Object.entries(counts).map(([_id, n]) => ({ _id, n }));
  };
  Document.insertMany = async () => [];
  Document.create = async () => ({});
  return { store };
}
