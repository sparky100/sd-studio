// Why loops are marked R?/B?, told by link rather than by loop.
//
// A loop's R/B label is provisional when one of its links has a sign Loop
// can't work out from the equation and nobody has confirmed (see loops.js).
// On a large, densely connected model a handful of such links sit in nearly
// every loop, so listing the loops ("R1?, R2?, … R311?") says nothing a
// modeller can act on. What they can act on is the links: confirm the sign of
// the few that are in the most loops and most of the "?" marks go away.

// Up to this many loops are still worth naming one by one.
export const POLARITY_LOOPS_LISTED = 5;
// Links named in the warning text before "and N more".
export const POLARITY_LINKS_LISTED = 3;

/**
 * @param {object} model
 * @param {{ reinforcing: object[], balancing: object[], truncated?: boolean }} detected  detectLoops() result
 * @returns {null | {
 *   loopCount: number, uncertainCount: number, truncated: boolean,
 *   uncertainLabels: string[],
 *   links: { id: string, fromId: string, toId: string, fromName: string, toName: string,
 *            loops: number, causalLinkId: string|null, polarity: string|null }[]
 * }}  null when every loop's polarity is settled.
 */
export function summarisePolarityUncertainty(model, detected) {
  const loops = [...(detected?.reinforcing || []), ...(detected?.balancing || [])];
  const uncertain = loops.filter(l => l.polarityUncertain);
  if (!uncertain.length) return null;

  const names = new Map();
  for (const list of ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']) {
    for (const v of model[list] || []) names.set(v.id, v.name);
  }
  const drawn = new Map((model.causalLinks || []).map(l => [l.id, l]));

  const byId = new Map();
  for (const loop of uncertain) {
    const ends = loop.unsignedLinks || (loop.unsignedLinkIds || []).map(id => ({ id }));
    for (const end of ends) {
      let entry = byId.get(end.id);
      if (!entry) {
        const link = drawn.get(end.id);
        const fromId = end.fromId ?? link?.fromId ?? null;
        const toId = end.toId ?? link?.toId ?? null;
        entry = {
          id: end.id, fromId, toId,
          fromName: names.get(fromId) ?? fromId ?? '?',
          toName: names.get(toId) ?? toId ?? '?',
          loops: 0,
          causalLinkId: link ? link.id : null,
          polarity: link && (link.polarity === '+' || link.polarity === '-') ? link.polarity : null,
        };
        byId.set(end.id, entry);
      }
      entry.loops++;
    }
  }
  const links = [...byId.values()].sort((a, b) => b.loops - a.loops || a.fromName.localeCompare(b.fromName) || a.toName.localeCompare(b.toName));
  return {
    loopCount: loops.length,
    uncertainCount: uncertain.length,
    truncated: !!detected.truncated,
    uncertainLabels: uncertain.map(l => l.label),
    links,
  };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function linkLabel(link) {
  return `'${link.fromName}' → '${link.toName}'`;
}

/** The one-line warning the validator reports (and MCP / AI prompts read). */
export function polarityUncertaintyWarning(summary) {
  if (!summary) return null;
  const { loopCount, uncertainCount, truncated, uncertainLabels, links } = summary;
  const loopsPart = uncertainCount <= POLARITY_LOOPS_LISTED
    ? `${uncertainLabels.join(', ')}`
    : uncertainCount === loopCount
      ? (truncated ? `all of the first ${loopCount} loops found` : `all ${loopCount} loops`)
      : `${uncertainCount} of ${truncated ? `the first ${loopCount} loops found` : `${loopCount} loops`}`;
  const shown = links.slice(0, POLARITY_LINKS_LISTED).map(l => `${linkLabel(l)} (${plural(l.loops, 'loop')})`);
  const more = links.length - shown.length;
  const linksPart = links.length === 1
    ? `The cause is one link whose sign can't be read from its equation: ${shown[0]}.`
    : `${links.length} links have a sign that can't be read from their equations; ${more > 0 ? 'the most widespread are ' : ''}${shown.join(', ')}${more > 0 ? `, and ${more} more` : ''}.`;
  return `Loop polarity uncertain: ${loopsPart}, so R/B labels are provisional. ${linksPart} Confirm each link's sign to settle them.${truncated ? ' More loops may be present.' : ''}`;
}
