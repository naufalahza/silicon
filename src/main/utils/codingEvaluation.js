/**
 * Pure helpers for coding practice output normalization, test-config false-negative
 * diagnosis, and final submission verdict resolution.
 */

export function normalizeOutputForCompare(str = '') {
  return String(str || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()
}

/**
 * Detects whether failing test results are caused by unconfigured/empty expected
 * outputs rather than the student's code failing at runtime.
 */
export function diagnoseTestConfigIssue(testCases = [], rawCaseOutcomes = []) {
  const cases = Array.isArray(testCases) ? testCases : []
  if (cases.length === 0) return null

  const allExpectedEmpty = cases.every(
    (tc) => normalizeOutputForCompare(tc?.expectedOutput ?? tc?.expected_output ?? '') === ''
  )
  if (!allExpectedEmpty) return null

  const outcomes = Array.isArray(rawCaseOutcomes) ? rawCaseOutcomes : []
  const hasCleanNonEmptyOutput = outcomes.some(
    (r) => !r?.timedOut && r?.exitCode === 0 && normalizeOutputForCompare(r?.stdout ?? '') !== ''
  )
  if (!hasCleanNonEmptyOutput) return null

  return {
    type: 'empty_expected_output',
    title: 'Konfigurasi Output Uji Kosong',
    message:
      'Program berjalan normal dan menghasilkan output, tetapi seluruh kasus uji memiliki output yang diharapkan kosong sehingga pembanding otomatis menandainya gagal.',
    suggestion:
      'Gunakan "Kirim & Review AI" agar kebenaran logika kode dievaluasi langsung tanpa bergantung pada konfigurasi kasus uji yang kosong.'
  }
}

/**
 * Resolves final solved status and score for a coding submission.
 * Both passing all test cases OR receiving an explicit "accepted" AI review verdict
 * (e.g. when test runner hits an environment or test-config false negative) marks the
 * exercise as solved.
 */
export function resolveCodingSubmissionOutcome({ runResult, review }) {
  const allTestsPassed = Boolean(runResult?.ok && runResult?.allPassed)
  const acceptedByReview = Boolean(review && review.verdict === 'accepted')
  const isSolved = allTestsPassed || acceptedByReview

  let score = 0
  if (isSolved) {
    score = 100
  } else if (runResult?.ok && runResult?.totalCount > 0) {
    score = Math.round((runResult.passedCount / runResult.totalCount) * 100)
  }

  return {
    isSolved,
    score,
    nextStatus: isSolved ? 'solved' : 'attempted'
  }
}
