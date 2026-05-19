// Reference model library — Sprint S7
// 5 canonical System Dynamics models with validated parameters

export const referenceModels = [
  {
    id: 'ref-sir-epidemic',
    name: 'SIR Epidemic',
    description: 'Classic SIR epidemic model tracking Susceptible, Infected, and Recovered populations. Used for understanding disease spread dynamics and herd immunity thresholds.',
    stocks: [
      { id: 'susceptible', name: 'Susceptible', units: 'people', initialEquation: '9900', nonNegative: true, description: 'People who can catch the disease' },
      { id: 'infected', name: 'Infected', units: 'people', initialEquation: '100', nonNegative: true, description: 'People currently infected' },
      { id: 'recovered', name: 'Recovered', units: 'people', initialEquation: '0', nonNegative: true, description: 'People who have recovered and are immune' },
    ],
    flows: [
      { id: 'infections', name: 'Infections', units: 'people/time', equation: 'beta * Susceptible * Infected / total_population', sourceStockId: 'susceptible', destStockId: 'infected', biflow: false },
      { id: 'recoveries', name: 'Recoveries', units: 'people/time', equation: 'gamma * Infected', sourceStockId: 'infected', destStockId: 'recovered', biflow: false },
    ],
    auxiliaries: [
      { id: 'total_population', name: 'total_population', units: 'people', equation: 'Susceptible + Infected + Recovered', description: 'Total population (constant)' },
    ],
    constants: [
      { id: 'beta', name: 'beta', units: '1/time', value: 0.3, min: 0, max: 1, description: 'Infection rate parameter' },
      { id: 'gamma', name: 'gamma', units: '1/time', value: 0.1, min: 0, max: 1, description: 'Recovery rate parameter' },
    ],
    tableFunctions: [],
    causalLinks: [],
    goals: [
      { id: 'goal-peak', label: 'Peak infected < 5000', metric: 'Infected', target: 5000, operator: '<' },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: {
      stopTime: 100,
      dt: 0.1,
      integrationMethod: 'rk4',
      warmupPeriod: 0,
      seed: 42,
      stochasticTerms: false,
      outputVariables: ['susceptible', 'infected', 'recovered'],
    },
  },

  {
    id: 'ref-bass-diffusion',
    name: 'Bass Diffusion',
    description: 'Bass diffusion model for new product adoption. Tracks innovators and imitators adopting a new product over time. Matches Benchmark 7.',
    stocks: [
      { id: 'potential_adopters', name: 'Potential Adopters', units: 'people', initialEquation: '1000000', nonNegative: true, description: 'People who have not yet adopted' },
      { id: 'adopters', name: 'Adopters', units: 'people', initialEquation: '100', nonNegative: true, description: 'People who have adopted the product' },
    ],
    flows: [
      { id: 'adoptions', name: 'Adoptions', units: 'people/time', equation: '(p + q * Adopters / total_market) * Potential Adopters', sourceStockId: 'potential_adopters', destStockId: 'adopters', biflow: false },
    ],
    auxiliaries: [
      { id: 'total_market', name: 'total_market', units: 'people', equation: 'Potential Adopters + Adopters', description: 'Total addressable market' },
      { id: 'innovation_effect', name: 'innovation_effect', units: '1/time', equation: 'p', description: 'Effect of innovators' },
      { id: 'imitation_effect', name: 'imitation_effect', units: '1/time', equation: 'q * Adopters / total_market', description: 'Effect of imitators' },
    ],
    constants: [
      { id: 'p', name: 'p', units: '1/time', value: 0.01, min: 0, max: 1, description: 'Coefficient of innovation (external influence)' },
      { id: 'q', name: 'q', units: '1/time', value: 0.4, min: 0, max: 1, description: 'Coefficient of imitation (internal influence)' },
    ],
    tableFunctions: [],
    causalLinks: [],
    goals: [
      { id: 'goal-saturation', label: 'Saturation >95% by period 20', metric: 'Adopters', target: 950000, operator: '>' },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: {
      stopTime: 50,
      dt: 0.25,
      integrationMethod: 'rk4',
      warmupPeriod: 0,
      seed: 42,
      stochasticTerms: false,
      outputVariables: ['potential_adopters', 'adopters'],
    },
  },

  {
    id: 'ref-predator-prey',
    name: 'Predator-Prey (Lotka-Volterra)',
    description: 'Classic Lotka-Volterra predator-prey model showing oscillating populations. Matches Benchmark 6.',
    stocks: [
      { id: 'prey', name: 'Prey', units: 'animals', initialEquation: '1000', nonNegative: true, description: 'Prey population (e.g., rabbits)' },
      { id: 'predators', name: 'Predators', units: 'animals', initialEquation: '50', nonNegative: true, description: 'Predator population (e.g., foxes)' },
    ],
    flows: [
      { id: 'prey_births', name: 'Prey Births', units: 'animals/time', equation: 'alpha * Prey', sourceStockId: null, destStockId: 'prey', biflow: false },
      { id: 'predation', name: 'Predation', units: 'animals/time', equation: 'beta * Prey * Predators', sourceStockId: 'prey', destStockId: null, biflow: false },
      { id: 'predator_births', name: 'Predator Births', units: 'animals/time', equation: 'delta * predation', sourceStockId: null, destStockId: 'predators', biflow: false },
      { id: 'predator_deaths', name: 'Predator Deaths', units: 'animals/time', equation: 'gamma * Predators', sourceStockId: 'predators', destStockId: null, biflow: false },
    ],
    auxiliaries: [],
    constants: [
      { id: 'alpha', name: 'alpha', units: '1/time', value: 0.1, min: 0, max: 1, description: 'Prey birth rate' },
      { id: 'beta', name: 'beta', units: '1/(animals*time)', value: 0.001, min: 0, max: 0.01, description: 'Predation rate' },
      { id: 'delta', name: 'delta', units: 'dimensionless', value: 0.3, min: 0, max: 1, description: 'Predator efficiency' },
      { id: 'gamma', name: 'gamma', units: '1/time', value: 0.2, min: 0, max: 1, description: 'Predator death rate' },
    ],
    tableFunctions: [],
    causalLinks: [],
    goals: [
      { id: 'goal-stability', label: 'Bounded oscillations', metric: 'Prey', target: 5000, operator: '<' },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: {
      stopTime: 200,
      dt: 0.25,
      integrationMethod: 'rk4',
      warmupPeriod: 0,
      seed: 42,
      stochasticTerms: false,
      outputVariables: ['prey', 'predators'],
    },
  },

  {
    id: 'ref-inventory-oscillation',
    name: 'Inventory Oscillation',
    description: 'Supply chain / Beer Game style inventory management model. Shows oscillation and delay-induced instability.',
    stocks: [
      { id: 'inventory', name: 'Inventory', units: 'units', initialEquation: '100', nonNegative: true, description: 'Current inventory level' },
      { id: 'supply_line', name: 'Supply Line', units: 'units', initialEquation: '50', nonNegative: true, description: 'Goods in transit' },
    ],
    flows: [
      { id: 'shipment_rate', name: 'Shipment Rate', units: 'units/time', equation: 'MIN(inventory, supply_line / delivery_delay)', sourceStockId: 'inventory', destStockId: null, biflow: false },
      { id: 'production_start', name: 'Production Start', units: 'units/time', equation: 'desired_production', sourceStockId: null, destStockId: 'supply_line', biflow: false },
    ],
    auxiliaries: [
      { id: 'expected_demand', name: 'expected_demand', units: 'units/time', equation: '10', description: 'Expected customer demand' },
      { id: 'inventory_gap', name: 'inventory_gap', units: 'units', equation: 'desired_inventory - inventory', description: 'Gap between desired and actual inventory' },
      { id: 'desired_production', name: 'desired_production', units: 'units/time', equation: 'expected_demand + inventory_gap / adjustment_time', description: 'Desired production rate' },
    ],
    constants: [
      { id: 'desired_inventory', name: 'desired_inventory', units: 'units', value: 100, min: 0, max: 1000, description: 'Target inventory level' },
      { id: 'adjustment_time', name: 'adjustment_time', units: 'time', value: 8, min: 1, max: 50, description: 'Time to adjust inventory' },
      { id: 'delivery_delay', name: 'delivery_delay', units: 'time', value: 5, min: 1, max: 20, description: 'Delivery delay for supply line' },
    ],
    tableFunctions: [],
    causalLinks: [],
    goals: [
      { id: 'goal-inventory', label: 'Inventory > 50', metric: 'Inventory', target: 50, operator: '>' },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: {
      stopTime: 80,
      dt: 0.25,
      integrationMethod: 'rk4',
      warmupPeriod: 0,
      seed: 42,
      stochasticTerms: false,
      outputVariables: ['inventory', 'supply_line'],
    },
  },

  {
    id: 'ref-workforce-supply',
    name: 'Workforce Supply Chain',
    description: 'Workforce dynamics model tracking experienced workers and trainees. Shows hiring delays and training pipeline effects.',
    stocks: [
      { id: 'workforce', name: 'Workforce', units: 'workers', initialEquation: '1000', nonNegative: true, description: 'Experienced workforce' },
      { id: 'trainees', name: 'Trainees', units: 'workers', initialEquation: '200', nonNegative: true, description: 'Workers in training' },
    ],
    flows: [
      { id: 'hiring', name: 'Hiring', units: 'workers/time', equation: 'hiring_fraction * workforce_gap', sourceStockId: null, destStockId: 'trainees', biflow: false },
      { id: 'graduation', name: 'Graduation', units: 'workers/time', equation: 'trainees / training_time', sourceStockId: 'trainees', destStockId: 'workforce', biflow: false },
      { id: 'retirement', name: 'Retirement', units: 'workers/time', equation: 'retirement_rate * workforce', sourceStockId: 'workforce', destStockId: null, biflow: false },
    ],
    auxiliaries: [
      { id: 'workforce_gap', name: 'workforce_gap', units: 'workers', equation: 'desired_workforce - workforce', description: 'Gap between desired and actual workforce' },
    ],
    constants: [
      { id: 'desired_workforce', name: 'desired_workforce', units: 'workers', value: 1000, min: 0, max: 5000, description: 'Target workforce size' },
      { id: 'hiring_fraction', name: 'hiring_fraction', units: '1/time', value: 0.1, min: 0, max: 1, description: 'Fraction of gap hired per time' },
      { id: 'training_time', name: 'training_time', units: 'time', value: 2, min: 0.5, max: 10, description: 'Time to train new workers' },
      { id: 'retirement_rate', name: 'retirement_rate', units: '1/time', value: 0.05, min: 0, max: 0.5, description: 'Retirement rate' },
    ],
    tableFunctions: [],
    causalLinks: [],
    goals: [
      { id: 'goal-workforce', label: 'Workforce > 800', metric: 'Workforce', target: 800, operator: '>' },
    ],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: {
      stopTime: 50,
      dt: 0.5,
      integrationMethod: 'rk4',
      warmupPeriod: 0,
      seed: 42,
      stochasticTerms: false,
      outputVariables: ['workforce', 'trainees'],
    },
  },
]

export function getReferenceModel(id) {
  return referenceModels.find(m => m.id === id) || null
}

export function getReferenceModels() {
  return referenceModels.map(({ id, name, description }) => ({ id, name, description }))
}
