import { useTheme } from '../../shared/ThemeContext.jsx';

// Dashed alignment guide lines shown while dragging a node — a pure visual
// aid (see alignmentGuides.js for the snap computation). SVG overlay,
// absolutely positioned over the canvas wrapper, using the ReactFlow
// instance's flow-to-screen coordinate conversion so guides stay aligned
// regardless of pan/zoom.
export default function AlignmentGuidesOverlay({ guides, reactFlowInstance, wrapperRef }) {
  const { C: d } = useTheme();
  if (!reactFlowInstance || !wrapperRef.current || guides.length === 0) return null;

  const rect = wrapperRef.current.getBoundingClientRect();

  return (
    <svg
      style={{
        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
        pointerEvents: 'none', zIndex: 6,
      }}
    >
      {guides.map((g, i) => {
        const p1 = reactFlowInstance.flowToScreenPosition(
          g.orientation === 'vertical' ? { x: g.position, y: g.from } : { x: g.from, y: g.position },
        );
        const p2 = reactFlowInstance.flowToScreenPosition(
          g.orientation === 'vertical' ? { x: g.position, y: g.to } : { x: g.to, y: g.position },
        );
        return (
          <line
            key={i}
            x1={p1.x - rect.left}
            y1={p1.y - rect.top}
            x2={p2.x - rect.left}
            y2={p2.y - rect.top}
            stroke={d.accent}
            strokeWidth={1}
            strokeDasharray="4,4"
          />
        );
      })}
    </svg>
  );
}
