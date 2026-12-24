import test from 'node:test'
import assert from 'node:assert/strict'
import {
  findTextMatches,
  stepMatchIndex,
  replaceSingleMatch,
  replaceAllMatches
} from '../src/renderer/src/lib/editor/noteFindReplace.js'

test('findTextMatches finds case-insensitive non-overlapping matches by default', () => {
  const matches = findTextMatches('True true TRUE b. true', 'true')
  assert.deepEqual(matches, [
    { start: 0, end: 4 },
    { start: 5, end: 9 },
    { start: 10, end: 14 },
    { start: 18, end: 22 }
  ])
})

test('findTextMatches respects matchCase and wholeWord options', () => {
  const text = 'cat catalog CAT _cat cat.'
  assert.deepEqual(findTextMatches(text, 'cat', { matchCase: true }), [
    { start: 0, end: 3 },
    { start: 4, end: 7 },
    { start: 17, end: 20 },
    { start: 21, end: 24 }
  ])
  assert.deepEqual(findTextMatches(text, 'cat', { wholeWord: true }), [
    { start: 0, end: 3 },
    { start: 12, end: 15 },
    { start: 21, end: 24 }
  ])
  assert.deepEqual(findTextMatches(text, 'cat', { matchCase: true, wholeWord: true }), [
    { start: 0, end: 3 },
    { start: 21, end: 24 }
  ])
})

test('findTextMatches handles empty input and non-overlapping repetition', () => {
  assert.deepEqual(findTextMatches('', 'a'), [])
  assert.deepEqual(findTextMatches('abc', ''), [])
  assert.deepEqual(findTextMatches('aaaa', 'aa'), [
    { start: 0, end: 2 },
    { start: 2, end: 4 }
  ])
})

test('stepMatchIndex wraps around or clamps based on option', () => {
  assert.equal(stepMatchIndex(-1, 0, 1), -1)
  assert.equal(stepMatchIndex(-1, 3, 1), 0)
  assert.equal(stepMatchIndex(-1, 3, -1), 2)
  assert.equal(stepMatchIndex(2, 3, 1, { wrapAround: true }), 0)
  assert.equal(stepMatchIndex(0, 3, -1, { wrapAround: true }), 2)
  assert.equal(stepMatchIndex(2, 3, 1, { wrapAround: false }), 2)
  assert.equal(stepMatchIndex(0, 3, -1, { wrapAround: false }), 0)
})

test('replaceSingleMatch replaces target span accurately and reports caret', () => {
  const result = replaceSingleMatch('b. True dan True', { start: 3, end: 7 }, 'False')
  assert.deepEqual(result, {
    nextText: 'b. False dan True',
    nextCaret: 8,
    replaced: true
  })

  const noop = replaceSingleMatch('hello', { start: -1, end: 2 }, 'x')
  assert.equal(noop.replaced, false)
  assert.equal(noop.nextText, 'hello')
})

test('replaceAllMatches replaces every matching occurrence safely without infinite loop', () => {
  const result = replaceAllMatches('foo bar FOO baz', 'foo', 'foofoo', { matchCase: false })
  assert.deepEqual(result, {
    nextText: 'foofoo bar foofoo baz',
    count: 2
  })

  const none = replaceAllMatches('alpha beta', 'gamma', 'delta')
  assert.deepEqual(none, { nextText: 'alpha beta', count: 0 })
})
