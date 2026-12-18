import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, test, expect, vi } from 'vitest';
import AboutModal, { LICENCE_URL, REPO_URL } from '../../src/ui/shared/AboutModal.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';

function open() {
  return render(<ThemeProvider><AboutModal isOpen onClose={vi.fn()} /></ThemeProvider>);
}

describe('AboutModal licence', () => {
  test('shows the MIT licence linking to LICENSE, and the source repository', () => {
    open();
    expect(screen.getByText('Licence')).toBeTruthy();
    const lic = screen.getByRole('link', { name: 'MIT, open source' });
    expect(lic.getAttribute('href')).toBe(LICENCE_URL);
    expect(LICENCE_URL).toBe(`${REPO_URL}/blob/main/LICENSE`);
    const src = screen.getByRole('link', { name: 'github.com/sparky100/simmodlr-loop' });
    expect(src.getAttribute('href')).toBe(REPO_URL);
    expect(lic.getAttribute('rel')).toContain('noopener');
  });
});
