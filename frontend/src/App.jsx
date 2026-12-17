import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Home from './pages/Home';
import Login from './components/Login';
import Register from './components/Register';
import Dashboard from './pages/Dashboard';
import Admin from './pages/Admin';
import GenerateDocuments from './pages/GenerateDocuments';
import AuthCallback from './pages/AuthCallback';
import AuthError from './pages/AuthError';
import BlogIndex from './pages/BlogIndex';
import BlogPost from './pages/BlogPost';
import Cerfa15776Page from './pages/Cerfa15776Page';
import DocumentsPage from './pages/DocumentsPage';
import AnalyticsListener from './components/AnalyticsListener';
import VersionWatcher from './components/VersionWatcher';
import CookieBanner from './components/CookieBanner';
import LegalPage from './pages/LegalPage';
import SeoDocPage from './pages/SeoDocPage';
import NotFound from './pages/NotFound';
import DepotClient from './pages/DepotClient';
import SimulateurCarteGrisePage from './pages/SimulateurCarteGrisePage';
import PhotosAnnoncePage from './pages/PhotosAnnoncePage';
import OffreProPage from './pages/OffreProPage';
import { seoPages } from './content/seoPages';
import { legalPages } from './content/legalPages';
import './index.css';

function AppRoutes() {
  const { user } = useAuth();

  // Pas d'écran « Chargement… » global : les pages publiques s'affichent tout de
  // suite, même si le serveur (offre gratuite Render) se réveille encore.
  // Seules les pages protégées attendent la session (voir ProtectedRoute).

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/cerfa-15776" element={<Cerfa15776Page />} />
      <Route path="/documents-vente-vehicule" element={<DocumentsPage />} />
      <Route path="/simulateur-prix-carte-grise" element={<SimulateurCarteGrisePage />} />
      <Route path="/flouter-plaque-photo-annonce" element={<PhotosAnnoncePage />} />
      <Route path="/offre-pro" element={<OffreProPage />} />
      <Route path="/blog" element={<BlogIndex />} />
      <Route path="/blog/:slug" element={<BlogPost />} />
      <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/dashboard" /> : <Register />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/auth/error" element={<AuthError />} />
      <Route path="/depot/:token" element={<DepotClient />} />
      <Route 
        path="/dashboard" 
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        } 
      />
      <Route 
        path="/generate" 
        element={
          <ProtectedRoute>
            <GenerateDocuments />
          </ProtectedRoute>
        } 
      />
      <Route 
        path="/admin" 
        element={
          <ProtectedRoute requireAdmin={true}>
            <Admin />
          </ProtectedRoute>
        } 
      />
      {seoPages.map((p) => (
        <Route key={p.path} path={p.path} element={<SeoDocPage page={p} />} />
      ))}
      {legalPages.map((p) => (
        <Route key={p.path} path={p.path} element={<LegalPage page={p} />} />
      ))}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

/**
 * Le routeur est fourni par l'appelant :
 * - BrowserRouter dans main.jsx (navigateur)
 * - StaticRouter dans entry-server.jsx (pré-rendu au build)
 */
function App() {
  return (
    <>
      <AnalyticsListener />
      <VersionWatcher />
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
      <CookieBanner />
    </>
  );
}

export default App;
