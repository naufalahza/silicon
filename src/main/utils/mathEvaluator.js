/**
 * Evaluator matematika berbasis AST murni (tanpa node:vm, eval, atau Function).
 * Digunakan untuk memverifikasi ekspresi/skrip perhitungan numerik dari AI secara deterministik
 * dan sepenuhnya terisolasi dari runtime JavaScript/Node.js.
 */

const MAX_SOURCE_LENGTH = 4096
const MAX_TOKENS = 1000
const MAX_AST_NODES = 512
const MAX_AST_DEPTH = 48
const MAX_STATEMENTS = 64
const MAX_VARIABLES = 64

const ALLOWED_MATH_CONSTANTS = Object.assign(Object.create(null), {
  E: Math.E,
  LN10: Math.LN10,
  LN2: Math.LN2,
  LOG10E: Math.LOG10E,
  LOG2E: Math.LOG2E,
  PI: Math.PI,
  SQRT1_2: Math.SQRT1_2,
  SQRT2: Math.SQRT2
})

const ALLOWED_MATH_FUNCTIONS = Object.assign(Object.create(null), {
  abs: Math.abs,
  acos: Math.acos,
  acosh: Math.acosh,
  asin: Math.asin,
  asinh: Math.asinh,
  atan: Math.atan,
  atan2: Math.atan2,
  atanh: Math.atanh,
  cbrt: Math.cbrt,
  ceil: Math.ceil,
  clz32: Math.clz32,
  cos: Math.cos,
  cosh: Math.cosh,
  exp: Math.exp,
  expm1: Math.expm1,
  floor: Math.floor,
  fround: Math.fround,
  hypot: Math.hypot,
  imul: Math.imul,
  log: Math.log,
  log10: Math.log10,
  log1p: Math.log1p,
  log2: Math.log2,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  round: Math.round,
  sign: Math.sign,
  sin: Math.sin,
  sinh: Math.sinh,
  sqrt: Math.sqrt,
  tan: Math.tan,
  tanh: Math.tanh,
  trunc: Math.trunc
})

const ALLOWED_GLOBAL_FUNCTIONS = Object.assign(Object.create(null), {
  ...ALLOWED_MATH_FUNCTIONS,
  Number: (v) => Number(v),
  parseFloat: (v) => parseFloat(v),
  parseInt: (v, radix) => parseInt(v, radix === undefined ? 10 : radix),
  isFinite: (v) => Number.isFinite(v),
  isNaN: (v) => Number.isNaN(v)
})

const ALLOWED_GLOBAL_CONSTANTS = Object.assign(Object.create(null), {
  PI: Math.PI,
  E: Math.E,
  Infinity: Infinity,
  NaN: NaN,
  true: true,
  false: false
})

const FORBIDDEN_VAR_NAMES = new Set([
  '__proto__',
  'prototype',
  'constructor',
  'Math',
  'Number',
  'Object',
  'Function',
  'Array',
  'String',
  'Boolean',
  'Symbol',
  'BigInt',
  'Promise',
  'Proxy',
  'Reflect',
  'process',
  'global',
  'globalThis',
  'window',
  'self',
  'eval',
  'require',
  'module',
  'exports',
  'import',
  'const',
  'let',
  'var',
  'return',
  'true',
  'false',
  'null',
  'undefined',
  'Infinity',
  'NaN'
])

const MULTI_CHAR_OPS = ['===', '!==', '**', '<=', '>=', '==', '!=', '&&', '||']
const SINGLE_CHAR_PUNCT = new Set(['+', '-', '*', '/', '%', '<', '>', '!', '?', ':', '(', ')', ',', ';', '.', '='])

function tokenize(source) {
  if (typeof source !== 'string') {
    throw new Error('Skrip matematika harus berupa string.')
  }
  if (source.length > MAX_SOURCE_LENGTH) {
    throw new Error('Skrip matematika terlalu panjang.')
  }

  const tokens = []
  let i = 0
  const len = source.length

  while (i < len) {
    if (tokens.length >= MAX_TOKENS) {
      throw new Error('Jumlah token skrip matematika melebihi batas.')
    }

    const ch = source[i]

    // Whitespace
    if (/\s/.test(ch)) {
      i += 1
      continue
    }

    // Single-line comment // ...
    if (ch === '/' && source[i + 1] === '/') {
      i += 2
      while (i < len && source[i] !== '\n') i += 1
      continue
    }

    // Block comment /* ... */
    if (ch === '/' && source[i + 1] === '*') {
      i += 2
      let closed = false
      while (i < len - 1) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 2
          closed = true
          break
        }
        i += 1
      }
      if (!closed) throw new Error('Komentar blok tidak ditutup.')
      continue
    }

    // Number literal (integer, decimal, scientific, optional numeric separators _)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(source[i + 1]))) {
      const start = i
      let hasDot = false
      if (ch === '.') {
        hasDot = true
        i += 1
      }
      while (i < len && /[0-9_]/.test(source[i])) i += 1
      if (!hasDot && i < len && source[i] === '.') {
        hasDot = true
        i += 1
        while (i < len && /[0-9_]/.test(source[i])) i += 1
      }
      if (i < len && (source[i] === 'e' || source[i] === 'E')) {
        i += 1
        if (i < len && (source[i] === '+' || source[i] === '-')) i += 1
        const expStart = i
        while (i < len && /[0-9_]/.test(source[i])) i += 1
        if (i === expStart) {
          throw new Error('Notasi eksponen tidak valid.')
        }
      }
      const rawNum = source.slice(start, i).replace(/_/g, '')
      const value = Number(rawNum)
      if (Number.isNaN(value)) {
        throw new Error(`Literal angka tidak valid: ${rawNum}`)
      }
      tokens.push({ type: 'number', value })
      continue
    }

    // Identifier / Keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i
      i += 1
      while (i < len && /[a-zA-Z0-9_$]/.test(source[i])) i += 1
      const ident = source.slice(start, i)
      if (ident === 'const' || ident === 'let' || ident === 'var' || ident === 'return') {
        tokens.push({ type: 'keyword', value: ident })
      } else {
        tokens.push({ type: 'ident', value: ident })
      }
      continue
    }

    // Multi-char operators
    let matchedMulti = null
    for (const op of MULTI_CHAR_OPS) {
      if (source.startsWith(op, i)) {
        matchedMulti = op
        break
      }
    }
    if (matchedMulti) {
      tokens.push({ type: 'op', value: matchedMulti })
      i += matchedMulti.length
      continue
    }

    // Single-char operators & punctuation
    if (SINGLE_CHAR_PUNCT.has(ch)) {
      tokens.push({ type: 'op', value: ch })
      i += 1
      continue
    }

    throw new Error(`Karakter tidak diizinkan dalam ekspresi matematika: ${ch}`)
  }

  tokens.push({ type: 'eof', value: '' })
  return tokens
}

class MathAstParser {
  constructor(tokens) {
    this.tokens = tokens
    this.pos = 0
    this.nodeCount = 0
    this.depth = 0
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset] || { type: 'eof', value: '' }
  }

  consume(expectedType = null, expectedValue = null) {
    const tok = this.peek()
    if (expectedType && tok.type !== expectedType) {
      throw new Error(`Token tidak sesuai: diharapkan ${expectedType}, ditemukan ${tok.type}`)
    }
    if (expectedValue !== null && tok.value !== expectedValue) {
      throw new Error(`Token tidak sesuai: diharapkan '${expectedValue}', ditemukan '${tok.value}'`)
    }
    this.pos += 1
    return tok
  }

  matchOp(value) {
    const tok = this.peek()
    if (tok.type === 'op' && tok.value === value) {
      this.pos += 1
      return true
    }
    return false
  }

  makeNode(node) {
    this.nodeCount += 1
    if (this.nodeCount > MAX_AST_NODES) {
      throw new Error('Kompleksitas ekspresi matematika melebihi batas.')
    }
    return node
  }

  withDepth(fn) {
    this.depth += 1
    if (this.depth > MAX_AST_DEPTH) {
      throw new Error('Kedalaman ekspresi matematika melebihi batas.')
    }
    try {
      return fn()
    } finally {
      this.depth -= 1
    }
  }

  parseProgram() {
    const statements = []
    while (this.peek().type !== 'eof') {
      if (this.matchOp(';')) continue
      if (statements.length >= MAX_STATEMENTS) {
        throw new Error('Jumlah pernyataan skrip matematika melebihi batas.')
      }
      statements.push(this.parseStatement())
      // Optional semicolon separator
      while (this.matchOp(';')) {
        // skip repeated semicolons
      }
    }
    if (statements.length === 0) {
      throw new Error('Ekspresi matematika kosong.')
    }
    return this.makeNode({ type: 'Program', body: statements })
  }

  parseStatement() {
    const tok = this.peek()
    if (tok.type === 'keyword' && (tok.value === 'const' || tok.value === 'let' || tok.value === 'var')) {
      this.consume('keyword')
      const id = this.consume('ident').value
      if (FORBIDDEN_VAR_NAMES.has(id)) {
        throw new Error(`Nama variabel tidak diizinkan: ${id}`)
      }
      this.consume('op', '=')
      const init = this.parseExpression()
      return this.makeNode({ type: 'VarDecl', name: id, init })
    }

    if (tok.type === 'keyword' && tok.value === 'return') {
      this.consume('keyword', 'return')
      const argument = this.parseExpression()
      return this.makeNode({ type: 'ReturnStmt', argument })
    }

    // Plain assignment to an existing or new variable: `x = expr`
    if (tok.type === 'ident' && this.peek(1).type === 'op' && this.peek(1).value === '=') {
      const id = this.consume('ident').value
      if (FORBIDDEN_VAR_NAMES.has(id)) {
        throw new Error(`Nama variabel tidak diizinkan: ${id}`)
      }
      this.consume('op', '=')
      const init = this.parseExpression()
      return this.makeNode({ type: 'VarDecl', name: id, init })
    }

    const expression = this.parseExpression()
    return this.makeNode({ type: 'ExprStmt', expression })
  }

  parseExpression() {
    return this.withDepth(() => this.parseConditional())
  }

  parseConditional() {
    const test = this.parseLogicalOr()
    if (this.matchOp('?')) {
      const consequent = this.parseExpression()
      this.consume('op', ':')
      const alternate = this.parseConditional()
      return this.makeNode({ type: 'Conditional', test, consequent, alternate })
    }
    return test
  }

  parseLogicalOr() {
    let left = this.parseLogicalAnd()
    while (this.matchOp('||')) {
      const right = this.parseLogicalAnd()
      left = this.makeNode({ type: 'Logical', op: '||', left, right })
    }
    return left
  }

  parseLogicalAnd() {
    let left = this.parseEquality()
    while (this.matchOp('&&')) {
      const right = this.parseEquality()
      left = this.makeNode({ type: 'Logical', op: '&&', left, right })
    }
    return left
  }

  parseEquality() {
    let left = this.parseComparison()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '===' ||
        this.peek().value === '!==' ||
        this.peek().value === '==' ||
        this.peek().value === '!=')
    ) {
      const op = this.consume('op').value
      const right = this.parseComparison()
      left = this.makeNode({ type: 'Binary', op, left, right })
    }
    return left
  }

  parseComparison() {
    let left = this.parseAdditive()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '<' ||
        this.peek().value === '<=' ||
        this.peek().value === '>' ||
        this.peek().value === '>=')
    ) {
      const op = this.consume('op').value
      const right = this.parseAdditive()
      left = this.makeNode({ type: 'Binary', op, left, right })
    }
    return left
  }

  parseAdditive() {
    let left = this.parseMultiplicative()
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.consume('op').value
      const right = this.parseMultiplicative()
      left = this.makeNode({ type: 'Binary', op, left, right })
    }
    return left
  }

  parseMultiplicative() {
    let left = this.parseUnary()
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.consume('op').value
      const right = this.parseUnary()
      left = this.makeNode({ type: 'Binary', op, left, right })
    }
    return left
  }

  parseUnary() {
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-' || this.peek().value === '!')
    ) {
      const op = this.consume('op').value
      const argument = this.withDepth(() => this.parseUnary())
      return this.makeNode({ type: 'Unary', op, argument })
    }
    return this.parseExponentiation()
  }

  parseExponentiation() {
    const left = this.parsePrimary()
    if (this.matchOp('**')) {
      // Right-associative: 2 ** 3 ** 2 === 2 ** (3 ** 2), and supports 2 ** -3
      const right = this.withDepth(() => this.parseUnary())
      return this.makeNode({ type: 'Binary', op: '**', left, right })
    }
    return left
  }

  parsePrimary() {
    const tok = this.peek()

    if (tok.type === 'number') {
      this.consume('number')
      return this.makeNode({ type: 'NumberLiteral', value: tok.value })
    }

    if (this.matchOp('(')) {
      const expr = this.parseExpression()
      this.consume('op', ')')
      return expr
    }

    if (tok.type === 'ident') {
      const name = this.consume('ident').value

      // Strictly allow ONLY `Math.<whitelistedProp>` or `Math.<whitelistedFn>(...)`
      if (name === 'Math') {
        this.consume('op', '.')
        const prop = this.consume('ident').value
        if (this.matchOp('(')) {
          if (!Object.hasOwn(ALLOWED_MATH_FUNCTIONS, prop)) {
            throw new Error(`Fungsi Math tidak diizinkan: Math.${prop}`)
          }
          const args = this.parseArgList()
          return this.makeNode({ type: 'MathCall', fnName: prop, args })
        }
        if (!Object.hasOwn(ALLOWED_MATH_CONSTANTS, prop)) {
          throw new Error(`Konstanta Math tidak diizinkan: Math.${prop}`)
        }
        return this.makeNode({ type: 'NumberLiteral', value: ALLOWED_MATH_CONSTANTS[prop] })
      }

      // Reject any other member access (e.g. x.constructor, Number.constructor, etc.)
      if (this.peek().type === 'op' && this.peek().value === '.') {
        throw new Error(`Akses properti tidak diizinkan pada '${name}'.`)
      }

      // Function call: only whitelisted global math helpers
      if (this.matchOp('(')) {
        if (!Object.hasOwn(ALLOWED_GLOBAL_FUNCTIONS, name)) {
          throw new Error(`Fungsi tidak diizinkan: ${name}`)
        }
        const args = this.parseArgList()
        return this.makeNode({ type: 'GlobalCall', fnName: name, args })
      }

      // Known constant or variable reference
      if (Object.hasOwn(ALLOWED_GLOBAL_CONSTANTS, name)) {
        return this.makeNode({ type: 'ConstantLiteral', value: ALLOWED_GLOBAL_CONSTANTS[name] })
      }

      if (FORBIDDEN_VAR_NAMES.has(name)) {
        throw new Error(`Identifier tidak diizinkan: ${name}`)
      }

      return this.makeNode({ type: 'Identifier', name })
    }

    throw new Error(`Token tidak terduga: '${tok.value || tok.type}'`)
  }

  parseArgList() {
    const args = []
    if (!this.matchOp(')')) {
      while (true) {
        if (args.length >= 32) {
          throw new Error('Jumlah argumen fungsi melebihi batas.')
        }
        args.push(this.parseExpression())
        if (this.matchOp(')')) break
        this.consume('op', ',')
      }
    }
    return args
  }
}

function evaluateNode(node, env) {
  switch (node.type) {
    case 'NumberLiteral':
    case 'ConstantLiteral':
      return node.value

    case 'Identifier': {
      if (!env.has(node.name)) {
        throw new Error(`Variabel belum didefinisikan: ${node.name}`)
      }
      return env.get(node.name)
    }

    case 'Unary': {
      const val = evaluateNode(node.argument, env)
      if (node.op === '+') return +val
      if (node.op === '-') return -val
      if (node.op === '!') return !val
      throw new Error(`Operator unary tidak dikenali: ${node.op}`)
    }

    case 'Logical': {
      const left = evaluateNode(node.left, env)
      if (node.op === '||') return left || evaluateNode(node.right, env)
      if (node.op === '&&') return left && evaluateNode(node.right, env)
      throw new Error(`Operator logika tidak dikenali: ${node.op}`)
    }

    case 'Conditional': {
      const cond = evaluateNode(node.test, env)
      return cond ? evaluateNode(node.consequent, env) : evaluateNode(node.alternate, env)
    }

    case 'Binary': {
      const left = evaluateNode(node.left, env)
      const right = evaluateNode(node.right, env)
      switch (node.op) {
        case '+':
          return Number(left) + Number(right)
        case '-':
          return Number(left) - Number(right)
        case '*':
          return Number(left) * Number(right)
        case '/':
          return Number(left) / Number(right)
        case '%':
          return Number(left) % Number(right)
        case '**':
          return Math.pow(Number(left), Number(right))
        case '<':
          return left < right
        case '<=':
          return left <= right
        case '>':
          return left > right
        case '>=':
          return left >= right
        case '==':
          return left == right
        case '!=':
          return left != right
        case '===':
          return left === right
        case '!==':
          return left !== right
        default:
          throw new Error(`Operator biner tidak dikenali: ${node.op}`)
      }
    }

    case 'MathCall': {
      const fn = ALLOWED_MATH_FUNCTIONS[node.fnName]
      if (typeof fn !== 'function') {
        throw new Error(`Fungsi Math tidak diizinkan: ${node.fnName}`)
      }
      const args = node.args.map((arg) => Number(evaluateNode(arg, env)))
      return fn(...args)
    }

    case 'GlobalCall': {
      const fn = ALLOWED_GLOBAL_FUNCTIONS[node.fnName]
      if (typeof fn !== 'function') {
        throw new Error(`Fungsi tidak diizinkan: ${node.fnName}`)
      }
      const args = node.args.map((arg) => evaluateNode(arg, env))
      return fn(...args)
    }

    default:
      throw new Error(`Node AST tidak dikenali: ${node.type}`)
  }
}

/**
 * Mengevaluasi skrip/ekspresi matematika secara aman menggunakan parser AST murni.
 * Mengembalikan angka hingga (finite number), atau null bila tidak valid / tidak aman.
 *
 * @param {string} script
 * @returns {number | null}
 */
export function evaluateSafeMathScript(script) {
  const code = String(script || '').trim()
  if (!code) return null

  try {
    const tokens = tokenize(code)
    const parser = new MathAstParser(tokens)
    const program = parser.parseProgram()

    const env = new Map()
    let lastValue = undefined

    for (const stmt of program.body) {
      if (stmt.type === 'VarDecl') {
        if (!env.has(stmt.name) && env.size >= MAX_VARIABLES) {
          return null
        }
        const val = evaluateNode(stmt.init, env)
        env.set(stmt.name, val)
        lastValue = val
      } else if (stmt.type === 'ReturnStmt') {
        const val = evaluateNode(stmt.argument, env)
        if (val === undefined || val === null || typeof val === 'boolean') {
          return null
        }
        const num = typeof val === 'number' ? val : Number(val)
        return Number.isFinite(num) ? num : null
      } else if (stmt.type === 'ExprStmt') {
        lastValue = evaluateNode(stmt.expression, env)
      }
    }

    if (lastValue === undefined || lastValue === null || typeof lastValue === 'boolean') {
      return null
    }
    const num = typeof lastValue === 'number' ? lastValue : Number(lastValue)
    return Number.isFinite(num) ? num : null
  } catch {
    return null
  }
}
