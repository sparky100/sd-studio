import { describe, test, expect, vi, afterEach } from 'vitest';
import { formatValidationReport, copyText } from '../../src/reports/validationReport.js';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('formatValidationReport', () => {
  test('lists errors first, then warnings, then asks for a corrected model', () => {
    const r = formatValidationReport(['E one', 'E two'], ['W one'], { modelName: 'Oil' });
    expect(r).toContain('Loop model validation report — "Oil"');
    expect(r).toContain('2 errors, 1 warning');
    expect(r.indexOf('1. E one')).toBeLessThan(r.indexOf('WARNINGS'));
    expect(r).toContain('2. E two');
    expect(r).toContain('1. W one');
    expect(r).toContain('return the COMPLETE corrected model');
  });

  test('omits the fix request when there are no errors', () => {
    const r = formatValidationReport([], ['only a warning']);
    expect(r).not.toContain('ERRORS');
    expect(r).not.toContain('corrected model');
    expect(r).toContain('0 errors, 1 warning');
  });

  test('caps very long warning lists', () => {
    const warnings = Array.from({ length: 60 }, (_, i) => `w${i}`);
    const r = formatValidationReport(['e'], warnings);
    expect(r).toContain('…and 10 more warning(s) not shown.');
    expect(r).not.toContain('w55');
  });
});

describe('copyText', () => {
  test('uses the async clipboard API when available', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await copyText('hello')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  test('falls back to execCommand when the clipboard API rejects', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) } });
    document.execCommand = vi.fn(() => true);
    expect(await copyText('hello')).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });
});
