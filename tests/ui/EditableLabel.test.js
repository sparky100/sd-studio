import { describe, test, expect } from 'vitest';
import { withSoftBreaks } from '../../src/ui/visual-designer/nodes/EditableLabel.jsx';

describe('withSoftBreaks', () => {
  test('a name with no underscores is returned as a single unchanged segment', () => {
    expect(withSoftBreaks('Population')).toEqual(['Population']);
  });

  test('inserts a <wbr/> after every underscore, keeping the underscore attached to the preceding segment', () => {
    const result = withSoftBreaks('heat_loss_flow');
    expect(result[0]).toBe('heat');
    expect(result[1]).toBe('_');
    expect(result[2].type).toBe('wbr');
    expect(result[3]).toBe('loss');
    expect(result[4]).toBe('_');
    expect(result[5].type).toBe('wbr');
    expect(result[6]).toBe('flow');
  });

  test('leading/trailing underscores do not throw', () => {
    expect(() => withSoftBreaks('_leading')).not.toThrow();
    expect(() => withSoftBreaks('trailing_')).not.toThrow();
  });
});
