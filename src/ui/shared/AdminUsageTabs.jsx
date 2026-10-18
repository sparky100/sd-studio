import { useEffect, useMemo, useState } from 'react';
import { getAdminAppUsage, getSignupCounts, sendTestSignupEmail } from '../../db/models.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Admin → Users and Admin → Usage. Read-only: who has signed up, when they
// were last active, and how much they use Loop (and the sibling apps on this
// shared project). Promoting, suspending and plans stay in Flow's admin panel
// (ADR-012). Data comes from get_admin_app_usage() and get_signup_counts(),
// both admin-only.

export const NOTIFY_EMAIL = 'support@simmodlr.app';
const DAY = 86_400_000;

export function timeAgo(iso, now = Date.now()) {
  if (!iso) return '—';
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return '—';
  if (diff < 3_600_000) return 'just now';
  if (diff < DAY) return `${Math.floor(diff / 3_600_000)}h ago`;
  const days = Math.floor(diff / DAY);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const within = (iso, days, now) => !!iso && now - new Date(iso).getTime() <= days * DAY;

export function usageSummary(users, now = Date.now()) {
  const loopUsers = users.filter(u => u.loopModels > 0 || u.loopRuns > 0);
  return {
    total: users.length,
    new30: users.filter(u => within(u.signupAt, 30, now)).length,
    active7: users.filter(u => within(u.lastActiveAt, 7, now)).length,
    active30: users.filter(u => within(u.lastActiveAt, 30, now)).length,
    loopUsers: loopUsers.length,
    loopModels: users.reduce((n, u) => n + u.loopModels, 0),
    loopRuns30d: users.reduce((n, u) => n + u.loopRuns30d, 0),
    flowModels: users.reduce((n, u) => n + u.flowModels, 0),
    lensProjects: users.reduce((n, u) => n + u.lensProjects, 0),
  };
}

// The last `days` days, oldest first, with zero for days nobody signed up.
export function signupSeries(counts, days = 30, now = Date.now()) {
  const byDay = Object.fromEntries((counts || []).map(c => [String(c.day).slice(0, 10), c.count]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(now - (days - 1 - i) * DAY).toISOString().slice(0, 10);
    return { day, count: byDay[day] || 0 };
  });
}

function useAdminUsage() {
  const [state, setState] = useState({ loading: true, users: [], signups: [], error: null });
  useEffect(() => {
    let live = true;
    Promise.all([getAdminAppUsage(), getSignupCounts(30)]).then(([u, s]) => {
      if (!live) return;
      setState({ loading: false, users: u.data, signups: s.data, error: u.error?.message || s.error?.message || null });
    });
    return () => { live = false; };
  }, []);
  return state;
}

function Status({ loading, error, d }) {
  if (loading) return <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>Loading…</p>;
  if (error) return <p role="alert" style={{ color: d.danger, fontSize: t.fontSize.sm }}>Couldn’t load users: {error}</p>;
  return null;
}

const COLUMNS = [
  { key: 'email', label: 'Email', get: u => u.email.toLowerCase() },
  { key: 'signupAt', label: 'Signed up', get: u => u.signupAt || '' },
  { key: 'lastActiveAt', label: 'Last active', get: u => u.lastActiveAt || '' },
  { key: 'loopModels', label: 'Loop models', get: u => u.loopModels, num: true },
  { key: 'loopRuns30d', label: 'Loop runs (30d)', get: u => u.loopRuns30d, num: true },
  { key: 'other', label: 'Other apps', get: u => u.flowModels + u.lensProjects, num: true },
];

export function UsersTab() {
  const { C: d } = useTheme();
  const { loading, users, error } = useAdminUsage();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ key: 'signupAt', dir: -1 });
  const [test, setTest] = useState(null); // null | 'sending' | { ok, message }

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const col = COLUMNS.find(c => c.key === sort.key);
    return users
      .filter(u => !q || u.email.toLowerCase().includes(q))
      .sort((a, b) => { const x = col.get(a), y = col.get(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [users, search, sort]);

  async function sendTest() {
    setTest('sending');
    const r = await sendTestSignupEmail();
    setTest(r.ok
      ? { ok: true, message: `Test email sent to ${r.to}. If it hasn’t arrived in a few minutes, check spam, then the Resend dashboard.` }
      : { ok: false, message: `Couldn’t send the test email: ${r.error}` });
  }

  const cell = { padding: '6px 8px', borderBottom: `1px solid ${d.border}`, fontSize: t.fontSize.xs, color: d.text, whiteSpace: 'nowrap' };
  const head = { ...cell, color: d.textMuted, fontWeight: t.fontWeight.semibold, cursor: 'pointer', userSelect: 'none', background: 'none', border: 'none', borderBottom: `1px solid ${d.border}`, textAlign: 'left', fontFamily: 'inherit' };
  const chip = { display: 'inline-block', marginRight: 4, padding: '0 6px', borderRadius: t.radius.full, border: `1px solid ${d.border}`, color: d.textMuted };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.md }}>
      <div style={{ padding: t.space.md, border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surfaceAlt, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm }}>
        <div style={{ flex: '1 1 260px', fontSize: t.fontSize.sm, color: d.text }}>
          New sign-ups to any simmodlr app are emailed to <b>{NOTIFY_EMAIL}</b>.
        </div>
        <button type="button" onClick={sendTest} disabled={test === 'sending'}
          style={{ padding: '6px 12px', border: `1px solid ${d.accent}`, borderRadius: t.radius.md, background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold }}>
          {test === 'sending' ? 'Sending…' : 'Send test email'}
        </button>
        {test && test !== 'sending' && (
          <div role="status" style={{ flexBasis: '100%', fontSize: t.fontSize.xs, color: test.ok ? d.success : d.danger }}>{test.message}</div>
        )}
      </div>

      <Status loading={loading} error={error} d={d} />
      {!loading && !error && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm }}>
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter by email…" aria-label="Filter users by email"
              style={{ flex: 1, maxWidth: 260, padding: '6px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, color: d.text, fontSize: t.fontSize.xs }} />
            <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{shown.length === users.length ? `${users.length} users` : `${shown.length} of ${users.length} users`}</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {COLUMNS.map(c => (
                    <th key={c.key} scope="col" style={{ padding: 0, borderBottom: `1px solid ${d.border}` }} aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                      <button type="button" onClick={() => setSort(s => ({ key: c.key, dir: s.key === c.key ? -s.dir : (c.num || c.key !== 'email' ? -1 : 1) }))}
                        style={{ ...head, width: '100%', textAlign: c.num ? 'right' : 'left', borderBottom: 'none' }}>
                        {c.label}{sort.key === c.key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map(u => (
                  <tr key={u.id} style={{ opacity: u.suspended ? 0.55 : 1 }}>
                    <td style={{ ...cell, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }} title={u.email}>
                      {u.email || u.id.slice(0, 8)}
                      {u.role === 'admin' && <span style={{ ...chip, marginLeft: 6, color: d.accent, borderColor: d.accent }}>admin</span>}
                      {u.suspended && <span style={{ ...chip, marginLeft: 6, color: d.warning, borderColor: d.warning }}>suspended</span>}
                    </td>
                    <td style={cell} title={u.signupAt ? new Date(u.signupAt).toLocaleString() : ''}>{timeAgo(u.signupAt)}</td>
                    <td style={cell} title={u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString() : ''}>{timeAgo(u.lastActiveAt)}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{u.loopModels}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{u.loopRuns30d}</td>
                    <td style={{ ...cell, textAlign: 'right', color: d.textMuted }}>
                      {u.flowModels > 0 && <span style={chip}>Flow {u.flowModels}</span>}
                      {u.lensProjects > 0 && <span style={chip}>Lens {u.lensProjects}</span>}
                      {u.flowModels === 0 && u.lensProjects === 0 && '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function UsageTab() {
  const { C: d } = useTheme();
  const { loading, users, signups, error } = useAdminUsage();
  const now = Date.now();
  const s = useMemo(() => usageSummary(users, now), [users]); // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => signupSeries(signups, 30, now), [signups]); // eslint-disable-line react-hooks/exhaustive-deps
  const peak = Math.max(1, ...series.map(x => x.count));
  const loopUsers = useMemo(() => users.filter(u => u.loopModels > 0 || u.loopRuns > 0)
    .sort((a, b) => b.loopRuns30d - a.loopRuns30d || b.loopRuns - a.loopRuns || b.loopModels - a.loopModels), [users]);

  const tiles = [
    ['Users', s.total], ['New (30 days)', s.new30], ['Active (7 days)', s.active7], ['Active (30 days)', s.active30],
    ['Loop users', s.loopUsers], ['Loop models', s.loopModels], ['Loop runs (30 days)', s.loopRuns30d],
  ];
  const label = { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', margin: 0 };
  const cell = { padding: '6px 8px', borderBottom: `1px solid ${d.border}`, fontSize: t.fontSize.xs, color: d.text, whiteSpace: 'nowrap' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.lg }}>
      <Status loading={loading} error={error} d={d} />
      {!loading && !error && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: t.space.sm }}>
            {tiles.map(([name, value]) => (
              <div key={name} style={{ padding: t.space.sm, border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surfaceAlt }}>
                <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{name}</div>
                <div style={{ fontSize: '22px', fontWeight: t.fontWeight.bold, color: d.text }}>{value}</div>
              </div>
            ))}
          </div>
          <p style={{ margin: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>
            Across the apps: {s.loopModels} Loop models, {s.flowModels} Flow models, {s.lensProjects} Lens projects. “Active” means signed in, or created or changed a model or run, in that period.
          </p>

          <section aria-label="Sign-ups in the last 30 days">
            <h4 style={label}>Sign-ups — last 30 days ({series.reduce((n, x) => n + x.count, 0)})</h4>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 80, marginTop: t.space.sm, borderBottom: `1px solid ${d.border}` }}>
              {series.map(x => (
                <div key={x.day} title={`${x.day}: ${x.count}`} style={{ flex: 1, height: `${(x.count / peak) * 100}%`, minHeight: x.count ? 3 : 0, background: d.accent, borderRadius: '2px 2px 0 0' }} />
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: d.textMuted, marginTop: 2 }}>
              <span>{series[0]?.day}</span><span>today</span>
            </div>
          </section>

          <section aria-label="Loop activity by user">
            <h4 style={label}>Loop activity by user</h4>
            {loopUsers.length === 0
              ? <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>Nobody has created a Loop model yet.</p>
              : (
                <div style={{ overflowX: 'auto', marginTop: t.space.sm }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>{['Email', 'Models', 'Runs (30d)', 'All runs', 'Last used Loop'].map((h, i) => (
                        <th key={h} scope="col" style={{ ...cell, color: d.textMuted, textAlign: i === 0 || i === 4 ? 'left' : 'right' }}>{h}</th>
                      ))}</tr>
                    </thead>
                    <tbody>
                      {loopUsers.map(u => (
                        <tr key={u.id}>
                          <td style={{ ...cell, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email}</td>
                          <td style={{ ...cell, textAlign: 'right' }}>{u.loopModels}</td>
                          <td style={{ ...cell, textAlign: 'right' }}>{u.loopRuns30d}</td>
                          <td style={{ ...cell, textAlign: 'right' }}>{u.loopRuns}</td>
                          <td style={cell}>{timeAgo(u.loopLastActiveAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </section>
        </>
      )}
    </div>
  );
}
