import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
const capture = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({ getModelImageDataUrl: capture }));
import FocusViewExport from '../../src/ui/visual-designer/panels/FocusViewExport.jsx';
import { PALETTES } from '../../src/ui/shared/ThemeContext.jsx';
import { StaleAppError } from '../../src/ui/shared/loadHtml2canvas.js';

const image = 'data:image/png;base64,AAA';
function setup(overrides = {}) {
  const canvasRoot = { current: document.createElement('div') };
  render(<FocusViewExport canvasRoot={canvasRoot} modelName="A/B model" targetName="Cash / Profit" direction="influences"
    arrangeBy="sub-model" palette={PALETTES.dark} buttonStyle={{}} {...overrides} />);
  return canvasRoot;
}
function printWindow() {
  const win = { document: document.implementation.createHTMLDocument('print'), closed: false,
    focus: vi.fn(), print: vi.fn(), close: vi.fn(), opener: window };
  vi.spyOn(window, 'open').mockReturnValue(win);
  return win;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); capture.mockReset(); });

describe('current Focus view outputs', () => {
  test('downloads the scoped current viewport with its theme background and a safe contextual filename', async () => {
    capture.mockResolvedValue(image);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const root = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(capture).toHaveBeenCalledWith({ root, backgroundColor: PALETTES.dark.bg });
    expect(click.mock.instances[0].href).toBe(image);
    expect(click.mock.instances[0].download).toBe('AB-model-focus-influences-Cash-Profit.png');
  });

  test('opens printing synchronously but waits for the captured image to load before printing', async () => {
    const win = printWindow();
    capture.mockResolvedValue(image);
    setup({ targetName: '<script>unsafe</script>', modelName: '<b>Model</b>' });
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(window.open).toHaveBeenCalledWith('', '_blank');
    expect(window.open.mock.invocationCallOrder[0]).toBeLessThan(capture.mock.invocationCallOrder[0]);
    await waitFor(() => expect(win.document.querySelector('img')).toBeTruthy());
    expect(win.print).not.toHaveBeenCalled();
    expect(win.document.title).toBe('Influences of <script>unsafe</script>');
    expect(win.document.querySelector('h1').textContent).toBe(win.document.title);
    expect(win.document.querySelector('p').textContent).toContain('Arrange by: Sub-model');
    expect(win.document.querySelector('script, b')).toBeNull();
    expect(win.opener).toBeNull();
    const img = win.document.querySelector('img');
    expect(img.src).toBe(image);
    fireEvent(img, new Event('load'));
    expect(win.focus).toHaveBeenCalledOnce();
    expect(win.print).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Print' }).disabled).toBe(false);
  });

  test('Both is named in the print title and download filename', async () => {
    const win = printWindow();
    capture.mockResolvedValue(image);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    setup({ direction: 'both', targetName: 'Cash' });
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    await waitFor(() => expect(win.document.querySelector('img')).toBeTruthy());
    expect(win.document.title).toBe('Dependencies and influences of Cash');
    fireEvent(win.document.querySelector('img'), new Event('load'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download image' }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(click.mock.instances[0].download).toBe('AB-model-focus-both-Cash.png');
  });

  test('explains blocked print windows without capturing or silently failing', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(screen.getByRole('alert').textContent).toContain('Allow pop-ups');
    expect(capture).not.toHaveBeenCalled();
  });

  test.each([null, new Error('failed')])('failed print capture closes the preparing window and enables retry (%s)', async result => {
    const win = printWindow();
    if (result instanceof Error) capture.mockRejectedValue(result);
    else capture.mockResolvedValue(result);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not capture');
    expect(win.close).toHaveBeenCalledOnce();
    expect(win.print).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Download image' }).disabled).toBe(false);
  });

  test('does not print a failed image', async () => {
    const win = printWindow();
    capture.mockResolvedValue(image);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    await waitFor(() => expect(win.document.querySelector('img')).toBeTruthy());
    fireEvent(win.document.querySelector('img'), new Event('error'));
    expect(win.print).not.toHaveBeenCalled();
    expect(win.close).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert').textContent).toContain('Could not prepare');
  });

  test('disables duplicate exports during capture and permits download retry after failure', async () => {
    let finish;
    capture.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(image);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));
    expect(screen.getByRole('button', { name: 'Download image' }).getAttribute('title')).toBe('Capturing…');
    expect(screen.getByRole('button', { name: 'Download image' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Print' }).disabled).toBe(true);
    finish(null);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('tells the user to reload when Loop was updated since the page opened', async () => {
    capture.mockRejectedValue(new StaleAppError(new TypeError('Failed to fetch dynamically imported module')));
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Download image' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/updated since this page was opened\. Reload the page/);
  });
});
