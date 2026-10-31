import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useComments } from '../shared/CommentsContext.jsx';
import CommentsSection, { ThreadView } from '../shared/CommentsSection.jsx';

// The model-level discussion, and everything still open about its parts, in
// one place — so an owner opening a shared model sees at once what people
// have said. Nothing is shown where comments are not available.
export default function DiscussionCard() {
  const c = useComments();
  const { C: d } = useTheme();
  if (!c) return null;
  const elementThreads = c.threads.filter(x => x.root.anchor_type !== 'model' && x.root.status === 'open');
  const { open, challenges } = c.counts;
  const summary = open
    ? `${open} open thread${open === 1 ? '' : 's'}${challenges ? `, ${challenges} challenge${challenges === 1 ? '' : 's'}` : ''}`
    : 'Nothing open';

  return (
    <section aria-label="Discussion" style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
      <div style={{ fontSize: t.fontSize.sm, color: d.textMuted }} data-testid="discussion-summary">{summary}</div>
      <CommentsSection anchorType="model" anchorLabel="the model" defaultOpen />
      {elementThreads.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
          <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted }}>Open on parts of the model</div>
          {elementThreads.map(x => <ThreadView key={x.root.id} thread={x} showAnchor />)}
        </div>
      )}
    </section>
  );
}
