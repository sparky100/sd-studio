import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ModelNavigation from '../../src/ui/shared/ModelNavigation.jsx';

const tabs = ['Overview', 'Design', 'Run', 'Run History', 'Access & Sharing', 'Versions'].map((label, i) => ({
  key: ['overview', 'model', 'execute', 'history', 'access', 'versions'][i], label,
}));
afterEach(cleanup);

describe('model navigation', () => {
  test('mobile keeps primary tabs visible and routes every More destination', () => {
    const onChange = vi.fn();
    render(<ModelNavigation tabs={tabs} activeView="model" onChange={onChange} isMobile />);
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Overview', 'Design', 'Run']);
    expect(screen.getByRole('navigation').style.flexWrap).toBe('nowrap');
    expect(screen.getByRole('tab', { name: 'Design' }).getAttribute('aria-selected')).toBe('true');
    for (const [name, key] of [['Run History', 'history'], ['Access & Sharing', 'access'], ['Versions', 'versions']]) {
      fireEvent.click(screen.getByRole('button', { name: 'More model tabs' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name }));
      expect(onChange).toHaveBeenLastCalledWith(key);
      expect(screen.queryByRole('menu')).toBeNull();
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Run', exact: true }));
    expect(onChange).toHaveBeenLastCalledWith('execute');
  });
  test('More reflects an active secondary destination and supports keyboard dismissal/navigation', () => {
    render(<ModelNavigation tabs={tabs} activeView="versions" onChange={vi.fn()} isMobile />);
    const more = screen.getByRole('button', { name: 'More model tabs' });
    expect(more.getAttribute('aria-current')).toBe('page');
    expect(more.title).toBe('More — Versions');
    fireEvent.click(more);
    const versions = screen.getByRole('menuitemradio', { name: 'Versions' });
    expect(versions.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(versions);
    fireEvent.keyDown(versions, { key: 'Home' });
    expect(document.activeElement.textContent).toBe('Run History');
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement.textContent).toBe('Access & Sharing');
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(more);
  });
  test('the menu preserves restricted tab availability', () => {
    render(<ModelNavigation tabs={tabs.slice(0, 4)} activeView="overview" onChange={vi.fn()} isMobile />);
    fireEvent.click(screen.getByRole('button', { name: 'More model tabs' }));
    expect(screen.getAllByRole('menuitemradio').map(item => item.textContent)).toEqual(['Run History']);
  });
  test('desktop and tablet retain every labelled tab without More', () => {
    render(<ModelNavigation tabs={tabs} activeView="access" onChange={vi.fn()} isMobile={false} />);
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(tabs.map(tab => tab.label));
    expect(screen.queryByRole('button', { name: /More/ })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Access & Sharing' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Overview' }).style.minHeight).toBe('36px');
  });
});
