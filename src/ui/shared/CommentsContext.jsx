import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getComments, addComment, editComment, setThreadStatus, deleteComment } from '../../db/comments.js';
import { groupThreads, openCounts } from './commentThreads.js';

// One comment store per open model, shared by every place that shows a
// thread (inspector, assumption and evidence cards, scenarios, Overview).
// Entry points read it with useComments(); outside a provider it is null and
// they render nothing, so components that never see comments (the published
// page, tests) are untouched.
//
// If the comments table cannot be read — migration 020 not applied yet, or a
// network failure — `available` is false and every entry point hides itself
// rather than showing an error on every card.

const CommentsContext = createContext(null);

export function useComments() {
  const c = useContext(CommentsContext);
  return c && c.available ? c : null;
}

/**
 * `role` is the signed-in user's relation to the model: 'owner', 'editor' or
 * 'viewer'. It only decides which buttons to show; the database decides what
 * is allowed.
 */
export function CommentsProvider({ modelId, userId, role, rowVersion, model, children }) {
  const [rows, setRows] = useState([]);
  const [available, setAvailable] = useState(false);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    if (!modelId || !userId) return;
    const { data, error } = await getComments(modelId);
    if (!alive.current) return;
    if (error) { setAvailable(false); return; }
    setRows(data || []);
    setAvailable(true);
  }, [modelId, userId]);

  useEffect(() => {
    alive.current = true;
    reload();
    // Pick up other people's comments when the tab comes back into view.
    const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [reload]);

  const threads = useMemo(() => groupThreads(rows), [rows]);
  const counts = useMemo(() => openCounts(threads), [threads]);

  // Each action returns an error message, or null on success.
  const add = useCallback(async fields => {
    const { data, error } = await addComment(modelId, { modelRowVersion: rowVersion, ...fields });
    if (error) return error.message || 'Could not post the comment.';
    setRows(r => [...r, data]);
    return null;
  }, [modelId, rowVersion]);

  const edit = useCallback(async (id, body) => {
    const { data, error } = await editComment(id, body);
    if (error) return error.message || 'Could not save the change.';
    setRows(r => r.map(x => x.id === id ? data : x));
    return null;
  }, []);

  const setStatus = useCallback(async (id, status) => {
    const { data, error } = await setThreadStatus(id, status);
    if (error) return error.message || 'Could not update the thread.';
    setRows(r => r.map(x => x.id === id ? data : x));
    return null;
  }, []);

  const remove = useCallback(async id => {
    const { error } = await deleteComment(id);
    if (error) return error.message || 'Could not delete the comment.';
    setRows(r => r.filter(x => x.id !== id && x.parent_id !== id));
    return null;
  }, []);

  const value = useMemo(() => ({
    available, modelId, userId, role, rowVersion, model, threads, counts,
    add, edit, setStatus, remove, reload,
    canResolve: root => role === 'owner' || role === 'editor' || root.author_id === userId,
    canDelete: row => role === 'owner' || row.author_id === userId,
    canEdit: row => row.author_id === userId,
    // Whoever can change the model can act on a challenge.
    canChangeModel: role === 'owner' || role === 'editor',
  }), [available, modelId, userId, role, rowVersion, model, threads, counts, add, edit, setStatus, remove, reload]);

  return <CommentsContext.Provider value={value}>{children}</CommentsContext.Provider>;
}
