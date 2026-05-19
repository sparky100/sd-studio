// Recursive-descent expression parser and evaluator — Sprint S1

const BUILT_IN_FUNCTIONS = new Set([
  'MAX', 'MIN', 'ABS',
  'IF_THEN_ELSE',
  'STEP', 'RAMP', 'PULSE',
  'NORMAL', 'UNIFORM',
  'DELAY1', 'DELAY3', 'SMOOTH', 'DELAY_FIXED',
]);

const DELAY_FUNCTIONS = new Set([
  'DELAY1', 'DELAY3', 'SMOOTH', 'DELAY_FIXED',
]);

class Parser {
  constructor(expression, variableNames) {
    this.input = expression.trim();
    this.pos = 0;
    this.variableNames = variableNames instanceof Set ? variableNames : new Set(variableNames || []);
  }

  peek() {
    return this.pos < this.input.length ? this.input[this.pos] : null;
  }

  advance() {
    return this.input[this.pos++];
  }

  skipWhitespace() {
    while (this.pos < this.input.length && /\s/.test(this.input[this.pos])) {
      this.pos++;
    }
  }

  parse() {
    this.skipWhitespace();
    if (this.pos >= this.input.length) {
      return { ok: false, error: 'Empty expression' };
    }
    try {
      const ast = this.parseExpression();
      this.skipWhitespace();
      if (this.pos < this.input.length) {
        return { ok: false, error: `Unexpected character '${this.peek()}' at position ${this.pos}` };
      }
      return { ok: true, ast };
    } catch (e) {
      if (e instanceof ParseError) {
        return { ok: false, error: e.message };
      }
      throw e;
    }
  }

  parseExpression() {
    let left = this.parseTerm();
    this.skipWhitespace();
    while (this.peek() === '+' || this.peek() === '-') {
      const op = this.advance();
      this.skipWhitespace();
      const right = this.parseTerm();
      left = { type: 'binary', operator: op, left, right };
      this.skipWhitespace();
    }
    return left;
  }

  parseTerm() {
    let left = this.parseFactor();
    this.skipWhitespace();
    while (this.peek() === '*' || this.peek() === '/') {
      const op = this.advance();
      this.skipWhitespace();
      const right = this.parseFactor();
      left = { type: 'binary', operator: op, left, right };
      this.skipWhitespace();
    }
    return left;
  }

  parseFactor() {
    let base = this.parseBase();
    this.skipWhitespace();
    if (this.peek() === '^') {
      this.advance();
      this.skipWhitespace();
      const right = this.parseFactor();
      base = { type: 'binary', operator: '^', left: base, right };
      this.skipWhitespace();
    }
    return base;
  }

  parseBase() {
    this.skipWhitespace();

    if (this.peek() === '-') {
      this.advance();
      this.skipWhitespace();
      const operand = this.parseBase();
      return { type: 'unary', operator: '-', operand };
    }

    if (this.peek() === '+') {
      this.advance();
      this.skipWhitespace();
      return this.parseBase();
    }

    if (this.peek() === '(') {
      this.advance();
      this.skipWhitespace();
      const expr = this.parseExpression();
      this.skipWhitespace();
      if (this.peek() !== ')') {
        throw new ParseError('Unmatched parenthesis — missing closing ")"');
      }
      this.advance();
      return expr;
    }

    if (/[0-9.]/.test(this.peek())) {
      return this.parseNumber();
    }

    if (/[A-Za-z_]/.test(this.peek())) {
      const name = this.parseIdentifier();
      this.skipWhitespace();
      if (this.peek() === '(') {
        return this.parseFunctionCall(name);
      }
      if (name === 'TIME') {
        return { type: 'variable', name: 'TIME' };
      }
      if (!this.variableNames.has(name)) {
        throw new ParseError(`Unknown variable: "${name}"`);
      }
      return { type: 'variable', name };
    }

    throw new ParseError(`Unexpected character '${this.peek()}' at position ${this.pos}`);
  }

  parseNumber() {
    let num = '';
    let hasDot = false;
    while (this.pos < this.input.length && (/[0-9]/.test(this.peek()) || (this.peek() === '.' && !hasDot))) {
      if (this.peek() === '.') hasDot = true;
      num += this.advance();
    }
    if (num === '.' || num === '') {
      throw new ParseError(`Invalid number at position ${this.pos - num.length}`);
    }
    return { type: 'number', value: parseFloat(num) };
  }

  parseIdentifier() {
    let name = '';
    while (this.pos < this.input.length && /[A-Za-z0-9_]/.test(this.peek())) {
      name += this.advance();
    }
    return name;
  }

  parseFunctionCall(name) {
    this.advance();
    this.skipWhitespace();
    const args = [];

    if (this.peek() === ')') {
      this.advance();
      return { type: 'function', name, args };
    }

    args.push(this.parseExpression());
    this.skipWhitespace();

    while (this.peek() === ',') {
      this.advance();
      this.skipWhitespace();
      args.push(this.parseExpression());
      this.skipWhitespace();
    }

    this.skipWhitespace();
    if (this.peek() !== ')') {
      throw new ParseError(`Unmatched parenthesis in function call "${name}" — missing closing ")"`);
    }
    this.advance();

    if (!BUILT_IN_FUNCTIONS.has(name)) {
      throw new ParseError(`Unknown function: "${name}"`);
    }

    return { type: 'function', name, args };
  }
}

class ParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ParseError';
  }
}

export function parseEquation(expression, variableNames) {
  if (!expression || typeof expression !== 'string' || expression.trim() === '') {
    return { ok: false, error: 'Empty expression' };
  }
  const parser = new Parser(expression, variableNames);
  return parser.parse();
}

export function evaluateEquation(ast, scope, rng) {
  if (!scope) scope = {};
  if (rng && typeof rng !== 'function') {
    throw new Error('rng must be a function');
  }

  function evalNode(node) {
    switch (node.type) {
      case 'number':
        return node.value;

      case 'variable': {
        const val = scope[node.name];
        if (val === undefined) {
          throw new Error(`Undefined variable: "${node.name}" at evaluation time`);
        }
        return val;
      }

      case 'unary': {
        const operand = evalNode(node.operand);
        if (node.operator === '-') return -operand;
        if (node.operator === '+') return operand;
        throw new Error(`Unknown unary operator: ${node.operator}`);
      }

      case 'binary': {
        const left = evalNode(node.left);
        const right = evalNode(node.right);
        switch (node.operator) {
          case '+': return left + right;
          case '-': return left - right;
          case '*': return left * right;
          case '/': {
            if (right === 0) throw new Error('Division by zero');
            return left / right;
          }
          case '^': return Math.pow(left, right);
          default: throw new Error(`Unknown binary operator: ${node.operator}`);
        }
      }

      case 'function':
        return evalFunction(node.name, node.args.map(evalNode));

      default:
        throw new Error(`Unknown AST node type: ${node.type}`);
    }
  }

  function evalFunction(name, args) {
    const time = scope.TIME !== undefined ? scope.TIME : 0;

    switch (name) {
      case 'MAX':
        if (args.length !== 2) throw new Error(`MAX requires 2 arguments, got ${args.length}`);
        return Math.max(args[0], args[1]);

      case 'MIN':
        if (args.length !== 2) throw new Error(`MIN requires 2 arguments, got ${args.length}`);
        return Math.min(args[0], args[1]);

      case 'ABS':
        if (args.length !== 1) throw new Error(`ABS requires 1 argument, got ${args.length}`);
        return Math.abs(args[0]);

      case 'IF_THEN_ELSE':
        if (args.length !== 3) throw new Error(`IF_THEN_ELSE requires 3 arguments, got ${args.length}`);
        return args[0] !== 0 ? args[1] : args[2];

      case 'STEP':
        if (args.length !== 2) throw new Error(`STEP requires 2 arguments, got ${args.length}`);
        return time >= args[1] ? args[0] : 0;

      case 'RAMP':
        if (args.length !== 2) throw new Error(`RAMP requires 2 arguments, got ${args.length}`);
        return time >= args[1] ? args[0] * (time - args[1]) : 0;

      case 'PULSE':
        if (args.length !== 3) throw new Error(`PULSE requires 3 arguments, got ${args.length}`);
        return (time >= args[1] && time < args[1] + args[2]) ? args[0] : 0;

      case 'NORMAL':
        if (args.length !== 2) throw new Error(`NORMAL requires 2 arguments, got ${args.length}`);
        if (!rng) throw new Error('NORMAL requires an rng function');
        return sampleNormal(args[0], args[1], rng);

      case 'UNIFORM':
        if (args.length !== 2) throw new Error(`UNIFORM requires 2 arguments, got ${args.length}`);
        if (!rng) throw new Error('UNIFORM requires an rng function');
        return sampleUniform(args[0], args[1], rng);

      case 'DELAY1':
      case 'DELAY3':
      case 'SMOOTH':
      case 'DELAY_FIXED':
        return { __delayRef: true, fnName: name, args };

      default:
        throw new Error(`Unknown function: ${name}`);
    }
  }

  function sampleNormal(mean, sd, rngFn) {
    if (sd <= 0) return mean;
    const u1 = rngFn();
    const u2 = rngFn();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + sd * z;
  }

  function sampleUniform(min, max, rngFn) {
    if (min >= max) throw new Error(`UNIFORM: min (${min}) must be less than max (${max})`);
    return min + rngFn() * (max - min);
  }

  return evalNode(ast);
}
