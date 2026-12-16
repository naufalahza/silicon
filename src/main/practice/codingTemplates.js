import { normalizeCodingLanguageLabel } from '../practiceParser.js'

export const LANGUAGE_CONFIG = {
  python: {
    label: 'Python',
    ext: '.py',
    fileName: 'solution.py'
  },
  javascript: {
    label: 'JavaScript',
    ext: '.js',
    fileName: 'solution.js'
  },
  typescript: {
    label: 'TypeScript',
    ext: '.ts',
    fileName: 'solution.ts'
  },
  'c++': {
    label: 'C++',
    ext: '.cpp',
    fileName: 'solution.cpp'
  },
  cpp: {
    label: 'C++',
    ext: '.cpp',
    fileName: 'solution.cpp'
  },
  c: {
    label: 'C',
    ext: '.c',
    fileName: 'solution.c'
  },
  go: {
    label: 'Go',
    ext: '.go',
    fileName: 'main.go'
  },
  java: {
    label: 'Java',
    ext: '.java',
    fileName: 'Main.java'
  },
  rust: {
    label: 'Rust',
    ext: '.rs',
    fileName: 'main.rs'
  }
}

export const FILE_NAME_TO_LANGUAGE = {
  'solution.py': 'Python',
  'solution.js': 'JavaScript',
  'solution.ts': 'TypeScript',
  'solution.cpp': 'C++',
  'solution.c': 'C',
  'main.go': 'Go',
  'Main.java': 'Java',
  'main.rs': 'Rust'
}

export function getLangMeta(language = 'Python') {
  const key = String(language || 'Python').trim().toLowerCase()
  return LANGUAGE_CONFIG[key] || LANGUAGE_CONFIG.python
}

export function normalizeQuestionLanguageLabel(rawLang = '') {
  const trimmed = String(rawLang || '').trim()
  if (!trimmed) return ''
  const lower = trimmed.toLowerCase()
  if (['agnostik', 'agnostic', 'bebas', 'free', 'none', 'null', 'umum', 'general', 'n/a', '-'].includes(lower)) {
    return ''
  }
  return normalizeCodingLanguageLabel(trimmed, trimmed)
}

export function getCommentPrefixForLanguage(language = 'Python') {
  const label = normalizeCodingLanguageLabel(language, 'Python')
  return label === 'Python' ? '#' : '//'
}

export function ensureCodingSectionMarkers(rawCode = '', language = 'Python') {
  const code = String(rawCode || '').replace(/\r\n/g, '\n').trim()
  if (!code) return ''
  if (/jangan\s+ubah\s+bagian/i.test(code)) {
    return code
  }

  const label = normalizeCodingLanguageLabel(language, 'Python')
  const comment = getCommentPrefixForLanguage(label)
  const topMarker = `${comment} Jangan ubah bagian di atas baris ini`
  const bottomMarker = `${comment} Jangan ubah bagian di bawah baris ini`

  const lines = code.split('\n')
  let topInsertIdx = 0

  if (label === 'Python') {
    let parenDepth = 0
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim()
      if (parenDepth > 0) {
        parenDepth += (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length
        topInsertIdx = i + 1
        continue
      }
      if (!t || t.startsWith('#')) {
        topInsertIdx = i + 1
        continue
      }
      if (t.startsWith('import ') || t.startsWith('from ')) {
        parenDepth += (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length
        topInsertIdx = i + 1
        continue
      }
      break
    }
  } else if (label === 'Go') {
    let inImportParen = false
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim()
      if (inImportParen) {
        topInsertIdx = i + 1
        if (t.includes(')')) inImportParen = false
        continue
      }
      if (!t || t.startsWith('//') || t.startsWith('package ')) {
        topInsertIdx = i + 1
        continue
      }
      if (t.startsWith('import (')) {
        inImportParen = !t.includes(')')
        topInsertIdx = i + 1
        continue
      }
      if (t.startsWith('import ')) {
        topInsertIdx = i + 1
        continue
      }
      break
    }
  } else {
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim()
      if (
        !t ||
        t.startsWith('//') ||
        t === "'use strict'" ||
        t === '"use strict"' ||
        t === "'use strict';" ||
        t === '"use strict";' ||
        t.startsWith('import ') ||
        t.startsWith('#include') ||
        t.startsWith('using ') ||
        t.startsWith('package ') ||
        t.startsWith('use ') ||
        /^const\s+\w+\s*=\s*require\s*\(/.test(t)
      ) {
        topInsertIdx = i + 1
        continue
      }
      break
    }
  }

  let bottomInsertIdx = -1
  const entryPatterns = {
    Python: [/^if\s+__name__\s*==\s*["']__main__["']\s*:/, /^def\s+main\s*\(/],
    JavaScript: [/^const\s+rawInput\b/, /^const\s+\w+\s*=\s*fs\.readFileSync/],
    TypeScript: [/^const\s+rawInput\b/, /^const\s+\w+\s*[:=].*fs\.readFileSync/],
    'C++': [/^int\s+main\s*\(/],
    C: [/^int\s+main\s*\(/],
    Go: [/^func\s+main\s*\(/],
    Java: [/^\s*public\s+static\s+void\s+main\s*\(/],
    Rust: [/^fn\s+main\s*\(/]
  }
  const patterns = entryPatterns[label] || []
  for (let i = Math.max(topInsertIdx + 1, 1); i < lines.length; i++) {
    const rawLine = lines[i]
    const matchesEntry = patterns.some((re) => re.test(label === 'Java' ? rawLine : rawLine.trim()))
    if (matchesEntry) {
      bottomInsertIdx = i
      break
    }
  }

  const out = [...lines]
  if (bottomInsertIdx > topInsertIdx && bottomInsertIdx < out.length) {
    const indent = (out[bottomInsertIdx].match(/^(\s*)/) || ['', ''])[1]
    out.splice(bottomInsertIdx, 0, `${indent}${bottomMarker}`)
  }
  if (topInsertIdx <= 0) {
    out.unshift(topMarker, '')
  } else if (topInsertIdx >= out.length) {
    out.push(topMarker)
  } else {
    out.splice(topInsertIdx, 0, topMarker)
  }

  return out.join('\n').trim()
}

export function buildDefaultStarterTemplate(language = 'Python', title = 'Solusi') {
  const label = normalizeCodingLanguageLabel(language, 'Python')
  const safeTitle = String(title || 'Solusi').replace(/[\r\n]+/g, ' ').trim()
  if (label === 'Python') {
    return [
      'import sys',
      'from typing import Any',
      '# Jangan ubah bagian di atas baris ini',
      '',
      '',
      'def solve(raw_input: str) -> Any:',
      `    """${safeTitle} — Olah parameter bertipe str dan cetak/kembalikan hasil."""`,
      '    # TODO: Implementasikan solusi kamu di sini',
      '    return None',
      '',
      '',
      '# Jangan ubah bagian di bawah baris ini',
      'def main() -> None:',
      '    raw_input: str = sys.stdin.read().strip()',
      '    if not raw_input:',
      '        return',
      '    result: Any = solve(raw_input)',
      '    if result is not None:',
      '        print(result)',
      '',
      '',
      'if __name__ == "__main__":',
      '    main()',
      ''
    ].join('\n')
  }
  if (label === 'JavaScript') {
    return [
      "'use strict'",
      '',
      "const fs = require('fs')",
      '// Jangan ubah bagian di atas baris ini',
      '',
      '/**',
      ` * ${safeTitle}`,
      ' * @param {string} rawInput',
      ' * @returns {string | number | void}',
      ' */',
      'function solve(rawInput) {',
      '  // TODO: Implementasikan solusi kamu di sini',
      '}',
      '',
      '// Jangan ubah bagian di bawah baris ini',
      '/** @type {string} */',
      "const rawInput = fs.readFileSync(0, 'utf8').trim()",
      'if (rawInput.length > 0) {',
      '  /** @type {string | number | void} */',
      '  const result = solve(rawInput)',
      '  if (result !== undefined && result !== null) {',
      '    console.log(result)',
      '  }',
      '}',
      ''
    ].join('\n')
  }
  if (label === 'TypeScript') {
    return [
      "import * as fs from 'node:fs'",
      '// Jangan ubah bagian di atas baris ini',
      '',
      'function solve(rawInput: string): string | number | void {',
      `  // TODO: ${safeTitle} — Implementasikan solusi kamu di sini`,
      '}',
      '',
      '// Jangan ubah bagian di bawah baris ini',
      "const rawInput: string = fs.readFileSync(0, 'utf8').trim()",
      'if (rawInput.length > 0) {',
      '  const result: string | number | void = solve(rawInput)',
      '  if (result !== undefined && result !== null) {',
      '    console.log(result)',
      '  }',
      '}',
      ''
    ].join('\n')
  }
  if (label === 'C++') {
    return [
      '#include <bits/stdc++.h>',
      'using namespace std;',
      '// Jangan ubah bagian di atas baris ini',
      '',
      'void solve() {',
      `    // TODO: ${safeTitle} — Implementasikan solusi kamu di sini`,
      '}',
      '',
      '// Jangan ubah bagian di bawah baris ini',
      'int main() {',
      '    ios::sync_with_stdio(false);',
      '    cin.tie(nullptr);',
      '    solve();',
      '    return 0;',
      '}',
      ''
    ].join('\n')
  }
  if (label === 'C') {
    return [
      '#include <stdio.h>',
      '#include <stdlib.h>',
      '// Jangan ubah bagian di atas baris ini',
      '',
      'void solve(void) {',
      `    /* TODO: ${safeTitle} — Implementasikan solusi kamu di sini */`,
      '}',
      '',
      '// Jangan ubah bagian di bawah baris ini',
      'int main(void) {',
      '    solve();',
      '    return 0;',
      '}',
      ''
    ].join('\n')
  }
  if (label === 'Go') {
    return [
      'package main',
      '',
      'import (',
      '\t"bufio"',
      '\t"fmt"',
      '\t"os"',
      ')',
      '// Jangan ubah bagian di atas baris ini',
      '',
      'func solve(reader *bufio.Reader) {',
      '\t_ = reader',
      '\t_ = fmt.Println',
      `\t// TODO: ${safeTitle} — Implementasikan solusi kamu di sini`,
      '}',
      '',
      '// Jangan ubah bagian di bawah baris ini',
      'func main() {',
      '\treader := bufio.NewReader(os.Stdin)',
      '\tsolve(reader)',
      '}',
      ''
    ].join('\n')
  }
  if (label === 'Java') {
    return [
      'import java.io.*;',
      'import java.util.*;',
      '// Jangan ubah bagian di atas baris ini',
      '',
      'public class Main {',
      '    static void solve(BufferedReader br) throws Exception {',
      `        // TODO: ${safeTitle} — Implementasikan solusi kamu di sini`,
      '    }',
      '',
      '    // Jangan ubah bagian di bawah baris ini',
      '    public static void main(String[] args) throws Exception {',
      '        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));',
      '        solve(br);',
      '    }',
      '}',
      ''
    ].join('\n')
  }
  if (label === 'Rust') {
    return [
      'use std::io::{self, Read};',
      '// Jangan ubah bagian di atas baris ini',
      '',
      'fn solve(raw_input: &str) {',
      '    let _ = raw_input;',
      `    // TODO: ${safeTitle} — Implementasikan solusi kamu di sini`,
      '}',
      '',
      '// Jangan ubah bagian di bawah baris ini',
      'fn main() {',
      '    let mut raw_input: String = String::new();',
      '    io::stdin().read_to_string(&mut raw_input).unwrap();',
      '    solve(&raw_input);',
      '}',
      ''
    ].join('\n')
  }
  return `// Jangan ubah bagian di atas baris ini\n// ${safeTitle}\n`
}
