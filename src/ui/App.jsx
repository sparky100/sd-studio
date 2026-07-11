import React, { useState, useEffect } from 'react';
import { supabase } from '../db/supabase.js';
import AuthPanel from './auth/AuthPanel.jsx';
import ModelLibrary from './library/ModelLibrary.jsx';
import ModelDetail from './ModelDetail.jsx';
import SharedRunView from './shared/SharedRunView.jsx';
import '@xyflow/react/dist/style.css';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentView, setCurrentView] = useState('library');
  const [currentModelId, setCurrentModelId] = useState(null);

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

  if (loading) {
    return React.createElement('div', {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'Inter, sans-serif', color: '#555' }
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
      onSignOut: () => supabase.auth.signOut(),
      onBackToLibrary: () => { setCurrentView('library'); setCurrentModelId(null); },
    });
  }

  return React.createElement(ModelLibrary, {
    userId: session.user.id,
    userEmail: session.user.email,
    onOpenModel: (id) => { setCurrentModelId(id); setCurrentView('model'); },
    onSignOut: () => supabase.auth.signOut(),
  });
}
