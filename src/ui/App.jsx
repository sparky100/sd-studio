import React, { useState, useEffect } from 'react';
import { supabase } from '../db/supabase.js';
import { getProfile } from '../db/models.js';
import AuthPanel from './auth/AuthPanel.jsx';
import ModelLibrary from './library/ModelLibrary.jsx';
import ModelDetail from './ModelDetail.jsx';
import { useTheme } from './shared/ThemeContext.jsx';
import '@xyflow/react/dist/style.css';

export default function App() {
  const { C, FONT } = useTheme();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileName, setProfileName] = useState(null);
  const [currentView, setCurrentView] = useState('library');
  const [currentModelId, setCurrentModelId] = useState(null);
  const [initialAuthoringMode, setInitialAuthoringMode] = useState(null);
  const [initialModelView, setInitialModelView] = useState(null);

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
  // whenever the session's user changes, not just once at mount. Also picks
  // up the user's display name from the shared `profiles` table (see
  // getProfile in src/db/models.js) so the top bar shows their name instead
  // of a derivation from the email address.
  useEffect(() => {
    if (!session?.user?.id) { setIsAdmin(false); setProfileName(null); return; }
    getProfile(session.user.id).then(({ isAdmin, displayName }) => {
      setIsAdmin(isAdmin);
      setProfileName(displayName);
    });
  }, [session?.user?.id]);

  // Resolve the display name: shared profiles columns first, then whatever
  // the sibling DES Studio/Lens apps stored in auth user metadata, then the
  // email fallback handled downstream. Mirrors lens/src/App.jsx's chain.
  const userName = profileName
    || session?.user?.user_metadata?.full_name
    || session?.user?.user_metadata?.name
    || null;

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
      userName,
      isAdmin,
      initialAuthoringMode,
      initialModelView,
      onSignOut: () => supabase.auth.signOut(),
      onBackToLibrary: () => { setCurrentView('library'); setCurrentModelId(null); setInitialAuthoringMode(null); setInitialModelView(null); },
    });
  }

  return React.createElement(ModelLibrary, {
    userId: session.user.id,
    userEmail: session.user.email,
    userName,
    isAdmin,
    onOpenModel: (id, authoringMode, modelView) => { setCurrentModelId(id); setInitialAuthoringMode(authoringMode || null); setInitialModelView(modelView || null); setCurrentView('model'); },
    onSignOut: () => supabase.auth.signOut(),
  });
}
