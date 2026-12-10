import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: function() {
      return !this.googleId; // Requis seulement si pas d'authentification Google
    }
  },
  nom: {
    type: String,
    trim: true
  },
  prenom: {
    type: String,
    trim: true
  },
  role: {
    type: String,
    enum: ['gratuit', 'premium', 'admin'],
    default: 'gratuit'
  },
  // Type de compte : particulier ou professionnel (garage, auto-école, etc.)
  accountType: {
    type: String,
    enum: ['particulier', 'pro'],
    default: 'particulier'
  },
  // Infos société (si accountType === 'pro')
  societe: {
    raisonSociale: { type: String, trim: true },
    siret: { type: String, trim: true },
    adresse: { type: String, trim: true },
    codePostal: { type: String, trim: true },
    ville: { type: String, trim: true },
    telephone: { type: String, trim: true }
  },
  googleId: {
    type: String,
    sparse: true,
    unique: true
  },
  googleEmail: {
    type: String
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastLogin: {
    type: Date
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  subscriptionExpiresAt: {
    type: Date // Pour les comptes premium avec expiration
  },
  stripeCustomerId: {
    type: String,
    sparse: true,
    trim: true
  },
  stripeSubscriptionId: {
    type: String,
    sparse: true,
    trim: true
  },
  stripeSubscriptionStatus: {
    type: String,
    trim: true
  },
  // Séquence d'e-mails d'accueil (services/sequenceEmails.js)
  emails: {
    sequence: [{
      _id: false,
      etape: String,
      variante: String,
      at: Date
    }],
    desabonne: { type: Boolean, default: false },
    desabonneAt: Date
  }
});

// Hash du mot de passe avant sauvegarde
userSchema.pre('save', async function() {
  if (!this.isModified('password') || !this.password) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Méthode pour comparer les mots de passe
userSchema.methods.comparePassword = async function(candidatePassword) {
  if (!this.password) return false;
  return await bcrypt.compare(candidatePassword, this.password);
};

// Accès documents : tout compte connecté (paiement entre parenthèses pour l’instant)
userSchema.methods.hasPremiumAccess = function() {
  return true;
};

// Méthode pour obtenir les infos publiques (sans mot de passe)
userSchema.methods.toPublicJSON = function() {
  const user = this.toObject();
  delete user.password;
  return user;
};

const User = mongoose.model('User', userSchema);

export default User;

