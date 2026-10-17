import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { existsSync } from 'node:fs';
import path from 'node:path';
import AiAppConnectModal, { MCP_DOWNLOADS, MCP_CONFIG_SNIPPET } from '../../src/ui/library/AiAppConnectModal.jsx';

afterEach(cleanup);

describe('AiAppConnectModal', () => {
  test('offers both downloads from Loop itself, not GitHub', () => {
    render(<AiAppConnectModal onClose={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: 'Connect your AI app to Loop' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Download loop\.mcpb/ }).getAttribute('href')).toBe(MCP_DOWNLOADS.extension);
    expect(screen.getByRole('link', { name: /Download loop-mcp\.mjs/ }).getAttribute('href')).toBe(MCP_DOWNLOADS.server);
    expect(MCP_DOWNLOADS.extension).toMatch(/\/downloads\/loop\.mcpb$/);
    expect(document.body.innerHTML).not.toMatch(/github\.com/i);
  });

  test('the linked files are published in public/downloads', () => {
    // Vitest runs from the repo root.
    expect(existsSync(path.join(process.cwd(), 'public/downloads/loop.mcpb'))).toBe(true);
    expect(existsSync(path.join(process.cwd(), 'public/downloads/loop-mcp.mjs'))).toBe(true);
  });

  test('copies the settings snippet for other MCP apps', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    render(<AiAppConnectModal onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy settings' }));
    expect(writeText).toHaveBeenCalledWith(MCP_CONFIG_SNIPPET);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  });

  test('closes on Escape, the close button and the backdrop', () => {
    const onClose = vi.fn();
    render(<AiAppConnectModal onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('presentation'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
