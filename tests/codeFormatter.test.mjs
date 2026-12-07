import test from 'node:test'
import assert from 'node:assert/strict'
import { formatCodeSnippet } from '../src/renderer/src/lib/code/codeFormatter.js'

test('codeFormatter: Rust preserves lifetimes, char literals, raw strings, inline braces, and nested block comments', async () => {
  const src = [
    'use std::collections::{HashMap,HashSet};',
    '/* outer /* inner { } */ still comment */',
    "fn longest<'a>(x: &'a str,y: &'a str) -> &'a str {",
    "let ch = 'a';",
    'let raw = r#"hello "world" { not a block }"#;',
    'if x.len() > y.len() {',
    'x',
    '} else {',
    'y',
    '}',
    '}'
  ].join('\n')

  const res = await formatCodeSnippet(src, 'rust')
  assert.equal(res.ok, true)

  // Lifetimes must remain intact (not swallowed as char literals)
  assert.ok(res.formatted.includes("fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {"))
  // Inline use braces stay on one line with comma spacing
  assert.ok(res.formatted.includes('use std::collections::{HashMap, HashSet};'))
  // Raw string and char literal untouched
  assert.ok(res.formatted.includes("    let ch = 'a';"))
  assert.ok(res.formatted.includes('    let raw = r#"hello "world" { not a block }"#;'))
  // Nested block comment preserved verbatim and did NOT break brace indentation
  assert.ok(res.formatted.includes('/* outer /* inner { } */ still comment */'))
  assert.ok(res.formatted.includes('    if x.len() > y.len() {\n        x\n    } else {\n        y\n    }\n}'))
})

test('codeFormatter: C++ preserves #include, digit separators, raw strings, and block comments with braces', async () => {
  const src = [
    '  #include <vector>',
    '/* block comment with { unmatched brace and a,b */',
    'int main() {',
    "int million = 1'000'000;",
    'const char* s = R"delim(raw {text},no-space)delim";',
    'std::vector<int> v = {1,2,3};',
    'return 0;',
    '}'
  ].join('\n')

  const res = await formatCodeSnippet(src, 'cpp')
  assert.equal(res.ok, true)

  const lines = res.formatted.split('\n')
  assert.equal(lines[0], '#include <vector>')
  assert.equal(lines[1], '/* block comment with { unmatched brace and a,b */')
  assert.equal(lines[2], 'int main() {')
  assert.equal(lines[3], "    int million = 1'000'000;")
  assert.equal(lines[4], '    const char* s = R"delim(raw {text},no-space)delim";')
  assert.equal(lines[5], '    std::vector<int> v = {1, 2, 3};')
  assert.equal(lines[6], '    return 0;')
  assert.equal(lines[7], '}')
})
