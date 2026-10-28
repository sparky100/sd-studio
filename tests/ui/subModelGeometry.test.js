import { expect, test } from 'vitest';
import { applySatelliteDocking } from '../../src/ui/visual-designer/satellites.js';
import { refitSubModelContainers, fixedSubModels } from '../../src/ui/visual-designer/subModelCollisions.js';

const group = (id, collapsed = false) => ({ id: `subModel:${id}`, type: 'subModel', position: { x: 900, y: 900 }, data: { id, collapsed, interface: { inputs: ['port'] } } });
const member = (id, type, x, y, owner, extra = {}) => ({ id, type, position: { x, y }, data: { subModelId: owner }, ...extra });

test('collapsed anchors ignore invisible satellite positions and do not acquire false fixed constraints', () => {
  const nodes = [group('a', true), group('b', true),
    member('a', 'stock', 2000, 3000, 'a', { hidden: true }),
    member('b', 'auxiliary', 8000, 9000, 'b', { hidden: true }),
    member('chip', 'constant', -10000, -10000, 'a', { hidden: true })];
  const docked = applySatelliteDocking(nodes, new Map([['chip', 'b']]));
  expect(docked.find(n => n.id === 'chip')).toMatchObject({ hidden: true, data: { docked: true, undockedPosition: { x: -10000, y: -10000 } } });
  const fitted = refitSubModelContainers(docked);
  expect(fitted[0].position).toEqual({ x: 2000, y: 2972 });
  expect(fitted[1].position).toEqual({ x: 8000, y: 8972 });
  expect(fixedSubModels(docked, new Set())).toEqual(new Set());
  expect(nodes[4].position).toEqual({ x: -10000, y: -10000 });
});

test('expanded bounds exclude disabled kinds, individually hidden rows and hidden consumer chips', () => {
  const nodes = [group('a'), group('b', true), member('stock', 'stock', 2000, 3000, 'a'),
    member('outlier', 'auxiliary', 30000, 40000, 'a'), member('hidden', 'stock', -10000, -10000, 'a'),
    member('consumer', 'auxiliary', 90000, 90000, 'b', { hidden: true }), member('chip', 'constant', 300000, 300000, 'a')];
  const fitted = refitSubModelContainers(applySatelliteDocking(nodes, new Map([['chip', 'consumer']])), {
    boundingKinds: ['stock', 'flow', 'constant'], anchorKinds: null, hiddenElementIds: new Set(['hidden']),
  });
  expect(fitted[0]).toMatchObject({ position: { x: 1976, y: 2948 }, style: { width: 188, height: 136 } });
  expect(fitted[0].data).toBe(nodes[0].data);
});

test('a filtered-empty container keeps its own anchor and only the required chrome', () => {
  const nodes = [group('a'), member('aux', 'auxiliary', 4200, 5800, 'a')];
  const fitted = refitSubModelContainers(nodes, { boundingKinds: ['stock', 'flow'], anchorKinds: null });
  expect(fitted[0]).toMatchObject({ position: { x: 4176, y: 5748 }, style: { width: 160, height: 76 } });
  expect(fitted[0].data.interface).toBe(nodes[0].data.interface);
});

test('visible cross-owned docking remains a real constraint and no legitimate content is cut out', () => {
  const nodes = [group('a'), group('b'), member('stock', 'stock', 100, 200, 'a'),
    member('consumer', 'auxiliary', 2000, 3000, 'b'), member('chip', 'constant', 0, 0, 'a')];
  const docked = applySatelliteDocking(nodes, new Map([['chip', 'consumer']]));
  expect(fixedSubModels(docked, new Set())).toEqual(new Set(['a', 'b']));
  const fitted = refitSubModelContainers(docked);
  expect(fitted[0].style.width).toBeGreaterThan(1900);
  expect(fitted[0].style.height).toBeGreaterThan(2800);
  expect(fixedSubModels(docked, new Set(), new Set(), { boundingKinds: ['stock', 'flow', 'auxiliary'] })).toEqual(new Set());
});

test('real pins still fix a group when the pinned member is filtered out', () => {
  const nodes = [group('a'), member('stock', 'stock', 100, 200, 'a'), member('aux', 'auxiliary', 300, 400, 'a')];
  expect(fixedSubModels(nodes, new Set(['aux']), new Set(), { boundingKinds: ['stock'] })).toEqual(new Set(['a']));
});

test('chip bounds use fixed chip geometry rather than a stale full-node measurement', () => {
  const nodes = [group('a'), member('consumer', 'auxiliary', 100, 200, 'a'),
    member('chip', 'constant', 4000, 4000, 'a', { measured: { width: 76, height: 300 } })];
  const fitted = refitSubModelContainers(applySatelliteDocking(nodes, new Map([['chip', 'consumer']])));
  expect(fitted[0].style.height).toBe(84 + 6 + 22 + 48 + 28);
  expect(fitted[0].style.width).toBe(84 + 48);
});
