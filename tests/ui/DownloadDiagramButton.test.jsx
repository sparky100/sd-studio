import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const getModelImageDataUrl = vi.fn();
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({
  getModelImageDataUrl: (...args) => getModelImageDataUrl(...args),
}));

import DownloadDiagramButton from '../../src/ui/visual-designer/panels/DownloadDiagramButton.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';
import { StaleAppError } from '../../src/ui/shared/loadHtml2canvas.js';

function renderButton(props) {
  return render(
    <ThemeProvider themeId="dark" onThemeChange={() => {}}>
      <DownloadDiagramButton {...props} />
    </ThemeProvider>,
  );
}

describe('DownloadDiagramButton', () => {
  let clickSpy;

  beforeEach(() => {
    getModelImageDataUrl.mockReset();
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    // jsdom has no URL.createObjectURL/no navigation; the anchor click is
    // where the browser would start the download, so that is what we pin.
    Object.defineProperty(HTMLAnchorElement.prototype, 'download', {
      configurable: true,
      get() { return this.getAttribute('download'); },
      set(v) { this.setAttribute('download', v); },
    });
  });

  afterEach(() => {
    clickSpy.mockRestore();
  });

  it('downloads the canvas it was given, not whichever canvas the page finds first', async () => {
    getModelImageDataUrl.mockResolvedValue('data:image/png;base64,AAA');
    const canvasRoot = { current: document.createElement('div') };
    renderButton({ modelName: 'UK Power', canvasRoot });

    fireEvent.click(screen.getByRole('button', { name: /diagram/i }));

    await waitFor(() => expect(getModelImageDataUrl).toHaveBeenCalledWith({ root: canvasRoot }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy.mock.instances[0].href).toBe('data:image/png;base64,AAA');
    expect(clickSpy.mock.instances[0].download).toBe('UK-Power-diagram.png');
  });

  it('sanitises the model name for the file name, and falls back to "model"', async () => {
    getModelImageDataUrl.mockResolvedValue('data:image/png;base64,AAA');
    const { unmount } = renderButton({ modelName: 'A/B: "test" model' });
    fireEvent.click(screen.getByRole('button', { name: /diagram/i }));
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());
    expect(clickSpy.mock.instances[0].download).toBe('AB-test-model-diagram.png');
    unmount();

    clickSpy.mockClear();
    renderButton({});
    fireEvent.click(screen.getByRole('button', { name: /diagram/i }));
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());
    expect(clickSpy.mock.instances[0].download).toBe('model-diagram.png');
  });

  it('says so when the canvas cannot be captured, rather than failing silently', async () => {
    getModelImageDataUrl.mockResolvedValue(null);
    renderButton({ modelName: 'X' });
    fireEvent.click(screen.getByRole('button', { name: /diagram/i }));
    expect(await screen.findByText('Diagram unavailable')).toBeTruthy();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('reports a thrown capture the same way', async () => {
    getModelImageDataUrl.mockRejectedValue(new Error('boom'));
    renderButton({ modelName: 'X' });
    fireEvent.click(screen.getByRole('button', { name: /diagram/i }));
    expect(await screen.findByText('Diagram unavailable')).toBeTruthy();
  });

  it('asks for a reload when Loop was updated since the page opened, and reloads on the next click', async () => {
    getModelImageDataUrl.mockRejectedValue(new StaleAppError(new TypeError('Failed to fetch dynamically imported module')));
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } });
    try {
      renderButton({ modelName: 'X' });
      fireEvent.click(screen.getByRole('button', { name: /diagram/i }));
      expect(await screen.findByText('Reload to download')).toBeTruthy();
      expect(screen.queryByText('Diagram unavailable')).toBeNull();
      fireEvent.click(screen.getByRole('button'));
      expect(reload).toHaveBeenCalledTimes(1);
      expect(getModelImageDataUrl).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});
