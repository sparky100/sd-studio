import { useEffect, useRef, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// "Connect your AI app": download and set up the local Loop MCP server
// (mcp/), served by Loop itself from public/downloads/ so users never need
// GitHub. Opened from the Model Library header next to the AI Prompt Pack.

const BASE = import.meta.env?.BASE_URL || '/';

export const MCP_DOWNLOADS = {
  extension: `${BASE}downloads/loop.mcpb`,
  server: `${BASE}downloads/loop-mcp.mjs`,
};

export const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "loop": {
      "command": "node",
      "args": ["/path/to/loop-mcp.mjs"]
    }
  }
}`;

export default function AiAppConnectModal({ onClose }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('a,button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [onClose]);

  const text = { fontSize: t.fontSize.sm, color: d.text, margin: 0, lineHeight: 1.5 };
  const muted = { ...text, color: d.textMuted };
  const step = { ...text, display: 'flex', gap: t.space.sm };
  const num = { color: d.accent, fontWeight: t.fontWeight.bold, minWidth: 14 };
  const sectionTitle = { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', margin: 0 };
  const download = {
    display: 'inline-flex', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    background: d.accent, color: d.accentText, borderRadius: t.radius.md, padding: '7px 14px',
    fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, textDecoration: 'none',
  };
  const secondary = { ...download, background: 'none', color: d.accent, border: `1px solid ${d.accent}` };
  const section = { display: 'flex', flexDirection: 'column', gap: t.space.sm };

  const copySnippet = () => {
    navigator.clipboard?.writeText(MCP_CONFIG_SNIPPET).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  };

  return (
    <div
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="ai-app-connect-heading"
        style={{ fontFamily: t.fontFamily, background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(560px, 100%)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl, overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}` }}>
          <div id="ai-app-connect-heading" style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text }}>Connect your AI app to Loop</div>
          <button type="button" aria-label="Close" onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm }}>✕</button>
        </div>

        <div style={{ padding: t.space.lg, display: 'flex', flexDirection: 'column', gap: t.space.lg, overflowY: 'auto' }}>
          <p style={text}>
            Your AI assistant can build Loop models for you, then check them with Loop&apos;s own validator, run them with Loop&apos;s simulation engine, see which feedback loops drive the behaviour, compare scenarios, test sensitivity and fit them to your data, fixing problems before you see them. Finished models are saved as files; ask the assistant to open one here, or use <b>+ New Model → Import JSON</b>.
          </p>
          <p style={muted}>
            Runs on your computer, in desktop AI apps (not in a web browser). Models are saved in <b>Documents/Loop models</b>.
          </p>

          <section style={section} aria-labelledby="ai-connect-claude">
            <h3 id="ai-connect-claude" style={sectionTitle}>Claude Desktop</h3>
            <div style={step}><span style={num}>1</span><span>Download the Loop extension.</span></div>
            <a href={MCP_DOWNLOADS.extension} download="loop.mcpb" style={download}>↓ Download loop.mcpb</a>
            <div style={step}><span style={num}>2</span><span>Double-click the file (or drag it onto Claude Desktop) and choose <b>Install</b>.</span></div>
            <div style={step}><span style={num}>3</span><span>In a new chat, ask for a model, for example: <i>&ldquo;Build me a Loop model of a town&apos;s reservoir: rain fills it, the town draws about 2,000 m³ a day, and use is restricted below 30% full. Does it run dry in a drought?&rdquo;</i></span></div>
          </section>

          <section style={section} aria-labelledby="ai-connect-other">
            <h3 id="ai-connect-other" style={sectionTitle}>Claude Code, Cursor, VS Code and other MCP apps</h3>
            <div style={step}><span style={num}>1</span><span>Download the Loop server. It needs <a href="https://nodejs.org" target="_blank" rel="noreferrer" style={{ color: d.accent }}>Node.js</a> 20 or later.</span></div>
            <a href={MCP_DOWNLOADS.server} download="loop-mcp.mjs" style={secondary}>↓ Download loop-mcp.mjs</a>
            <div style={step}><span style={num}>2</span><span>Add it to your app&apos;s MCP settings, using the file&apos;s full path:</span></div>
            <pre style={{ margin: 0, padding: t.space.sm, background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, fontSize: 11, overflowX: 'auto' }}>{MCP_CONFIG_SNIPPET}</pre>
            <button type="button" onClick={copySnippet}
              style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontFamily: 'inherit' }}>
              {copied ? 'Copied' : 'Copy settings'}
            </button>
            <p style={muted}>For Claude Code: <code>claude mcp add loop -- node /path/to/loop-mcp.mjs</code></p>
          </section>

          <p style={muted}>
            To work on a model you already have, export it (<b>Access &amp; Sharing → Export JSON</b>) into the models folder and ask about it by name. When the assistant opens it here again, you can update the original model, and the current one is kept in its version history. Prefer to copy and paste instead? The <b>AI Prompt Pack</b> works with any AI chat, without installing anything.
          </p>
        </div>
      </div>
    </div>
  );
}
