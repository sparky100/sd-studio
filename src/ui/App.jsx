import React, { useState, useEffect } from 'react';
import { supabase } from '../db/supabase.js';
import { getProfile } from '../db/models.js';
import AuthPanel from './auth/AuthPanel.jsx';
import ModelLibrary from './library/ModelLibrary.jsx';
import ModelDetail from './ModelDetail.jsx';
import SharedRunView from './shared/SharedRunView.jsx';
import { useTheme } from './shared/ThemeContext.jsx';
import '@xyflow/react/dist/style.css';

export default function App() {
  const { C, FONT } = useTheme();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentView, setCurrentView] = useState('library');
  const [currentModelId, setCurrentModelId] = useState(null);
  const [initialAuthoringMode, setInitialAuthoringMode] = useState(null);

  // Handle /shared/run/[runId] route — no auth required
  const path = window.location.pathname;
  const sharedMatch = path.match(/^\/shared\/run\/([^/]+)$/);
  if (sharedMatch) {
    return React.createElement(SharedRunView, { runId: sharedMatch[1] });
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Platform role (admin gates the Admin panel button only — see
  // docs/decisions/ADR-012-platform-roles-and-feedback.md). Re-fetched
  // whenever the session's user changes, not just once at mount.
  useEffect(() => {
    if (!session?.user?.id) { setIsAdmin(false); return; }
    getProfile(session.user.id).then(({ isAdmin }) => setIsAdmin(isAdmin));
  }, [session?.user?.id]);

  if (loading) {
    return React.createElement('div', {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100dvh', fontFamily: FONT, color: C.textMuted, background: C.bg }
    }, 'Loading…');
  }

  if (!session) {
    return React.createElement(AuthPanel, { onAuth: setSession });
  }

  if (currentView === 'model' && currentModelId) {
    return React.createElement(ModelDetail, {
      modelId: currentModelId,
      userId: session.user.id,
      userEmail: session.user.email,
      isAdmin,
      initialAuthoringMode,
      onSignOut: () => supabase.auth.signOut(),
      onBackToLibrary: () => { setCurrentView('library'); setCurrentModelId(null); setInitialAuthoringMode(null); },
    });
  }

  return React.createElement(ModelLibrary, {
    userId: session.user.id,
    userEmail: session.user.email,
    isAdmin,
    onOpenModel: (id, authoringMode) => { setCurrentModelId(id); setInitialAuthoringMode(authoringMode || null); setCurrentView('model'); },
    onSignOut: () => supabase.auth.signOut(),
  });
}
