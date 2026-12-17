import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeOutputForCompare,
  diagnoseTestConfigIssue,
  resolveCodingSubmissionOutcome
} from '../src/main/utils/codingEvaluation.js'

describe('codingEvaluation', () => {
  it('normalizes CRLF, BOM, trailing spaces, and outer whitespace consistently', () => {
    assert.equal(
      normalizeOutputForCompare('\uFEFFC++20 Ready!  \r\nStatus: OK\r\n'),
      'C++20 Ready!\nStatus: OK'
    )
    assert.equal(normalizeOutputForCompare('   \r\n  '), '')
  })

  it('detects empty_expected_output when all cases expect empty string but program outputs cleanly', () => {
    const issue = diagnoseTestConfigIssue(
      [
        { expectedOutput: '' },
        { expectedOutput: '   ' }
      ],
      [
        { exitCode: 0, timedOut: false, stdout: 'C++20 Ready!\r\nStatus: OK\r\n' },
        { exitCode: 0, timedOut: false, stdout: 'C++20 Ready!\r\nStatus: OK\r\n' }
      ]
    )
    assert.ok(issue)
    assert.equal(issue.type, 'empty_expected_output')
  })

  it('does not flag test config issue when at least one case has non-empty expectedOutput or program crashed', () => {
    assert.equal(
      diagnoseTestConfigIssue(
        [{ expectedOutput: 'OK' }, { expectedOutput: '' }],
        [{ exitCode: 0, timedOut: false, stdout: 'WRONG' }]
      ),
      null
    )
    assert.equal(
      diagnoseTestConfigIssue(
        [{ expectedOutput: '' }],
        [{ exitCode: 1, timedOut: false, stdout: '' }]
      ),
      null
    )
  })

  it('marks submission solved with score 100 when AI review verdict is accepted despite test-runner false negative', () => {
    const outcome = resolveCodingSubmissionOutcome({
      runResult: {
        ok: true,
        allPassed: false,
        hasEnvironmentError: false,
        passedCount: 0,
        totalCount: 4
      },
      review: {
        verdict: 'accepted',
        summary: 'Solusi sudah benar; test runner gagal karena expected kosong.'
      }
    })
    assert.deepEqual(outcome, {
      isSolved: true,
      score: 100,
      nextStatus: 'solved'
    })
  })

  it('marks submission solved when all test cases pass even without AI review', () => {
    const outcome = resolveCodingSubmissionOutcome({
      runResult: {
        ok: true,
        allPassed: true,
        hasEnvironmentError: false,
        passedCount: 4,
        totalCount: 4
      },
      review: null
    })
    assert.deepEqual(outcome, {
      isSolved: true,
      score: 100,
      nextStatus: 'solved'
    })
  })

  it('marks submission attempted with partial score when tests fail and AI review needs improvement', () => {
    const outcome = resolveCodingSubmissionOutcome({
      runResult: {
        ok: true,
        allPassed: false,
        hasEnvironmentError: false,
        passedCount: 2,
        totalCount: 4
      },
      review: {
        verdict: 'needs_improvement',
        summary: 'Masih ada kasus tepi yang gagal.'
      }
    })
    assert.deepEqual(outcome, {
      isSolved: false,
      score: 50,
      nextStatus: 'attempted'
    })
  })
})
