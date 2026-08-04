import React from 'react';
import TableCurveEditor from '../editors/TableCurveEditor.jsx';

// Point-based SVG curve editor for a reference-mode sketch.
// Adapts the table-function curve editor (which speaks {x,y}) to the
// reference-mode convention of {time,value}. Time increases left-to-right;
// value can oscillate freely.
export default function ReferenceModeCurveEditor({ sketchData = [], onChange }) {
  const xyData = sketchData.map(p => ({ x: p.time, y: p.value }));

  function handleChange(nextXY) {
    onChange(nextXY.map(p => ({ time: p.x, value: p.y })));
  }

  return (
    <div>
      <TableCurveEditor
        xyData={xyData}
        interpolation="linear"
        onChange={handleChange}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#888', marginTop: 2 }}>
        <span>Time →</span>
        <span>Value ↑</span>
      </div>
    </div>
  );
}
