import React, { useState } from 'react';
import { supabase } from '../../db/supabase.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

export default function AuthPanel({ onAuth }) {
  const { C: d } = useTheme();
  const [mode, setMode]       = useState('signin');
  const [email, setEmail]     = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]     = useState('');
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

  const inputStyle = {
    width: '100%', boxSizing: 'border-box',
    padding: '10px 12px',
    background: d.inputBg,
    border: `1px solid ${d.inputBorder}`,
    borderRadius: t.radius.md,
    fontSize: t.fontSize.base,
    color: d.text,
    outline: 'none',
  };

  return React.createElement('div', {
    style: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: d.bg, fontFamily: t.fontFamily, padding: t.space.lg, boxSizing: 'border-box' },
  },
    React.createElement('div', {
      // 380px on comfortable screens, but never wider than the viewport
      // itself — a bare fixed width overflows anything narrower than 380px.
      style: { background: d.surface, borderRadius: t.radius.lg, padding: t.space.xxl, boxShadow: t.shadow.xl, width: '380px', maxWidth: '100%', boxSizing: 'border-box', border: `1px solid ${d.border}` },
    },
      React.createElement('div', { style: { textAlign: 'center', marginBottom: t.space.xl } },
        React.createElement('h1', { style: { margin: '0 0 4px', fontSize: t.fontSize.xxl, fontWeight: t.fontWeight.bold, color: d.accent } }, 'SD Studio'),
        React.createElement('p', { style: { margin: 0, fontSize: t.fontSize.sm, color: d.textMuted } },
          mode === 'signin' ? 'Sign in to your account' : 'Create your account'),
      ),
      React.createElement('form', { onSubmit: handleSubmit },
        React.createElement('div', { style: { marginBottom: t.space.md } },
          React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Email'),
          React.createElement('input', { type: 'email', value: email, onChange: e => setEmail(e.target.value), required: true, style: inputStyle }),
        ),
        React.createElement('div', { style: { marginBottom: t.space.lg } },
          React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Password'),
          React.createElement('input', { type: 'password', value: password, onChange: e => setPassword(e.target.value), required: true, style: inputStyle }),
        ),
        error && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.sm, marginBottom: t.space.md } }, error),
        React.createElement('button', {
          type: 'submit', disabled: loading,
          style: {
            width: '100%', padding: '11px',
            background: d.accent, color: d.accentText,
            border: 'none', borderRadius: t.radius.md,
            fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold,
            cursor: loading ? 'default' : 'pointer', letterSpacing: '0.02em',
          },
        }, loading ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'),
      ),
      React.createElement('p', { style: { textAlign: 'center', marginTop: t.space.lg, fontSize: t.fontSize.sm, color: d.textMuted } },
        mode === 'signin' ? "Don't have an account? " : 'Already have an account? ',
        React.createElement('a', {
          href: '#', style: { color: d.accent, textDecoration: 'none', fontWeight: t.fontWeight.medium },
          onClick: e => { e.preventDefault(); setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); },
        }, mode === 'signin' ? 'Sign up' : 'Sign in'),
      ),
    ),
  );
}
