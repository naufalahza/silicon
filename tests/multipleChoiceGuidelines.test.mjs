import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MULTIPLE_CHOICE_MARKDOWN_RULE,
  getMultipleChoiceDifficultyGuidance
} from '../src/main/practice/multipleChoiceGuidelines.js'

test('MULTIPLE_CHOICE_MARKDOWN_RULE mandates valid Markdown and LaTeX formatting', () => {
  assert.match(MULTIPLE_CHOICE_MARKDOWN_RULE, /Markdown/i)
  assert.match(MULTIPLE_CHOICE_MARKDOWN_RULE, /`#include`/)
  assert.match(MULTIPLE_CHOICE_MARKDOWN_RULE, /\$?\.\.\.\$|LaTeX/i)
})

test('getMultipleChoiceDifficultyGuidance scales variance tightness from level 1 to 5', () => {
  const level1 = getMultipleChoiceDifficultyGuidance(1)
  const level3 = getMultipleChoiceDifficultyGuidance(3)
  const level5 = getMultipleChoiceDifficultyGuidance(5)

  assert.match(level1, /Level 1/)
  assert.match(level3, /Level 3/)
  assert.match(level5, /Level 5/)
  assert.notEqual(level1, level3)
  assert.notEqual(level3, level5)
  assert.match(level5, /seminimal mungkin|hampir identik/i)
})

test('getMultipleChoiceDifficultyGuidance clamps out-of-range or invalid difficulty to 1..5', () => {
  assert.equal(getMultipleChoiceDifficultyGuidance(0), getMultipleChoiceDifficultyGuidance(1))
  assert.equal(getMultipleChoiceDifficultyGuidance(9), getMultipleChoiceDifficultyGuidance(5))
  assert.equal(getMultipleChoiceDifficultyGuidance(NaN), getMultipleChoiceDifficultyGuidance(3))
})
