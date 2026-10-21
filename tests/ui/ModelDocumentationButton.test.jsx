import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ModelDocumentationButton from '../../src/ui/visual-designer/panels/ModelDocumentationButton.jsx';

vi.mock('../../src/reports/reportDownload.js', () => ({
  downloadBlob: vi.fn(),
  openAndPrintHtml: vi.fn(() => true),
  safeFileStem: (name) => String(name || 'model').replace(/\s+/g, '-'),
  blobToText: (blob) => Promise.resolve(String(blob)),
}));
vi.mock('../../src/ui/shared/downloadText.js', () => ({
  downloadText: vi.fn(),
}));

import { openAndPrintHtml, downloadBlob } from '../../src/reports/reportDownload.js';
import { downloadText } from '../../src/ui/shared/downloadText.js';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const model = {
  name: 'Energy pathways',
  description: 'A decarbonisation pathway model.',
  stocks: [{ id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' }],
  flows: [], auxiliaries: [], constants: [],
  subModels: [{ id: 'sm1', name: 'Supply' }],
};

describe('ModelDocumentationButton', () => {
  test('opens the documentation in a print-ready window', async () => {
    render(<ModelDocumentationButton model={model} />);
    fireEvent.click(screen.getByText('Documentation'));
    await waitFor(() => expect(openAndPrintHtml).toHaveBeenCalled());
    const [html, title] = openAndPrintHtml.mock.calls[0];
    expect(html).toContain('Energy pathways');
    expect(html).toContain('Capacity');
    expect(title).toContain('Model Documentation');
  });

  test('downloads it as Markdown', async () => {
    render(<ModelDocumentationButton model={model} />);
    fireEvent.click(screen.getByText('.md'));
    await waitFor(() => expect(downloadText).toHaveBeenCalled());
    const [text, filename] = downloadText.mock.calls[0];
    expect(filename).toBe('Energy-pathways-documentation.md');
    expect(text).toContain('# Energy pathways');
    expect(text).toContain('Capacity');
  });

  test('a blocked print window falls back to downloading it', async () => {
    openAndPrintHtml.mockReturnValue(false);
    render(<ModelDocumentationButton model={model} />);
    fireEvent.click(screen.getByText('Documentation'));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(await screen.findByText(/blocked the print window/i)).toBeTruthy();
  });

  // The documentation is built from the live model, so it includes
  // unsaved edits — that is the right thing for a design document.
  test('documents the model as it is now, edits included', async () => {
    render(<ModelDocumentationButton model={{
      ...model,
      stocks: [...model.stocks, { id: 's2', name: 'Emissions', units: 't/yr', initialEquation: '5' }],
    }} />);
    fireEvent.click(screen.getByText('Documentation'));
    await waitFor(() => expect(openAndPrintHtml).toHaveBeenCalled());
    expect(openAndPrintHtml.mock.calls[0][0]).toContain('Emissions');
  });
});
