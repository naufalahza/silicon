import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateSafeMathScript } from '../src/main/utils/mathEvaluator.js'

test('mathEvaluator: evaluates legitimate arithmetic, functions, constants, and scripts accurately', () => {
  assert.equal(evaluateSafeMathScript('2 + 3 * 4'), 14)
  assert.equal(evaluateSafeMathScript('2 ** 3 ** 2'), 512)
  assert.equal(evaluateSafeMathScript('(1/2) + (1/4)'), 0.75)
  assert.equal(evaluateSafeMathScript('Math.pow(2, 10)'), 1024)
  assert.equal(evaluateSafeMathScript('Math.sqrt(144) + Math.abs(-6)'), 18)
  assert.ok(Math.abs(evaluateSafeMathScript('Math.sin(Math.PI / 2)') - 1) < 1e-12)
  assert.equal(evaluateSafeMathScript('const a = 3; const b = 4; return Math.sqrt(a * a + b * b)'), 5)
  assert.equal(evaluateSafeMathScript('let a = 10; let b = 3; return a > b ? Math.floor(a / b) : 0'), 3)
})

test('mathEvaluator: blocks RCE, prototype access, constructor escapes, and global references', () => {
  const maliciousPayloads = [
    'this.constructor.constructor("return process")()',
    'Math.constructor.constructor("return process")().exit(1)',
    'process.exit(1)',
    'require("child_process").execSync("whoami")',
    'globalThis.process',
    '__proto__',
    'constructor',
    'Function("return 1")()',
    '(() => 1)()',
    'eval("1+1")'
  ]

  for (const payload of maliciousPayloads) {
    const out = evaluateSafeMathScript(payload)
    assert.strictEqual(out, null)
  }
})
