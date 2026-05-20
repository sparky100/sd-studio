import React, { useState } from 'react';
import { supabase } from '../../db/supabase.js';
import t from '../shared/tokens.js';

export default function AuthPanel({ onAuth }) {
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: authError } = mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
      if (authError) { setError(authError.message); return; }
      if (data.session) onAuth(data.session);
      else if (mode === 'signup') setError('Check your email to confirm your account.');
    } finally {
      setLoading(false);
    }
  }

  return React.createElement('div', {
    style: {
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: t.surface.background, fontFamily: t.fontFamily,
    },
  },
    React.createElement('div', {
      style: {
        background: t.surface.panel, borderRadius: t.radius.lg, padding: t.space.xxl,
        boxShadow: t.shadow.lg, width: '360px',
      },
    },
      React.createElement('h1', { style: { margin: '0 0 8px', fontSize: t.fontSize.xxl, fontWeight: t.fontWeight.bold, color: t.navy } }, 'SD Studio'),
      React.createElement('p', { style: { margin: '0 0 24px', color: '#777', fontSize: t.fontSize.sm } },
        mode === 'signin' ? 'Sign in to continue' : 'Create your account'),
      React.createElement('form', { onSubmit: handleSubmit },
        React.createElement('label', { style: { display: 'block', marginBottom: t.space.lg } },
          React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Email'),
          React.createElement('input', {
            type: 'email', value: email, onChange: e => setEmail(e.target.value), required: true,
            style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
          }),
        ),
        React.createElement('label', { style: { display: 'block', marginBottom: t.space.lg } },
          React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Password'),
          React.createElement('input', {
            type: 'password', value: password, onChange: e => setPassword(e.target.value), required: true,
            style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
          }),
        ),
        error && React.createElement('p', { style: { color: t.danger, fontSize: t.fontSize.sm, marginBottom: t.space.md } }, error),
        React.createElement('button', {
          type: 'submit', disabled: loading,
          style: {
            width: '100%', padding: '10px', background: t.navy, color: t.white,
            border: 'none', borderRadius: t.radius.md, fontSize: t.fontSize.base,
            fontWeight: t.fontWeight.semibold, cursor: loading ? 'default' : 'pointer',
          },
        }, loading ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'),
      ),
      React.createElement('p', { style: { textAlign: 'center', marginTop: t.space.lg, fontSize: t.fontSize.sm, color: '#777' } },
        mode === 'signin' ? "Don't have an account? " : 'Already have an account? ',
        React.createElement('a', {
          href: '#', style: { color: t.navy, textDecoration: 'underline' },
          onClick: e => { e.preventDefault(); setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); },
        }, mode === 'signin' ? 'Sign up' : 'Sign in'),
      ),
    ),
  );
}
