// Canonical reference models — all pass validateModel() with zero errors.
// Bass and Predator-Prey match benchmark parameters exactly.

export const referenceModels = [
  {
    id: 'ref-sir-epidemic',
    name: 'SIR Epidemic',
    description: 'Classic SIR (Susceptible-Infected-Recovered) epidemic model on a homogeneous population. Models disease spread through contact between susceptible and infected individuals.',
    stocks: [
      { id: 'susceptible', name: 'Susceptible', units: 'people', initialEquation: '10000', nonNegative: true, description: 'People who can be infected' },
      { id: 'infected', name: 'Infected', units: 'people', initialEquation: '100', nonNegative: true, description: 'People currently infected' },
      { id: 'recovered', name: 'Recovered', units: 'people', initialEquation: '0', nonNegative: true, description: 'People who have recovered and are immune' },
    ],
    flows: [
      { id: 'infection_rate', name: 'infection_rate', units: 'people/week', equation: 'beta * Susceptible * Infected / total_population', sourceStockId: 'susceptible', destStockId: 'infected', biflow: false },
      { id: 'recovery_rate', name: 'recovery_rate', units: 'people/week', equation: 'gamma * Infected', sourceStockId: 'infected', destStockId: 'recovered', biflow: false },
    ],
    auxiliaries: [
      { id: 'total_population', name: 'total_population', units: 'people', equation: 'Susceptible + Infected + Recovered', description: 'Total population (constant)' },
    ],
    constants: [
      { id: 'beta', name: 'beta', units: '1/week', value: 0.3, min: 0, max: 1, description: 'Transmission rate' },
      { id: 'gamma', name: 'gamma', units: '1/week', value: 0.1, min: 0, max: 1, description: 'Recovery rate' },
    ],
    tableFunctions: [], causalLinks: [], goals: [
      { id: 'goal-peak', label: 'Peak infected < 5000', metric: 'stock peak', variableId: 'infected', operator: '<', target: 5000 },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 100, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['susceptible', 'infected', 'recovered'] },
  },

  {
    id: 'ref-bass-diffusion',
    name: 'Bass Diffusion',
    description: 'Bass (1969) model of new product adoption. Captures both innovation (word of mass media) and imitation (word of mouth) adoption processes, producing the classic S-curve adoption pattern.',
    stocks: [
      { id: 'adopters', name: 'adopters', units: 'people', initialEquation: '0', nonNegative: true, description: 'Cumulative adopters' },
      { id: 'non_adopters', name: 'non_adopters', units: 'people', initialEquation: '10000', nonNegative: true, description: 'Potential adopters remaining' },
    ],
    flows: [
      { id: 'adoptionRate', name: 'adoptionRate', units: 'people/period', equation: '(p + q * adopters / MSize) * non_adopters', sourceStockId: 'non_adopters', destStockId: 'adopters', biflow: false },
    ],
    auxiliaries: [],
    constants: [
      { id: 'p', name: 'p', units: '1/period', value: 0.03, min: 0, max: 0.1, description: 'Innovation coefficient' },
      { id: 'q', name: 'q', units: '1/period', value: 0.38, min: 0, max: 1, description: 'Imitation coefficient' },
      { id: 'MSize', name: 'MSize', units: 'people', value: 10000, min: 1000, max: 100000, description: 'Total market size' },
    ],
    tableFunctions: [], causalLinks: [], goals: [
      { id: 'goal-sat', label: 'Saturation ≥95% by period 20', metric: 'stock final value', variableId: 'adopters', operator: '>=', target: 9500 },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 30, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['adopters', 'non_adopters', 'adoptionRate'] },
  },

  {
    id: 'ref-predator-prey',
    name: 'Predator-Prey (Lotka-Volterra)',
    description: 'Classic Lotka-Volterra predator-prey dynamics. Demonstrates how interacting populations produce sustained oscillations — a reinforcing loop (prey growth) and a balancing loop (predation).',
    stocks: [
      { id: 'prey', name: 'prey', units: 'animals', initialEquation: '100', nonNegative: false, description: 'Prey population' },
      { id: 'predator', name: 'predator', units: 'animals', initialEquation: '20', nonNegative: false, description: 'Predator population' },
    ],
    flows: [
      { id: 'preyGrowth', name: 'preyGrowth', units: 'animals/time', equation: 'alpha * prey', sourceStockId: null, destStockId: 'prey', biflow: false },
      { id: 'predation', name: 'predation', units: 'animals/time', equation: 'beta * prey * predator', sourceStockId: 'prey', destStockId: null, biflow: false },
      { id: 'predatorGrowth', name: 'predatorGrowth', units: 'animals/time', equation: 'delta * prey * predator', sourceStockId: null, destStockId: 'predator', biflow: false },
      { id: 'predatorDeath', name: 'predatorDeath', units: 'animals/time', equation: 'gamma * predator', sourceStockId: 'predator', destStockId: null, biflow: false },
    ],
    auxiliaries: [],
    constants: [
      { id: 'alpha', name: 'alpha', units: '1/time', value: 1.0 },
      { id: 'beta', name: 'beta', units: '1/(animals*time)', value: 0.1 },
      { id: 'delta', name: 'delta', units: '1/(animals*time)', value: 0.075 },
      { id: 'gamma', name: 'gamma', units: '1/time', value: 1.5 },
    ],
    tableFunctions: [], causalLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 200, dt: 0.05, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['prey', 'predator'] },
  },

  {
    id: 'ref-inventory-oscillation',
    name: 'Inventory Oscillation (Beer Game)',
    description: 'Supply chain inventory model based on the Beer Game. Demonstrates how delays in ordering and supply chains cause oscillation and amplification of demand fluctuations (the bullwhip effect).',
    stocks: [
      { id: 'inventory', name: 'inventory', units: 'units', initialEquation: '100', nonNegative: true, description: 'Current stock level' },
      { id: 'supply_line', name: 'supply_line', units: 'units', initialEquation: '50', nonNegative: true, description: 'Units on order, not yet received' },
    ],
    flows: [
      { id: 'shipment_rate', name: 'shipment_rate', units: 'units/week', equation: 'MIN(inventory, supply_line / delivery_delay)', sourceStockId: 'inventory', destStockId: null, biflow: false },
      { id: 'production', name: 'production', units: 'units/week', equation: 'MAX(0, expected_demand + (desired_inventory - inventory) / adjustment_time - supply_line / delivery_delay)', sourceStockId: null, destStockId: 'supply_line', biflow: false },
      { id: 'receipts', name: 'receipts', units: 'units/week', equation: 'supply_line / delivery_delay', sourceStockId: 'supply_line', destStockId: 'inventory', biflow: false },
    ],
    auxiliaries: [
      { id: 'expected_demand', name: 'expected_demand', units: 'units/week', equation: '10', description: 'Forecast demand rate' },
    ],
    constants: [
      { id: 'desired_inventory', name: 'desired_inventory', units: 'units', value: 100 },
      { id: 'adjustment_time', name: 'adjustment_time', units: 'week', value: 8 },
      { id: 'delivery_delay', name: 'delivery_delay', units: 'week', value: 5 },
    ],
    tableFunctions: [], causalLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 80, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['inventory', 'supply_line'] },
  },

  {
    id: 'ref-workforce-supply',
    name: 'Workforce Supply Chain',
    description: 'Human resource pipeline model showing how hiring, training, and retirement flows affect workforce capacity over time. Illustrates the delay between hiring decisions and productive workforce capacity.',
    stocks: [
      { id: 'workforce', name: 'workforce', units: 'people', initialEquation: '1000', nonNegative: true, description: 'Experienced, productive employees' },
      { id: 'trainees', name: 'trainees', units: 'people', initialEquation: '200', nonNegative: true, description: 'Employees in training' },
    ],
    flows: [
      { id: 'hiring', name: 'hiring', units: 'people/year', equation: 'MAX(0, hiring_fraction * (desired_workforce - workforce))', sourceStockId: null, destStockId: 'trainees', biflow: false },
      { id: 'graduation', name: 'graduation', units: 'people/year', equation: 'trainees / training_time', sourceStockId: 'trainees', destStockId: 'workforce', biflow: false },
      { id: 'retirement', name: 'retirement', units: 'people/year', equation: 'retirement_rate * workforce', sourceStockId: 'workforce', destStockId: null, biflow: false },
    ],
    auxiliaries: [],
    constants: [
      { id: 'desired_workforce', name: 'desired_workforce', units: 'people', value: 1000 },
      { id: 'hiring_fraction', name: 'hiring_fraction', units: '1/year', value: 0.1 },
      { id: 'training_time', name: 'training_time', units: 'years', value: 2 },
      { id: 'retirement_rate', name: 'retirement_rate', units: '1/year', value: 0.05 },
    ],
    tableFunctions: [], causalLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 50, dt: 0.5, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['workforce', 'trainees'] },
  },

  {
    id: 'ref-thermostat',
    name: 'Thermostat',
    description: 'Threshold-controlled heating model over a 24-hour day: a heater switches on whenever room temperature drops below the setpoint, while heat continuously leaks out to an ambient temperature that swings colder overnight and warmer in the afternoon. Exercises comparison operators (<, >, etc.) via IF_THEN_ELSE and table-driven exogenous forcing via LOOKUP. All temperatures in Centigrade (degC).',
    stocks: [
      { id: 'room_temperature', name: 'room_temperature', units: 'degC', initialEquation: '18', nonNegative: false, description: 'Current room temperature' },
    ],
    flows: [
      { id: 'heating_flow', name: 'heating_flow', units: 'degC/hr', equation: 'IF_THEN_ELSE(room_temperature < setpoint, heater_power, 0)', sourceStockId: null, destStockId: 'room_temperature', biflow: false },
      { id: 'heat_loss_flow', name: 'heat_loss_flow', units: 'degC/hr', equation: 'heat_loss_rate * (room_temperature - ambient_temperature)', sourceStockId: 'room_temperature', destStockId: null, biflow: false },
    ],
    auxiliaries: [
      { id: 'ambient_temperature', name: 'ambient_temperature', units: 'degC', equation: 'LOOKUP(ambient_temp_table, TIME)', description: 'Outside temperature over the day — coldest before dawn, warmest mid-afternoon' },
    ],
    constants: [
      { id: 'setpoint', name: 'setpoint', units: 'degC', value: 20, description: 'Desired room temperature' },
      { id: 'heater_power', name: 'heater_power', units: 'degC/hr', value: 3, description: 'Heating rate when the heater is on' },
      { id: 'heat_loss_rate', name: 'heat_loss_rate', units: '1/hr', value: 0.15, description: 'Fractional heat loss to ambient' },
    ],
    tableFunctions: [
      {
        id: 'ambient_temp_table', name: 'ambient_temp_table', inputVariableId: null, outputUnits: 'degC', interpolation: 'linear',
        xyData: [
          { x: 0, y: 9 }, { x: 1, y: 8 }, { x: 2, y: 7.5 }, { x: 3, y: 7 }, { x: 4, y: 6.5 }, { x: 5, y: 6.5 },
          { x: 6, y: 7 }, { x: 7, y: 8 }, { x: 8, y: 10 }, { x: 9, y: 12 }, { x: 10, y: 14 }, { x: 11, y: 16 },
          { x: 12, y: 17.5 }, { x: 13, y: 18.5 }, { x: 14, y: 19 }, { x: 15, y: 19 }, { x: 16, y: 18.5 }, { x: 17, y: 17 },
          { x: 18, y: 15 }, { x: 19, y: 13 }, { x: 20, y: 11.5 }, { x: 21, y: 10.5 }, { x: 22, y: 10 }, { x: 23, y: 9.5 }, { x: 24, y: 9 },
        ],
      },
    ],
    causalLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 24, dt: 0.1, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['room_temperature', 'ambient_temperature'] },
  },

  {
    id: 'ref-order-fulfillment',
    name: 'Order Fulfillment Delays',
    description: 'Demonstrates the difference between an information delay (demand forecasting, via SMOOTH) and a material delay (shipping lead time, via DELAY3). Customer demand steps up partway through the run; because the forecast and the shipments both lag, inventory dips well below target before recovering — the classic delay-induced overshoot seen in real supply chains.',
    stocks: [
      { id: 'inventory', name: 'inventory', units: 'units', initialEquation: '600', nonNegative: false, description: 'Stock on hand (goes negative if demand outpaces shipments, representing backlog)' },
    ],
    flows: [
      { id: 'shipments_received', name: 'shipments_received', units: 'units/week', equation: 'DELAY3(orders_placed, shipping_delay)', sourceStockId: null, destStockId: 'inventory', biflow: false },
      { id: 'sales', name: 'sales', units: 'units/week', equation: 'customer_demand', sourceStockId: 'inventory', destStockId: null, biflow: false },
    ],
    auxiliaries: [
      { id: 'customer_demand', name: 'customer_demand', units: 'units/week', equation: 'base_demand + STEP(demand_increase, step_time)', description: 'Actual demand — steps up partway through the run' },
      { id: 'perceived_demand', name: 'perceived_demand', units: 'units/week', equation: 'SMOOTH(customer_demand, demand_smoothing_time)', description: 'Forecast demand — lags actual demand (information delay)' },
      { id: 'orders_placed', name: 'orders_placed', units: 'units/week', equation: 'MAX(0, perceived_demand + (desired_inventory - inventory) / adjustment_time)', description: 'Orders placed with the supplier: forecast demand plus an inventory correction' },
    ],
    constants: [
      { id: 'base_demand', name: 'base_demand', units: 'units/week', value: 100, description: 'Starting demand level' },
      { id: 'demand_increase', name: 'demand_increase', units: 'units/week', value: 50, description: 'Size of the demand step' },
      { id: 'step_time', name: 'step_time', units: 'week', value: 30, description: 'When customer demand steps up' },
      { id: 'demand_smoothing_time', name: 'demand_smoothing_time', units: 'week', value: 4, description: 'Information delay: how slowly the forecast catches up to actual demand' },
      { id: 'shipping_delay', name: 'shipping_delay', units: 'week', value: 6, description: 'Material delay: lead time from order placed to shipment received' },
      { id: 'desired_inventory', name: 'desired_inventory', units: 'units', value: 600, description: 'Target inventory level' },
      { id: 'adjustment_time', name: 'adjustment_time', units: 'week', value: 8, description: 'How aggressively orders correct an inventory gap' },
    ],
    tableFunctions: [], causalLinks: [], goals: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 80, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 20, seed: null, stochasticTerms: false, outputVariables: ['inventory', 'customer_demand', 'perceived_demand', 'orders_placed', 'shipments_received'] },
  },
];
