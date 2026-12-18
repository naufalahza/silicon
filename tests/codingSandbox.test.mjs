import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'os'
import {
  spawnSandboxedCommand,
  warmupExecutionCommand
} from '../src/main/utils/codingSandbox.js'

describe('codingSandbox', () => {
  it('measures execution with monotonic hrtime durationMs and forwards stdin cleanly', async () => {
    const res = await spawnSandboxedCommand(
      process.execPath,
      [
        '-e',
        'const fs = require("fs"); const input = fs.readFileSync(0, "utf8"); process.stdout.write(input.trim().toUpperCase());'
      ],
      {
        cwd: tmpdir(),
        stdinText: 'hello world\n',
        timeoutMs: 3000
      }
    )

    assert.equal(res.exitCode, 0)
    assert.equal(res.timedOut, false)
    assert.equal(res.stdout, 'HELLO WORLD')
    assert.equal(Number.isInteger(res.durationMs), true)
    assert.ok(res.durationMs >= 0)
  })

  it('warmupExecutionCommand completes cleanly even when program exits non-zero on empty stdin', async () => {
    await assert.doesNotReject(async () => {
      await warmupExecutionCommand(
        process.execPath,
        ['-e', 'process.exit(1)'],
        tmpdir(),
        2000
      )
    })
  })

  it('enforces timeoutMs and marks timedOut true', async () => {
    const res = await spawnSandboxedCommand(
      process.execPath,
      ['-e', 'setInterval(() => {}, 1000)'],
      {
        cwd: tmpdir(),
        stdinText: '',
        timeoutMs: 120
      }
    )

    assert.equal(res.timedOut, true)
    assert.ok(res.durationMs >= 80)
  })
})
