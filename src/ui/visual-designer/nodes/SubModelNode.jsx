import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { useRef } from 'react';
import { useStore, useReactFlow, Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import { formatNodeValue } from '../../shared/charts/formatValue.js';

const DRAG_THRESHOLD_PX = 3;
const HIDDEN_HANDLE = { opacity: 0, pointerEvents: 'none', width: 1, height: 1, minWidth: 0, minHeight: 0, border: 'none' };
const zoomSelector = s => s.transform[2];

// Edge auto-pan while a group drag is held near (or past) the canvas edge:
// dragging a sub-model toward the screen edge scrolls the viewport the same
// way, so a model bigger than the screen can be traversed in one drag —
// the standard canvas-tool behaviour this drag was missing. Speed scales
// with how deep the pointer is into the edge zone (half the penetration,
// capped), so it starts gently. A zero-size viewport rect (jsdom, or a
// not-yet-laid-out canvas) never pans.
const PAN_ZONE_PX = 48;
const PAN_MAX_SPEED = 14;    // viewport px per tick at full penetration
const PAN_INTERVAL_MS = 24;

export function panVelocity(px, py, rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const v = { x: 0, y: 0 };
  if (px < rect.left + PAN_ZONE_PX) v.x = -Math.min(PAN_MAX_SPEED, (rect.left + PAN_ZONE_PX - px) / 2);
  else if (px > rect.right - PAN_ZONE_PX) v.x = Math.min(PAN_MAX_SPEED, (px - (rect.right - PAN_ZONE_PX)) / 2);
  if (py < rect.top + PAN_ZONE_PX) v.y = -Math.min(PAN_MAX_SPEED, (rect.top + PAN_ZONE_PX - py) / 2);
  else if (py > rect.bottom - PAN_ZONE_PX) v.y = Math.min(PAN_MAX_SPEED, (py - (rect.bottom - PAN_ZONE_PX)) / 2);
  return v;
}

// Moves the whole sub-model by pointer drag, in flow units. Not React Flow's
// own node drag: that would mark the container `nopan` and stop the canvas
// panning anywhere inside a big expanded box. Below the threshold it is a
// plain click (select / rename / collapse still work).
function useGroupDrag(data) {
  const zoom = useStore(zoomSelector);
  const rf = useReactFlow();
  const latest = useRef({ data, zoom, rf });
  latest.current = { data, zoom, rf };
  if (!data.onGroupDragStart) return {};
  return {
    onPointerDown(e) {
      if (e.button !== 0 || e.target.closest('button, input, textarea')) return;
      const canvas = e.currentTarget.closest('.react-flow');
      const x0 = e.clientX, y0 = e.clientY;
      let started = false;
      let px = x0, py = y0;            // latest pointer position
      let panX = 0, panY = 0;          // cumulative auto-pan this drag moved the viewport (screen px)
      let panTimer = null;
      // The offset reported to VisualDesigner: raw screen movement MINUS
      // whatever the auto-pan has already scrolled, because the pan moves
      // the members visually along with the pane — without this
      // compensation the group would slide out from under the pointer the
      // moment the viewport starts scrolling.
      const apply = () => {
        latest.current.data.onGroupDrag((px - x0 - panX) / latest.current.zoom, (py - y0 - panY) / latest.current.zoom);
      };
      const startPanning = () => {
        if (panTimer) return;
        panTimer = window.setInterval(() => {
          if (!started) return;
          const v = panVelocity(px, py, canvas ? canvas.getBoundingClientRect() : null);
          if (!v.x && !v.y) return;
          const vp = latest.current.rf.getViewport();
          panX += v.x; panY += v.y;
          latest.current.rf.setViewport({ x: vp.x + v.x, y: vp.y + v.y, zoom: vp.zoom });
          apply();
        }, PAN_INTERVAL_MS);
      };
      const stopPanning = () => {
        if (panTimer) { window.clearInterval(panTimer); panTimer = null; }
      };
      // Window listeners, not pointer capture: the header is only ~14px tall
      // at low zoom, so the pointer leaves it on the first move, and capture
      // from the start would steal the click from the label/buttons.
      const move = ev => {
        px = ev.clientX; py = ev.clientY;
        const dx = px - x0, dy = py - y0;
        if (!started) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          started = true;
          latest.current.data.onGroupDragStart();
          startPanning();
        }
        apply();
      };
      const end = () => {
        stopPanning();
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (started) latest.current.data.onGroupDragEnd();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    },
  };
}

// A sub-model's container node — a named, colored region that visually
// groups its member stocks/flows/auxiliaries/constants (via
// parentId/extent:'parent', wired up in VisualDesigner.jsx's
// buildGraphFromModel), collapsible to a small labeled box. See
// docs/decisions/ADR-024-sub-models.md — the "Sectors v2" item this
// executes (docs/roadmap-ideas.md) — and draw.io's container-fold
// interaction, which this borrows directly: a −/+ toggle in the corner,
// collapsing shrinks the container to a small box while its members are
// hidden (not deleted), and boundary-crossing edges reroute to this node
// (see ghosts.js's collapse-aware instance resolution).
//
// Renders BEHIND its children while expanded — lower in the nodes array
// (buildGraphFromModel pushes containers before members) gives this the
// correct z-order for free via React Flow's own parent/child convention.
// While collapsed, children are hidden entirely and this is the only
// visible node for the whole sub-model.
export default function SubModelNode({ data, selected }) {
  const { C: d } = useTheme();
  const color = data.color || '#3498DB';
  const collapsed = !!data.collapsed;
  const memberCount = data.memberCount ?? 0;
  const groupDrag = useGroupDrag(data);
  const movable = !!data.onGroupDragStart;
  const menuButton = data.onOpenMenu && (
    <button type="button" className="sd-submodel-menu nopan nodrag"
      aria-label={`Sub-model actions for ${data.name || 'Sub-model'}`} aria-haspopup="menu" aria-expanded={!!data.menuOpen}
      title="Sub-model actions"
      onPointerDown={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation();
        const bounds = event.currentTarget.getBoundingClientRect();
        data.onOpenMenu({ preventDefault() {}, clientX: bounds.right, clientY: bounds.bottom });
      }}
      style={{ position: 'absolute', right: collapsed ? 2 : 26, top: collapsed ? 28 : 0, width: 28, height: 28,
        background: d.surfaceAlt, color: d.text, border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
        padding: 0, cursor: 'pointer', fontSize: 18, zIndex: 2 }}
    >⋯</button>
  );

  function toggle(e) {
    e.stopPropagation();
    data.onToggleCollapsed?.();
  }

  if (collapsed) {
    return (
      <div
        {...groupDrag}
        className={movable ? 'nopan nodrag' : undefined}
        title={`${data.name || 'Sub-model'} — ${memberCount} variable${memberCount === 1 ? '' : 's'}, collapsed${movable ? '. Drag to move it.' : ''}`}
        style={{
          width: '160px', minHeight: '64px', boxSizing: 'border-box',
          borderRadius: t.radius.md, border: `2px solid ${color}`, background: color + '18',
          boxShadow: selected ? `0 0 0 2px ${color}, 0 0 12px ${color}44` : t.shadow.sm,
          padding: '8px 26px 8px 10px', display: 'flex', flexDirection: 'column', gap: '3px',
          position: 'relative', transition: 'box-shadow 0.15s', cursor: movable ? 'grab' : 'default',
          containerType: 'inline-size',
        }}
      >
        {menuButton}
        <button
          onClick={toggle} title="Expand sub-model" aria-label="Expand sub-model" aria-expanded={false}
          style={{
            position: 'absolute', top: '6px', right: '6px', width: '18px', height: '18px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
            color: d.textMuted, fontSize: '12px', lineHeight: 1, cursor: 'pointer', padding: 0,
          }}
        >+</button>
        {/* Edges rerouted to a collapsed container (ADR-024) need a handle
            of each type, or React Flow refuses to draw them (error #008)
            and a collapsed sub-model shows no connections at all. Both
            edge components place their ends from node bounds, never from
            the handle, so these are invisible and never connectable. */}
        <Handle type="target" position={Position.Left} isConnectable={false} style={HIDDEN_HANDLE} />
        <Handle type="source" position={Position.Right} isConnectable={false} style={HIDDEN_HANDLE} />
        <PortPins pins={data.pins} color={color} d={d} />
        <OverviewTitle name={data.name} color={color} d={d} />
        <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.textMuted, textTransform: 'uppercase', opacity: 0.7 }}>SUB-MODEL</div>
        <div style={{ fontWeight: 600, fontSize: '13px', color: d.text, lineHeight: 1.25, wordBreak: 'break-word' }}>{data.name || 'Sub-model'}</div>
        <div style={{ fontSize: '10px', color: d.textMuted }}>{memberCount} variable{memberCount === 1 ? '' : 's'}</div>
        {typeof data.headlineScrubValue === 'number' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
            <span style={{ fontSize: '10px', fontWeight: 700, color: d.text, background: color + '30', borderRadius: t.radius.full, padding: '1px 8px' }}>
              {formatNodeValue(data.headlineScrubValue)}
            </span>
            {data.headlineScrubHistory && data.headlineScrubHistory.length >= 5 && (
              <svg width={40} height={14} viewBox="0 0 40 14" style={{ display: 'block' }}>
                {(() => {
                  const vals = data.headlineScrubHistory;
                  const mn = Math.min(...vals);
                  const mx = Math.max(...vals);
                  const range = mx - mn || 1;
                  const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 40},${((mx - v) / range) * 12 + 1}`).join(' ');
                  return <polyline points={points} fill="none" stroke={color} strokeWidth={1.5} />;
                })()}
              </svg>
            )}
          </div>
        )}
        {data.headlineVariableName && typeof data.headlineScrubValue !== 'number' && (
          <div style={{ fontSize: '9px', color: d.textMuted, fontStyle: 'italic' }} title="Headline variable — no run data yet">{data.headlineVariableName}</div>
        )}
      </div>
    );
  }

  return (
    <div
      className="sd-submodel-box"
      style={{
        width: '100%', height: '100%', boxSizing: 'border-box',
        borderRadius: t.radius.md, border: `2px dashed ${selected ? color : color + '80'}`,
        background: color + '0c', position: 'relative', containerType: 'size',
      }}
    >
      <OverviewTitle name={data.name} color={color} d={d} />
      <div
        {...groupDrag}
        className={movable ? 'submodel-drag-handle nopan nodrag' : 'submodel-drag-handle'}
        title={movable ? 'Drag to move the whole sub-model' : undefined}
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '28px',
          display: 'flex', alignItems: 'center', gap: '6px', padding: '0 8px', paddingRight: data.onOpenMenu ? 56 : 8,
          background: color + '22', borderBottom: `1px solid ${color}55`,
          borderTopLeftRadius: t.radius.md, borderTopRightRadius: t.radius.md,
          cursor: movable ? 'grab' : 'default',
        }}
      >
        {menuButton}
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, flexShrink: 0 }} />
        <EditableLabel
          value={data.name || 'Sub-model'} placeholder="Sub-model" onCommit={data.onRename}
          startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
          style={{ fontWeight: 600, fontSize: '12px', color: d.text, cursor: 'text', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        />
        <span style={{ fontSize: '10px', color: d.textMuted, flexShrink: 0 }} title={`${memberCount} variable${memberCount === 1 ? '' : 's'}`}>{memberCount}</span>
        <button
          onClick={toggle} title="Collapse sub-model" aria-label="Collapse sub-model" aria-expanded={true}
          style={{
            position: 'absolute', right: 4,
            width: '18px', height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'none', border: 'none', color: d.textMuted, fontSize: '14px', lineHeight: 1, cursor: 'pointer', padding: 0, flexShrink: 0,
          }}
        >−</button>
      </div>
    </div>
  );
}

// The sub-model's name drawn large enough to read when the canvas is zoomed
// far out. Hidden until VisualDesigner puts sd-low-detail on the canvas;
// --sd-inv-zoom then keeps it a constant size on screen
// (reactFlowHandleChrome.css), but never bigger than its own box: it wraps
// at word breaks and shrinks to fit a narrow or short box (the box is a CSS
// container: size when expanded, which has a fixed height; inline-size when
// collapsed, which grows with its content), so titles of neighbouring
// sub-models don't run into each other.
// ADR-042: a declared sub-model's ports as pins on its collapsed box —
// inputs left, outputs right, flow ports along the bottom. Positions come
// from subModelPins.js as fractions along each edge; the edge components
// use the same fractions (pinAnchor), so a rerouted edge lands on its pin.
const PIN_PORT_LABEL = { in: 'Input port', out: 'Output port', flow: 'Flow port' };

function PortPins({ pins, color, d }) {
  if (!pins || pins.length === 0) return null;
  return pins.map(pin => {
    const along = `calc(${pin.frac * 100}% - 4px)`;
    const place = pin.side === 'left'
      ? { left: '-5px', top: along }
      : pin.side === 'right'
        ? { right: '-5px', top: along }
        : { bottom: '-5px', left: along };
    const label = `${PIN_PORT_LABEL[pin.port]}: ${pin.name}`;
    return (
      <span
        key={pin.portId}
        data-port-pin={pin.port}
        title={label}
        aria-label={label}
        style={{
          position: 'absolute', ...place, width: '8px', height: '8px', boxSizing: 'border-box',
          borderRadius: pin.port === 'flow' ? '2px' : '50%', background: d.surfaceAlt, border: `2px solid ${color}`,
        }}
      />
    );
  });
}

function OverviewTitle({ name, color, d }) {
  return (
    <div
      className="sd-overview-title"
      aria-hidden="true"
      style={{
        position: 'absolute', top: 0, left: 0,
        padding: '0.15em 0.3em', boxSizing: 'border-box', pointerEvents: 'none',
        fontWeight: 700, lineHeight: 1.1, color: d.text,
        // Mixed with the canvas colour, not see-through: in the overview the
        // title sits above the sub-model's members (reactFlowHandleChrome.css).
        background: `color-mix(in srgb, ${color} 35%, ${d.bg})`,
        borderRadius: t.radius.md,
      }}
    >{name || 'Sub-model'}</div>
  );
}
