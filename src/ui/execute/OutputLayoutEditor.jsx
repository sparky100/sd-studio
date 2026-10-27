import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import {
  materialiseSections, withOutputGroups, hasAuthoredSections, tickedOutputIds, addOutputGroup, renameOutputGroup,
  removeOutputGroup, moveOutputGroup, addToOutputGroup, removeFromOutputGroups, moveInOutputGroup,
} from '../../engine/outputGroups.js';
import { groupBySubModel } from './sliderUtils.js';

// The report layout: the order and headings of the financial table, the CSV,
// the run report and the published page. Lives in the Financial table (Arrange
// lines), where the effect is visible. Sections only arrange outputs; ticking
// an output is done in Run settings → Outputs, and an output placed in a
// section is ticked by the edit that places it.
export default function OutputLayoutEditor({ model, onChange }) {
  const { C: d } = useTheme();
  const allOutputVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])];
  const variableById = new Map(allOutputVars.map(v => [v.id, v]));
  const tickedSet = new Set(tickedOutputIds(model));
  const sections = materialiseSections(model);
  const authored = hasAuthoredSections(model);
  const inSections = new Set(sections.flatMap(s => s.variableIds));
  const unused = allOutputVars.filter(v => !inSections.has(v.id));
  const unusedGroups = groupBySubModel(unused, model, v => v.subModelId);
  // Every edit writes the sections AND ticks any variable they now name, in one
  // change (withOutputGroups), so the arrangement and the outputs cannot drift.
  function apply(next) { onChange(withOutputGroups(model, next)); }
  const smallInput = { padding: '3px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs };
  const miniButton = { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, cursor: 'pointer', fontSize: '10px', color: d.textMuted, padding: '1px 5px', lineHeight: 1.2 };

  return (
    <div style={{ padding: t.space.sm, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.surface }}>
        {!authored ? (
          <>
            <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.sm }}>
              The financial table, CSV and report group outputs by sub-model. Arrange them by hand only if the reading order should differ.
            </p>
            <button type="button" onClick={() => apply(materialiseSections(model))} style={{ padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}>Arrange by hand</button>
          </>
        ) : (
          <>
            <p style={{ fontSize: '10px', color: d.textMuted, marginBottom: t.space.sm }}>
              Sections set the order and headings of the financial table, CSV, report and published page. A variable that is not ticked under Outputs stays out, whatever its section.
            </p>
            <button type="button" onClick={() => apply([])} style={{ ...miniButton, marginBottom: t.space.sm, padding: '2px 8px' }}>Reset to sub-models</button>
          </>
        )}
        {sections.map((section, sectionIndex) => (
          <div
            key={section.id}
            style={{ border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: t.space.sm, marginBottom: t.space.sm }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: section.variableIds.length ? '6px' : 0 }}>
              <input
                aria-label={`Rename section ${section.name || section.id}`}
                defaultValue={section.name}
                onBlur={e => { if (e.target.value !== section.name) apply(renameOutputGroup(sections, section.id, e.target.value)); }}
                onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }}
                style={{ ...smallInput, flex: 1, minWidth: 0, fontWeight: t.fontWeight.semibold }}
              />
              <button
                type="button" style={{ ...miniButton, opacity: sectionIndex === 0 ? 0.4 : 1 }} disabled={sectionIndex === 0}
                aria-label={`Move section ${section.name || section.id} up`}
                onClick={() => apply(moveOutputGroup(sections, section.id, -1))}
              >↑</button>
              <button
                type="button" style={{ ...miniButton, opacity: sectionIndex === sections.length - 1 ? 0.4 : 1 }} disabled={sectionIndex === sections.length - 1}
                aria-label={`Move section ${section.name || section.id} down`}
                onClick={() => apply(moveOutputGroup(sections, section.id, 1))}
              >↓</button>
              <button
                type="button" style={miniButton}
                aria-label={`Delete section ${section.name || section.id}`}
                title="Delete the section; its variables leave the outputs"
                onClick={() => apply(removeOutputGroup(sections, section.id))}
              >×</button>
            </div>
            {section.variableIds.map((variableId, index) => {
              const v = variableById.get(variableId);
              const name = v?.name || variableId;
              return (
                <div key={variableId} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, padding: '2px 0' }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {v?.units ? `${name} (${v.units})` : name}{tickedSet.has(variableId) ? '' : ' · not ticked'}
                  </span>
                  <button
                    type="button" style={{ ...miniButton, opacity: index === 0 ? 0.4 : 1 }} disabled={index === 0}
                    aria-label={`Move ${name} up in ${section.name}`}
                    onClick={() => apply(moveInOutputGroup(sections, section.id, variableId, -1))}
                  >↑</button>
                  <button
                    type="button" style={{ ...miniButton, opacity: index === section.variableIds.length - 1 ? 0.4 : 1 }} disabled={index === section.variableIds.length - 1}
                    aria-label={`Move ${name} down in ${section.name}`}
                    onClick={() => apply(moveInOutputGroup(sections, section.id, variableId, 1))}
                  >↓</button>
                  <button
                    type="button" style={miniButton}
                    aria-label={`Remove ${name} from ${section.name}`}
                    title="Remove from the outputs"
                    onClick={() => apply(removeFromOutputGroups(sections, variableId))}
                  >×</button>
                </div>
              );
            })}
            {unused.length > 0 ? (
              <select
                aria-label={`Add a variable to ${section.name || section.id}`}
                value=""
                onChange={e => { if (e.target.value) apply(addToOutputGroup(sections, section.id, e.target.value)); }}
                style={{ ...smallInput, marginTop: section.variableIds.length ? '6px' : '6px', maxWidth: '100%' }}
              >
                <option value="">+ Add variable…</option>
                {(unusedGroups || [{ id: null, name: '', items: unused }]).map(g => (
                  g.name
                    ? <optgroup key={g.id ?? 'none'} label={g.name}>{g.items.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>
                    : g.items.map(v => <option key={v.id} value={v.id}>{v.name}</option>)
                ))}
              </select>
            ) : (
              <p style={{ fontSize: '10px', color: d.textMuted, marginTop: '6px' }}>Every variable is already in a section.</p>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => apply(addOutputGroup(sections))}
          style={{ padding: '4px 10px', border: `1px dashed ${d.border}`, borderRadius: t.radius.sm, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
        >+ Add section</button>
    </div>
  );
}
