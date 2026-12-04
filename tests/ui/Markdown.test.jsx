import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import Markdown from '../../src/ui/shared/Markdown.jsx';

afterEach(cleanup);

const d = { text: '#000', border: '#ccc', textMuted: '#666' };

describe('Markdown — existing block types (regression)', () => {
  test('renders headers, bold/italic/code, and lists', () => {
    render(<Markdown text={'# Title\n\nSome **bold** and *italic* and `code`.\n\n- one\n- two\n\n1. first\n2. second'} d={d} />);
    expect(screen.getByText('Title')).toBeTruthy();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('italic').tagName).toBe('EM');
    expect(screen.getByText('code').tagName).toBe('CODE');
    expect(screen.getByText('one')).toBeTruthy();
    expect(screen.getByText('two')).toBeTruthy();
    expect(screen.getByText('first')).toBeTruthy();
    expect(screen.getByText('second')).toBeTruthy();
  });

  test('returns null for empty text', () => {
    const { container } = render(<Markdown text="" d={d} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('Markdown — GFM pipe tables', () => {
  const tableText = [
    '| Name | Value |',
    '| --- | ---: |',
    '| alpha | 1 |',
    '| beta | 2 |',
  ].join('\n');

  test('renders a table with header and body rows', () => {
    render(<Markdown text={tableText} d={d} />);
    const table = screen.getByRole('table');
    expect(table).toBeTruthy();
    expect(screen.getByText('Name')).toBeTruthy();
    expect(screen.getByText('Value')).toBeTruthy();
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('beta')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  test('has the right number of header cells and body rows', () => {
    render(<Markdown text={tableText} d={d} />);
    expect(screen.getAllByRole('columnheader').length).toBe(2);
    expect(screen.getAllByRole('row').length).toBe(3); // header + 2 body rows
  });

  test('applies column alignment from the separator row', () => {
    render(<Markdown text={tableText} d={d} />);
    const valueHeader = screen.getByText('Value');
    expect(valueHeader.style.textAlign).toBe('right');
    const nameHeader = screen.getByText('Name');
    expect(nameHeader.style.textAlign).toBe('left');
  });

  test('renders inline formatting inside cells', () => {
    const text = '| A | B |\n| --- | --- |\n| **bold** | `code` |';
    render(<Markdown text={text} d={d} />);
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('code').tagName).toBe('CODE');
  });

  test('a plain line containing "|" with no separator row is NOT treated as a table', () => {
    render(<Markdown text={'This has a | pipe but is not a table.'} d={d} />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText(/This has a \| pipe/)).toBeTruthy();
  });

  test('a table immediately following a paragraph (no blank line) still parses correctly', () => {
    const text = 'Some intro text.\n| A | B |\n| --- | --- |\n| 1 | 2 |';
    render(<Markdown text={text} d={d} />);
    expect(screen.getByText('Some intro text.')).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  test('a row with fewer cells than the header renders the missing cells blank rather than throwing', () => {
    const text = '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 |';
    expect(() => render(<Markdown text={text} d={d} />)).not.toThrow();
    expect(screen.getAllByRole('cell').length).toBe(3);
  });
});

describe('Markdown — snake_case variable names stay literal', () => {
  // The answer from the Ask tab on Heat Pumps Installations that rendered as
  // "waitinghomes in homes, this gives the rate ... deliverycapacity" in italics.
  const answer = 'The first term is the queue cleared over a minimum delivery time of 0.125 year. '
    + 'With waiting_homes in homes, this gives the rate if the queue could be completed in that time. '
    + 'The second term is delivery_capacity, which is itself MIN(physical_capacity, funded_capacity).';

  test('underscores inside names never become italics', () => {
    const { container } = render(<Markdown text={answer} d={d} />);
    expect(container.querySelector('em')).toBeNull();
    expect(container.textContent).toContain('waiting_homes in homes');
    expect(container.textContent).toContain('delivery_capacity');
    expect(container.textContent).toContain('MIN(physical_capacity, funded_capacity)');
  });

  test('bare snake_case names are shown in code style', () => {
    render(<Markdown text={answer} d={d} />);
    for (const name of ['waiting_homes', 'delivery_capacity', 'physical_capacity', 'funded_capacity']) {
      expect(screen.getByText(name).tagName).toBe('CODE');
    }
  });

  test('names inside bold keep their underscores and the bold', () => {
    const { container } = render(<Markdown text={'**installations = MIN(waiting_homes / minimum_delivery_time, delivery_capacity)**, in home/year.'} d={d} />);
    const strong = container.querySelector('strong');
    expect(strong.textContent).toBe('installations = MIN(waiting_homes / minimum_delivery_time, delivery_capacity)');
    expect(strong.querySelectorAll('code')).toHaveLength(3);
    expect(container.querySelector('em')).toBeNull();
  });

  test('a list item with several names and × products', () => {
    const { container } = render(<Markdown text={'- **funded_capacity** = IF paid_grant > 0, then available_budget / MAX(budget_floor, paid_grant), otherwise physical_capacity. Here available_budget = scheme_budget × market_budget_share × budget_multiplier.'} d={d} />);
    expect(container.querySelector('em')).toBeNull();
    expect(container.textContent).toContain('MAX(budget_floor, paid_grant)');
    expect(container.textContent).toContain('scheme_budget × market_budget_share × budget_multiplier');
  });

  test('a formula with spaced asterisks is a product, not italics', () => {
    const { container } = render(<Markdown text={'rate = a * b * c'} d={d} />);
    expect(container.querySelector('em')).toBeNull();
    expect(container.textContent).toBe('rate = a * b * c');
  });

  test('real emphasis still works with either marker', () => {
    render(<Markdown text={'This is _really_ important, *very* much so, and **bold**.'} d={d} />);
    expect(screen.getByText('really').tagName).toBe('EM');
    expect(screen.getByText('very').tagName).toBe('EM');
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });

  test('a backticked name stays one code span', () => {
    render(<Markdown text={'See `jobs_per_team` here.'} d={d} />);
    expect(screen.getByText('jobs_per_team').tagName).toBe('CODE');
  });

  test('plain words and leading/trailing underscores are not code', () => {
    const { container } = render(<Markdown text={'Plain words, _private and trailing_ marks.'} d={d} />);
    expect(container.querySelector('code')).toBeNull();
  });
});
