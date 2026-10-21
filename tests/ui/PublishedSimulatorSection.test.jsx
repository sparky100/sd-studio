import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import PublishedSimulatorSection from '../../src/ui/shared/PublishedSimulatorSection.jsx';

const getSimulatorSettings = vi.fn();
const saveSimulatorSettings = vi.fn();
const deleteSimulatorSettings = vi.fn();
vi.mock('../../src/db/publishedSimulators.js', () => ({
  getSimulatorSettings: (...a) => getSimulatorSettings(...a),
  saveSimulatorSettings: (...a) => saveSimulatorSettings(...a),
  deleteSimulatorSettings: (...a) => deleteSimulatorSettings(...a),
  simulatorUrl: (id) => `https://loop.test/s/${id}`,
  simulatorEmbedSnippet: (id) => `<iframe src="https://loop.test/s/${id}"></iframe>`,
}));

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => {
  cleanup();
  getSimulatorSettings.mockReset();
  saveSimulatorSettings.mockReset();
  deleteSimulatorSettings.mockReset();
});

const model = {
  model_json: {
    name: 'Energy pathways',
    description: 'A model',
    stocks: [{ id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' }],
    flows: [{ id: 'f1', name: 'Build rate', units: 'GW/yr', equation: '1' }],
    auxiliaries: [],
    constants: [
      { id: 'c1', name: 'Base rate', units: 'GW/yr', value: 2 },
      { id: 'c2', name: 'Efficiency', units: '1', value: 0.9 },
    ],
    experimentDefaults: {},
  },
};

describe('PublishedSimulatorSection', () => {
  test('offers to publish, and says what publishing means first', async () => {
    getSimulatorSettings.mockResolvedValue({ data: null, error: null });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    expect(await screen.findByText('Publish simulator')).toBeTruthy();
    // The consequence comes before the button, not after it.
    expect(screen.getByText(/equations and run it/)).toBeTruthy();
  });

  test('publishing exposes every constant and every stock by default', async () => {
    getSimulatorSettings.mockResolvedValue({ data: null, error: null });
    saveSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Energy pathways', description: 'A model',
        exposed_params: ['c1', 'c2'], exposed_outputs: ['s1'], enabled: true,
      },
      error: null,
    });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    fireEvent.click(await screen.findByText('Publish simulator'));
    await waitFor(() => expect(saveSimulatorSettings).toHaveBeenCalled());
    const [modelId, settings] = saveSimulatorSettings.mock.calls[0];
    expect(modelId).toBe('m1');
    expect(settings.exposedParams).toEqual(['c1', 'c2']);
    expect(settings.exposedOutputs).toEqual(['s1']);
    expect(settings.enabled).toBe(true);
  });

  test('an already-published simulator shows the link and the embed snippet', async () => {
    getSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Pathways', description: 'Try it',
        exposed_params: ['c1'], exposed_outputs: ['s1'], enabled: true,
      },
      error: null,
    });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    expect(await screen.findByText('Link')).toBeTruthy();
    expect(screen.getByLabelText('Simulator link').value).toBe('https://loop.test/s/m1');
    expect(screen.getByLabelText('Embed snippet').value).toContain('<iframe');
  });

  test('the owner chooses which parameters a client may move', async () => {
    getSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Pathways', description: '',
        exposed_params: ['c1'], exposed_outputs: ['s1'], enabled: true,
      },
      error: null,
    });
    saveSimulatorSettings.mockResolvedValue({ data: {}, error: null });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    await screen.findByText('Parameters they can move');
    // 'c2' (Efficiency) starts unexposed; ticking it adds it.
    const boxes = screen.getAllByRole('checkbox');
    const efficiency = boxes.find(b => b.closest('label')?.textContent?.includes('Efficiency'));
    expect(efficiency).toBeTruthy();
    expect(efficiency.checked).toBe(false);
    fireEvent.click(efficiency);
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(saveSimulatorSettings).toHaveBeenCalled());
    const [, settings] = saveSimulatorSettings.mock.calls[0];
    expect(settings.exposedParams).toContain('c2');
  });

  test('the simulator can be switched off without removing it', async () => {
    getSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Pathways', description: '',
        exposed_params: [], exposed_outputs: [], enabled: true,
      },
      error: null,
    });
    saveSimulatorSettings.mockResolvedValue({ data: {}, error: null });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    const toggle = await screen.findByLabelText('Publish this simulator');
    fireEvent.click(toggle);
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(saveSimulatorSettings).toHaveBeenCalled());
    expect(saveSimulatorSettings.mock.calls[0][1].enabled).toBe(false);
  });

  test('removing the simulator deletes it', async () => {
    getSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Pathways', description: '',
        exposed_params: [], exposed_outputs: [], enabled: true,
      },
      error: null,
    });
    deleteSimulatorSettings.mockResolvedValue({ error: null });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    fireEvent.click(await screen.findByText('Remove simulator'));
    await waitFor(() => expect(deleteSimulatorSettings).toHaveBeenCalledWith('m1'));
  });

  test('a save failure is reported, not swallowed', async () => {
    getSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Pathways', description: '',
        exposed_params: [], exposed_outputs: [], enabled: true,
      },
      error: null,
    });
    saveSimulatorSettings.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    render(<PublishedSimulatorSection modelId="m1" model={model} />);
    fireEvent.click(await screen.findByText('Save'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('permission denied')).toBeTruthy();
  });
});

// A model with blocking validation errors cannot run. Publishing one
// would put a raw engine error in front of a client — the simulator
// would load, and then fail.
describe('PublishedSimulatorSection — a model that cannot run', () => {
  const brokenModel = {
    model_json: {
      ...model.model_json,
      flows: [{ id: 'f1', name: 'Build rate', units: 'GW/yr', equation: 'Nonexistent' }],
    },
  };

  test('refuses to publish a model with validation errors, and says why', async () => {
    getSimulatorSettings.mockResolvedValue({ data: null, error: null });
    render(<PublishedSimulatorSection modelId="m1" model={brokenModel} />);
    expect(await screen.findByText(/cannot run yet/i)).toBeTruthy();
    fireEvent.click(screen.getByText('Publish simulator'));
    expect(saveSimulatorSettings).not.toHaveBeenCalled();
  });

  test('warns when an already-published model has since broken', async () => {
    getSimulatorSettings.mockResolvedValue({
      data: {
        model_id: 'm1', title: 'Pathways', description: '',
        exposed_params: [], exposed_outputs: [], enabled: true,
      },
      error: null,
    });
    render(<PublishedSimulatorSection modelId="m1" model={brokenModel} />);
    expect(await screen.findByText(/published simulator will not run/i)).toBeTruthy();
  });
});
