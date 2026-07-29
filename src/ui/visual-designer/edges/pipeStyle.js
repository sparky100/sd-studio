// Shared, non-theme-reactive color for stock<->flow "pipe" edges. Stays a
// fixed hex rather than a theme token deliberately -- the arrowhead's color
// must never mismatch the line it terminates (see VisualDesigner.jsx's
// defaultEdgeOptions), and no existing theme token names this exact navy
// (not present anywhere in ThemeContext.jsx's sdStock/sdFlow/sdAux/
// sdConstant/sdTable palettes). Both VisualDesigner.jsx and PipeFlowEdge.jsx
// import from here instead of duplicating the literal.
export const PIPE_STROKE_COLOR = '#3D5166';
