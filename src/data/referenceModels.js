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
    id: 'ref-fit-to-data-walkthrough',
    name: 'Fit to Data Walkthrough: Meal-Kit Adoption',
    description: 'A worked example of Run → Fit to data. A new meal-kit service launches in a region of 50,000 households; the model (Bass diffusion) has 12 quarterly sales figures attached as evidence, but its two adoption rates start deliberately wrong. Follow the notes to see the fit, let calibration find better rates, and check the result.',
    notes: `## What this example is for

It walks through **Run → Fit to data** from start to finish: comparing a model with real data, searching for better values, and checking the result. It takes about five minutes.

**The situation.** A meal-kit service launched in a region of **50,000 households**. Sales records give the number of customers every three months for three years. The model explains growth with two rates:

- **advertising_effect**: the share of remaining households who sign up each month because of advertising, independent of anyone else.
- **word_of_mouth**: how strongly existing customers bring in new ones.

Both start as rough guesses (0.015 and 0.1), and they are wrong. The market size is known, so it stays fixed.

The sales figures live in **Design → Define → Evidence** ("Quarterly sales records"), attached to **customers**. That attachment is what Fit to data compares against.

## Step 1: Run the model

Open **Run** and press **Run**. The customer curve rises, but too early and too gently.

## Step 2: See how far off it is

Open **Run → Fit to data**. The verdict reads something like *"the model is typically 52% away from the data — not a good fit yet"*. The **Data vs model** chart shows why: the model gains customers too fast at first and too slowly later, so it misses the data's steep S-shaped take-off.

Click **Show the numbers** if you want RMSE, MAE, MAPE and R².

## Step 3: Let the model find better rates

Scroll down to **Improve the fit** and tick **advertising_effect** and **word_of_mouth**. Their search ranges are already set: 0–0.05 and 0–1. Leave **market_size** unticked, because it is known.

Press **Find better values**. Loop re-runs the model a few hundred times with different rates and keeps the pair that matches the sales figures best.

You should get **advertising_effect ≈ 0.0040** and **word_of_mouth ≈ 0.20**, with the typical gap falling from about **52% to about 2%**.

## Step 4: Apply and check

Press **Apply these values to the model**, then **Re-run and check the fit**. The verdict now reads *"typically 2% away from the data — a close fit"*, and the model line sits on the data points.

## What to take from it

- **A good fit is not proof.** It shows these rates are consistent with this data. Before relying on them, check they are believable: is 0.4% of households a month signing up from advertising alone plausible?
- **Only fit what you don't know.** Fixing market_size from outside knowledge keeps the search honest. Fitting everything at once can find odd combinations that match the data for the wrong reasons.
- **The data only covers what happened.** The fitted model is most trustworthy inside the range it was fitted to: three years, one region.
- **To try it again**, set the two rates back to 0.015 and 0.1 in Define, or change them to anything you like, and repeat steps 1–4.

*The sales figures are illustrative, generated from known rates plus a little noise, so you can see calibration recover them.*`,
    stocks: [
      { id: 'potential_customers', name: 'potential_customers', units: 'households', initialEquation: '50000', nonNegative: true, description: 'Households in the region that have not signed up yet' },
      { id: 'customers', name: 'customers', units: 'households', initialEquation: '0', nonNegative: true, description: 'Households that have signed up (compared with the sales records)' },
    ],
    flows: [
      { id: 'adoption', name: 'adoption', units: 'households/month', equation: '(advertising_effect + word_of_mouth * customers / market_size) * potential_customers', sourceStockId: 'potential_customers', destStockId: 'customers', biflow: false, description: 'New sign-ups each month: from advertising, plus word of mouth from existing customers' },
    ],
    auxiliaries: [],
    constants: [
      { id: 'advertising_effect', name: 'advertising_effect', units: '1/month', value: 0.015, min: 0, max: 0.05, description: 'Share of remaining households signing up each month because of advertising (deliberately a rough guess — calibrate me)' },
      { id: 'word_of_mouth', name: 'word_of_mouth', units: '1/month', value: 0.1, min: 0, max: 1, description: 'Strength of word of mouth from existing customers (deliberately a rough guess — calibrate me)' },
      { id: 'market_size', name: 'market_size', units: 'households', value: 50000, description: 'Households in the launch region (known — not calibrated)' },
    ],
    tableFunctions: [], causalLinks: [], goals: [],
    evidence: [
      {
        id: 'ev-quarterly-sales', type: 'data', description: 'Quarterly sales records: customers at the end of each quarter',
        source: 'Illustrative data for this walkthrough', strength: 0.8,
        dataPoints: [
          { time: 3, value: 850 }, { time: 6, value: 2180 }, { time: 9, value: 4800 }, { time: 12, value: 8410 },
          { time: 15, value: 14460 }, { time: 18, value: 20920 }, { time: 21, value: 29770 }, { time: 24, value: 35580 },
          { time: 27, value: 41820 }, { time: 30, value: 44050 }, { time: 33, value: 47700 }, { time: 36, value: 48020 },
        ],
      },
    ],
    assumptions: [],
    backingLinks: [
      { id: 'bl-quarterly-sales', recordType: 'evidence', recordId: 'ev-quarterly-sales', targetType: 'stock', targetId: 'customers' },
    ],
    referenceModes: [],
    graph: { nodes: {}, edges: [] },
    experimentDefaults: { stopTime: 36, dt: 0.25, timeUnit: 'months', integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['customers', 'potential_customers', 'adoption'] },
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
    description: 'Thermostat-controlled heating model over a 24-hour day. The heater is off at the setpoint, turns up in proportion as the room cools below it, and runs flat out one proportional band (1 degC) below it, while heat continuously leaks out to an ambient temperature that swings colder overnight and warmer in the afternoon. A proportional thermostat, rather than an on/off switch, means the heater does not flip on and off every time step: the room settles just under the setpoint and the results do not depend on the step size. Narrow the proportional band towards zero to see an on/off switch chatter. Exercises clamping with MIN and MAX and table-driven exogenous forcing via LOOKUP. All temperatures in Centigrade (degC).',
    stocks: [
      { id: 'room_temperature', name: 'room_temperature', units: 'degC', initialEquation: '18', nonNegative: false, description: 'Current room temperature' },
    ],
    flows: [
      { id: 'heating_flow', name: 'heating_flow', units: 'degC/hr', equation: 'heater_power * heater_output', sourceStockId: null, destStockId: 'room_temperature', biflow: false, description: 'Heat the heater adds: its full power scaled by how far it is turned up' },
      { id: 'heat_loss_flow', name: 'heat_loss_flow', units: 'degC/hr', equation: 'heat_loss_rate * (room_temperature - ambient_temperature)', sourceStockId: 'room_temperature', destStockId: null, biflow: false },
    ],
    auxiliaries: [
      { id: 'ambient_temperature', name: 'ambient_temperature', units: 'degC', equation: 'LOOKUP(ambient_temp_table, TIME)', description: 'Outside temperature over the day — coldest before dawn, warmest mid-afternoon' },
      { id: 'heater_demand', name: 'heater_demand', units: '1', equation: '(setpoint - room_temperature) / proportional_band', description: 'How far the room is below the setpoint, measured in proportional bands: 0 at the setpoint, 1 a full band below it. Negative when the room is warmer than the setpoint' },
      { id: 'heater_output', name: 'heater_output', units: '1', equation: 'MIN(1, MAX(0, heater_demand))', description: 'How far the heater is turned up, from 0 (off) to 1 (full power): the demand, kept within what the heater can do' },
    ],
    constants: [
      { id: 'setpoint', name: 'setpoint', units: 'degC', value: 20, description: 'Desired room temperature; the heater is off at or above it' },
      { id: 'heater_power', name: 'heater_power', units: 'degC/hr', value: 3, description: 'Heating rate when the heater is on' },
      { id: 'heat_loss_rate', name: 'heat_loss_rate', units: '1/hr', value: 0.15, description: 'Fractional heat loss to ambient' },
      { id: 'proportional_band', name: 'proportional_band', units: 'degC', value: 1, min: 0.01, max: 4, description: 'How many degrees below the setpoint the heater reaches full power; it turns down in proportion as the room warms and is off at the setpoint. A narrower band controls more tightly; a band close to zero brings back an on/off switch that chatters at the step size' },
    ],
    tableFunctions: [
      {
        id: 'ambient_temp_table', name: 'ambient_temp_table', inputVariableId: null, outputUnits: 'degC', interpolation: 'linear',
        description: 'Seasonal outdoor air temperature driving the building heat balance.',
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

  {
    id: 'ref-population-collapse',
    name: 'Population Collapse',
    description: 'Overshoot-and-collapse world population model, calibrated to real 1950–2026 data (2.48B → ~8.1B, within ~1% of actual at every checkpoint). Population grows on "Adequacy of the Ecosystem to Support Continued Growth" (headroom below Carrying Capacity), while per-person resource consumption depletes the Resource Base — which drags Carrying Capacity down until population overshoots it and collapses around the 2070s. Two sub-models (Pop and Resources) linked by the Effect of Resources table and an XIDZ carrying-capacity ratio.',
    notes: `## What this model shows

An overshoot-and-collapse scenario for world population: growth is sustainable while resources remain abundant, but the population overshoots what the shrinking resource base can carry and then collapses. The model is calibrated to real 1950-2026 data (2.48B to ~8.1B people, within ~1% of actual at every checkpoint); under the default settings the peak and collapse land around the 2070s.

## How it works

Two coupled sub-models, one fast stock (**Population**) and one slow stock (**Actual Resource Base**).

**Pop sub-model**

- **Population** grows through **Net Growth**, the product of population and a growth rate that shrinks as the ecosystem fills up.
- **Fractional net growth rate** = *Baseline Fractional Growth Rate* x *Adequacy of the Ecosystem to Support Continued Growth*. The adequacy term is 1 - (Population / Carrying Capacity): with lots of headroom it sits near 1 and growth runs near its baseline; once population meets or exceeds carrying capacity it turns zero and then negative, so growth stalls and then reverses.

**Resources sub-model**

- **Actual Resource Base** is drained by **Resource Consumption** = Population x *Effect of Resources* x *Baseline Annual Consumption per Person*.
- **Carrying Capacity** is not a stock - it is derived from the resource base: XIDZ(Resource Base, Desired Consumption per Person, 0), i.e. "how many people can the remaining resources support at the current per-person drawdown?".
- **Effect of Resources** is a lookup table on **Ratio of Actual to Initial Resource Base** (the fraction of the original resource base still remaining). The curve stays near 1 while resources are abundant and only drops sharply once the base is severely depleted - a soft rationing or conservation response.

## The underlying thinking

**Why it collapses.** Carrying capacity is not fixed; it moves with the resource stock. Population can grow far faster than the resource base can shrink, so the system is set up to overshoot: the population keeps growing while the resources that set the ceiling quietly drain away. The moment the resource base falls below what the current population needs, carrying capacity drops below population, and the same growth engine that built the peak now drives it down - far faster than it rose.

**Two feedback loops fight over the run.**

- A **balancing loop**: population growth fills the headroom below carrying capacity, which slows further growth (classic logistic-style stabilisation). This dominates early on.
- A **reinforcing loop**: consumption depletes resources, carrying capacity falls, headroom turns negative, and population declines even while depletion continues. This wins late in the run and produces the characteristic peak-then-collapse shape.

**Calibration choices.** Initial values are the real 1950 numbers. The 2.7% per year baseline growth rate reproduces the observed ~2%/yr peak of the 1960s. **Desired Years of Resources** (275 years) sets the per-person drawdown that places carrying capacity so the trajectory tracks the real population through 2026. The **Effect of Resources** curve is deliberately flat until the resource base drops below roughly a third of its initial value, so the model does not throttle consumption before scarcity actually bites.

## Things to try

- Raise or lower **Desired Years of Resources** and watch when (or whether) the collapse arrives - it directly sets the sustainable ceiling.
- Edit the **Effect of Resources** curve to model aggressive conservation and see how late an intervention still avoids collapse.
- Extend **stopTime** past 150 years to see how the system settles after the crash.`,
    stocks: [
      { id: 'population', name: 'Population', units: 'people', initialEquation: '"Initial Population"', nonNegative: false, subModelId: 'pop', description: 'World population, starting at the real 1950 value (2.48B)' },
      { id: 'resource_base', name: 'Actual Resource Base', units: 'resources', initialEquation: '"Initial Resource Base"', nonNegative: false, subModelId: 'resources', description: 'Stock of available resources, drained by per-person consumption' },
    ],
    flows: [
      { id: 'net_growth', name: 'Net Growth', units: 'people/year', equation: 'Population*"Fractional net growth rate"', sourceStockId: null, destStockId: 'population', biflow: false, subModelId: 'pop', description: 'Population change driven by the ecosystem-constrained growth rate' },
      { id: 'resource_consumption', name: 'Resource Consumption', units: 'resources/year', equation: 'Population*"Effect of Resources"*"Baseline Annual Consumption per Person"', sourceStockId: 'resource_base', destStockId: null, biflow: false, subModelId: 'resources', description: 'Depletion of the resource base by the whole population' },
    ],
    auxiliaries: [
      { id: 'fractional_net_growth_rate', name: 'Fractional net growth rate', units: '1/year', equation: '"Baseline Fractional Growth Rate"*"Adequacy of  the Ecosystem to Support Continued Growth"', subModelId: 'pop', description: 'Per-person annual growth, damped as population approaches carrying capacity' },
      { id: 'ratio_population_carrying', name: 'Ratio of Population to Carrying Capacity', units: '1', equation: 'Population/"Carrying Capacity"', subModelId: 'pop', description: 'How full the ecosystem is: >1 means overshoot' },
      { id: 'adequacy_ecosystem', name: 'Adequacy of  the Ecosystem to Support Continued Growth', units: '1', equation: '1-"Ratio of Population to Carrying Capacity"', subModelId: 'pop', description: 'Remaining headroom below carrying capacity; negative past the peak' },
      { id: 'carrying_capacity', name: 'Carrying Capacity', units: 'people', equation: 'XIDZ("Actual Resource Base","Desired Resource Consumption Per Person",0)', subModelId: 'resources', description: 'Population the current resource base can sustain' },
      { id: 'ratio_resource_base', name: 'Ratio of Actual to Initial Resource Base', units: '1', equation: '"Actual Resource Base"/"Initial Resource Base"', subModelId: 'resources', description: 'Resource depletion ratio feeding the Effect of Resources table' },
      { id: 'desired_consumption_per_person', name: 'Desired Resource Consumption Per Person', units: 'resources/person', equation: '"Baseline Annual Consumption per Person"*"Desired Years of Resources"', subModelId: 'resources', description: 'Per-person resource demand; dividing the resource base by this yields carrying capacity' },
    ],
    constants: [
      { id: 'baseline_fractional_growth_rate', name: 'Baseline Fractional Growth Rate', units: '1/year', value: 0.027, subModelId: 'pop', description: 'Maximum growth rate with ample ecosystem headroom (calibrated to the real ~2%/yr 1960s peak)' },
      { id: 'desired_years_of_resources', name: 'Desired Years of Resources', units: 'years', value: 275, subModelId: 'resources', description: 'Reserve target per person; sets carrying capacity near ~13B (calibrated to UN projections)' },
      { id: 'initial_resource_base', name: 'Initial Resource Base', units: 'resources', value: 25000000000, subModelId: 'resources', description: 'Starting resource stock (arbitrary scale)' },
      { id: 'baseline_annual_consumption', name: 'Baseline Annual Consumption per Person', units: 'resources/(person*year)', value: 0.007, subModelId: 'resources', description: 'Per-person resource drawdown rate' },
      { id: 'initial_population', name: 'Initial Population', units: 'people', value: 2477674732, subModelId: 'pop', description: 'Real world population in 1950' },
    ],
    tableFunctions: [
      {
        id: 'effect_of_resources', name: 'Effect of Resources', inputVariableId: 'ratio_resource_base', outputUnits: '1', interpolation: 'linear',
        description: 'Multiplier on per-capita resource drawdown as the remaining resource base falls - deliberately flat until the base drops below roughly a third of its initial value, so consumption is not throttled before scarcity bites.',
        xyData: [
          { x: 0, y: 0 }, { x: 0.1, y: 0.63 }, { x: 0.2, y: 0.86 }, { x: 0.3, y: 0.95 }, { x: 0.4, y: 0.98 },
          { x: 0.5, y: 0.99 }, { x: 0.6, y: 0.997 }, { x: 0.7, y: 0.999 }, { x: 0.8, y: 0.999 }, { x: 0.9, y: 0.999 }, { x: 1, y: 1 },
        ],
      },
    ],
    causalLinks: [], goals: [],
    subModels: [
      { id: 'pop', name: 'Pop', color: '#3498DB', headlineVariableId: null },
      { id: 'resources', name: 'Resources', color: '#1ABC9C', headlineVariableId: null },
    ],
    graph: {
      nodes: {
        population: { x: 297.4706093880354, y: -56.96134493911876 },
        resource_base: { x: 339.6898194732877, y: -220.70751576525097 },
        net_growth: { x: 700.1052616886165, y: -60.076611106360815 },
        resource_consumption: { x: 546.7218447994107, y: -367.72749603608804 },
        fractional_net_growth_rate: { x: 723.1350929605716, y: 83.41407775741493 },
        ratio_population_carrying: { x: 67.49034821161412, y: -70.9452114872802 },
        adequacy_ecosystem: { x: -138.42213463535188, y: 18.837866455478533 },
        carrying_capacity: { x: -279.28207322426647, y: -285.6396289288856 },
        ratio_resource_base: { x: 64.39446749387722, y: -405.80244170320657 },
        desired_consumption_per_person: { x: -70.29068831755367, y: -564.1078135485157 },
        baseline_fractional_growth_rate: { x: 542.9947727938106, y: 152.14149295944213 },
        initial_resource_base: { x: 236.80814467924776, y: -369.2471015318796 },
        baseline_annual_consumption: { x: 197.21163121333672, y: -537.8992745506507 },
        desired_years_of_resources: { x: 39.01873551217161, y: -302.82363259756517 },
        initial_population: { x: 298.516636971488, y: 153.47885217152407 },
        effect_of_resources: { x: 393.45557583702987, y: -521.1868832109601 },
      },
      structureNodes: {
        population: { x: 285.5, y: 45.5 },
        resource_base: { x: 123, y: -170.5 },
        net_growth: { x: -27.5, y: 25 },
        resource_consumption: { x: 357, y: -176.5 },
      },
      subModelLayout: { pop: { collapsed: false }, resources: { collapsed: false } },
      edges: [],
    },
    experimentDefaults: { stopTime: 150, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['population', 'resource_base', 'net_growth', 'carrying_capacity'] },
  },

  {
    id: 'ref-two-segment-customers',
    name: 'Two-Segment Customers',
    description: 'A customer base split into East and West. One apply-to-all equation grows both segments; the differences live in subscripted constants, and a single scalar total is computed once with SUM. The template shows the segment pattern the book recommends: one equation, per-segment parameters, a total referenced rather than recomputed, and a conservation check.',
    notes: `## What this example is for

A segmented model should not become one copy of the model per segment. This template shows the pattern:

- **One equation, applied to every element.** \`new_customers = customers * growth_rate\` is written once. East and West use the same equation.
- **Differences are parameters.** \`initial_customers\` and \`growth_rate\` are subscripted constants with one value per region. To change West's growth, change its value — not the equation.
- **The opening balance is a named step.** The stock starts from \`opening_customers\`, a helper auxiliary with its own description, rather than from a bare constant. The starting formula reads as a step, and each step can carry its own description and evidence.
- **The total is computed once.** \`total_customers = SUM(customers)\` is a scalar auxiliary. Reports and goals reference it; no segment equation recomputes the total.
- **The model proves the total.** The Tests tab carries a conservation check, **Total = sum of segments**, and a per-element goal for East. Add a second segment with Define → Subscripts and the editor asks how to seed its values instead of leaving them at 0.

- **Evidence lives with the segment.** The East and West CRM series are attached to \`customers[East]\` and \`customers[West]\`, so Run → Fit to data scores each region separately. A whole-variable record on a subscripted variable is reported as ambiguous, not merged.

Try: open Run → Tests to see the conservation check and the per-element goal; change West's \`growth_rate\` in Define; run again. The total and the segment chart move together.`,
    subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
    stocks: [
      {
        id: 'customers',
        name: 'customers',
        units: 'people',
        initialEquation: 'opening_customers',
        subscripts: ['region'],
        nonNegative: true,
        description: 'Customers in each region. The same equation and the same stock definition apply to both.',
      },
    ],
    flows: [
      {
        id: 'new_customers',
        name: 'new_customers',
        units: 'people/year',
        equation: 'customers * growth_rate',
        sourceStockId: null,
        destStockId: 'customers',
        subscripts: ['region'],
        description: 'New customers in each region: the same equation for every element.',
      },
    ],
    auxiliaries: [
      {
        id: 'opening_customers',
        name: 'opening_customers',
        units: 'people',
        equation: 'initial_customers',
        subscripts: ['region'],
        description: 'Named initial step: the customers each region starts with. The stock names this step rather than a bare constant, so the starting formula reads as a described step.',
      },
      {
        id: 'total_customers',
        name: 'total_customers',
        units: 'people',
        equation: 'SUM(customers)',
        description: 'The total, computed once and referenced by the goals and reports. It is not recomputed inside each segment.',
      },
    ],
    constants: [
      {
        id: 'initial_customers',
        name: 'initial_customers',
        units: 'people',
        value: { East: 1200, West: 800 },
        subscripts: ['region'],
        min: 0,
        description: 'Customers at the start, one value per region. This is where a segment difference belongs.',
      },
      {
        id: 'growth_rate',
        name: 'growth_rate',
        units: '1/year',
        value: { East: 0.08, West: 0.05 },
        subscripts: ['region'],
        min: 0,
        max: 0.5,
        displayAsPercent: true,
        description: 'Annual growth rate, one value per region. West grows more slowly than East.',
      },
    ],
    tableFunctions: [],
    causalLinks: [],
    subModels: [],
    referenceModes: [],
    evidence: [
      {
        id: 'ev-east-customers',
        type: 'data',
        description: 'East customer counts from the regional CRM, at the start and every two years.',
        source: 'Regional CRM',
        strength: 0.8,
        dateCaptured: '2026-10-01',
        dataPoints: [
          { time: 0, value: 1200 }, { time: 2, value: 1408 }, { time: 4, value: 1653 },
          { time: 6, value: 1939 }, { time: 8, value: 2275 }, { time: 10, value: 2671 },
        ],
      },
      {
        id: 'ev-west-customers',
        type: 'data',
        description: 'West customer counts from the regional CRM, at the start and every two years.',
        source: 'Regional CRM',
        strength: 0.7,
        dateCaptured: '2026-10-01',
        dataPoints: [
          { time: 0, value: 800 }, { time: 2, value: 884 }, { time: 4, value: 977 },
          { time: 6, value: 1080 }, { time: 8, value: 1193 }, { time: 10, value: 1319 },
        ],
      },
    ],
    assumptions: [],
    backingLinks: [
      { id: 'bl-east-customers', recordType: 'evidence', recordId: 'ev-east-customers', targetType: 'stock', targetId: 'customers', element: 'East' },
      { id: 'bl-west-customers', recordType: 'evidence', recordId: 'ev-west-customers', targetType: 'stock', targetId: 'customers', element: 'West' },
    ],
    goals: [
      {
        id: 'goal-east-customers',
        label: 'East reaches 2,500 customers',
        variableId: 'customers',
        element: 'East',
        metric: 'stock final value',
        operator: '>=',
        target: 2500,
      },
      {
        id: 'goal-total-customers',
        label: 'Total reaches 3,500 customers',
        variableId: 'total_customers',
        metric: 'auxiliary final',
        operator: '>=',
        target: 3500,
      },
    ],
    tests: [
      {
        id: 'check-total-customers',
        kind: 'balance',
        label: 'Total = sum of segments',
        left: { variableId: 'total_customers' },
        right: { sumOf: 'customers' },
        tolerance: 0.5,
        toleranceMode: 'absolute',
        at: 'every',
      },
    ],
    graph: { nodes: {}, edges: [] },
    outputGroups: [
      { id: 'grp-customers', name: 'Customers', variableIds: ['customers', 'total_customers'] },
      { id: 'grp-growth', name: 'Growth', variableIds: ['new_customers'] },
    ],
    experimentDefaults: {
      stopTime: 10,
      dt: 0.25,
      integrationMethod: 'rk4',
      timeUnit: 'years',
      warmupPeriod: 0,
      seed: null,
      stochasticTerms: false,
      outputVariables: ['customers', 'total_customers', 'new_customers'],
    },
  },
];
