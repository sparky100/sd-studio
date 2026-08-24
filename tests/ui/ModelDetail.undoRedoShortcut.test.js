import { describe, test, expect } from 'vitest';
import { matchUndoRedoShortcut } from '../../src/ui/ModelDetail.jsx';

// Minimal fake KeyboardEvent-shaped object — matchUndoRedoShortcut only
// reads ctrlKey/metaKey/shiftKey/key/target, so a plain object is enough
// and keeps these tests independent of jsdom's real event dispatch.
function key(overrides) {
  return { ctrlKey: false, metaKey: false, shiftKey: false, key: '', target: null, ...overrides };
}

describe('matchUndoRedoShortcut', () => {
  test('Ctrl+Z is undo', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'z' }))).toBe('undo');
  });

  test('Cmd+Z (metaKey, e.g. macOS) is undo', () => {
    expect(matchUndoRedoShortcut(key({ metaKey: true, key: 'z' }))).toBe('undo');
  });

  // Regression: e.key is 'Z' (uppercase) when Shift is held, not 'z' — a
  // direct `e.key === 'z'` comparison made both the undo check and the
  // redo check fail whenever Shift was down, so Ctrl+Shift+Z silently did
  // nothing instead of redoing.
  test('Ctrl+Shift+Z (uppercase key from Shift) is redo, not a no-op', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, shiftKey: true, key: 'Z' }))).toBe('redo');
  });

  test('Ctrl+Y is redo', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'y' }))).toBe('redo');
  });

  test('Caps Lock does not break the shortcut (uppercase key without Shift is still undo)', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'Z' }))).toBe('undo');
  });

  test('no modifier key held → not a shortcut', () => {
    expect(matchUndoRedoShortcut(key({ key: 'z' }))).toBeNull();
  });

  test('an unrelated key with Ctrl held → not a shortcut', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 's' }))).toBeNull();
  });

  // Regression: typing in a text field and pressing Ctrl+Z used to trigger
  // a model-level undo (and preventDefault the field's own native undo)
  // instead of leaving the field's own undo stack alone.
  test('Ctrl+Z inside an <input> is not a shortcut — let native undo happen', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'z', target: { tagName: 'INPUT' } }))).toBeNull();
  });

  test('Ctrl+Z inside a <textarea> is not a shortcut', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'z', target: { tagName: 'TEXTAREA' } }))).toBeNull();
  });

  test('Ctrl+Z inside a contentEditable element is not a shortcut', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'z', target: { tagName: 'DIV', isContentEditable: true } }))).toBeNull();
  });

  test('Ctrl+Z on a non-field target (e.g. the canvas) is still a shortcut', () => {
    expect(matchUndoRedoShortcut(key({ ctrlKey: true, key: 'z', target: { tagName: 'DIV' } }))).toBe('undo');
  });
});
