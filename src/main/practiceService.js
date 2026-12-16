import { join, resolve, relative, basename, extname, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { spawn, execFile } from 'child_process'
import { evaluateSafeMathScript } from './utils/mathEvaluator.js'
import { resolveSafeWorkspacePath, resolveSafeSubpath } from './utils/pathGuard.js'
import {
  getPracticeQuestionsDir,
  getPracticeCodingDir,
  getPracticeCodingSolutionsDir,
  assertInsidePracticeDir,
  collectPracticeQuestionFiles,
  collectPracticeCodingFiles,
  derivePracticeFallbackTitle,
  withPracticeFileLock,
  writeTextAtomic,
  writeJsonAtomic,
  writeJsonAtomicUnlocked,
  sanitizeCodingFolderSlug,
  resolveUniqueQuestionJsonPath,
  resolveUniqueCodingDir,
  migrateLegacyPracticeDirectory as migrateLegacyPracticeDirectoryRaw
} from './utils/practiceStorage.js'
import {
  serializeQuestionPracticeJson,
  serializeCodingPracticeJson,
  parseQuestionPracticeAuto,
  parseQuestionPracticeSummaryAuto,
  parseCodingPracticeAuto,
  isJsonPracticeContent
} from './utils/practiceJson.js'
import { listWorkspaceSkills } from './settingsService.js'
import { runStructuredAiCompletion, AiServiceError } from './aiChatService.js'
import {
  parsePracticeFrontmatter,
  normalizeAnswer,
  normalizeQuestionTree,
  flattenAnswerTargets,
  updateQuestionTreeAnswers,
  normalizeCodingLanguageLabel,
  normalizeCodingMode,
  normalizeCodingLanguageMode,
  normalizeAllowedLanguages,
  normalizeBugIdentification
} from './practiceParser.js'

const MAX_OUTPUT_BYTES = 256 * 1024
const PRACTICE_SUMMARY_CACHE_MAX = 2000
const PRACTICE_STAT_CONCURRENCY = 16
const practiceSummaryCache = new Map()

function setPracticeSummaryCache(filePath, entry) {
  if (practiceSummaryCache.has(filePath)) {
    practiceSummaryCache.delete(filePath)
  } else if (practiceSummaryCache.size >= PRACTICE_SUMMARY_CACHE_MAX) {
    const oldest = practiceSummaryCache.keys().next().value
    if (oldest !== undefined) practiceSummaryCache.delete(oldest)
  }
  practiceSummaryCache.set(filePath, entry)
}

export function invalidatePracticeSummaryCache(filePaths = null) {
  if (!filePaths) {
    practiceSummaryCache.clear()
    return
  }
  const list = Array.isArray(filePaths) ? filePaths : [filePaths]
  for (const p of list) {
    if (p) practiceSummaryCache.delete(p)
  }
}

const RUN_TIMEOUT_MS = 8000
const COMPILE_TIMEOUT_MS = 15000

const LANGUAGE_CONFIG = {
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

function getLangMeta(language = 'Python') {
  const key = String(language || 'Python').trim().toLowerCase()
  return LANGUAGE_CONFIG[key] || LANGUAGE_CONFIG.python
}

const FILE_NAME_TO_LANGUAGE = {
  'solution.py': 'Python',
  'solution.js': 'JavaScript',
  'solution.ts': 'TypeScript',
  'solution.cpp': 'C++',
  'solution.c': 'C',
  'main.go': 'Go',
  'Main.java': 'Java',
  'main.rs': 'Rust'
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

function getCommentPrefixForLanguage(language = 'Python') {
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

async function listSavedCodingLanguages(solutionDir) {
  if (!solutionDir || !existsSync(solutionDir)) return []
  try {
    const entries = await fs.readdir(solutionDir, { withFileTypes: true })
    const langs = []
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const mapped = FILE_NAME_TO_LANGUAGE[entry.name]
      if (mapped && !langs.includes(mapped)) langs.push(mapped)
    }
    return langs
  } catch {
    return []
  }
}

function sanitizeFolderSlug(raw = 'coding') {
  return sanitizeCodingFolderSlug(raw)
}

async function assertInsideWorkspace(workspacePath, targetPath) {
  return await resolveSafeWorkspacePath(workspacePath, targetPath, { allowRoot: false })
}

export async function migrateLegacyPracticeDirectory(workspacePath) {
  return await migrateLegacyPracticeDirectoryRaw(workspacePath, {
    onMigratedFile: (srcFile, destFile) => {
      practiceSummaryCache.delete(srcFile)
      if (destFile) practiceSummaryCache.delete(destFile)
    }
  })
}

/**
 * Mengekstrak objek JSON terstruktur dari keluaran teks AI secara toleran namun tervalidasi
 */
function extractJsonFromAiText(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return null

  try {
    return JSON.parse(text)
  } catch {
    // Lanjut ke ekstraksi fence / kurung kurawal
  }

  const fenceRegex = /(?:```|~~~)(?:json)?\s*\n([\s\S]*?)\n(?:```|~~~)/gi
  let match
  while ((match = fenceRegex.exec(text)) !== null) {
    try {
      return JSON.parse(match[1].trim())
    } catch {
      // Coba fence berikutnya
    }
  }

  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1))
    } catch {
      // Gagal
    }
  }

  return null
}

/**
 * Mem-parsing input bilangan pelajar (mendukung angka desimal `.` atau `,`, negatif, notasi ilmiah, serta pecahan sederhana seperti `3/2`)
 */
export function parseStudentNumericInput(rawVal) {
  if (rawVal === null || rawVal === undefined) {
    return { valid: false, numericValue: null, displayValue: '' }
  }
  const trimmed = String(rawVal).trim()
  if (!trimmed) {
    return { valid: false, numericValue: null, displayValue: '' }
  }

  // Ganti koma desimal tunggal menjadi titik bila tidak ada titik
  const normalized = trimmed.includes(',') && !trimmed.includes('.')
    ? trimmed.replace(/,/g, '.')
    : trimmed.replace(/\s+/g, '')

  // Cek pecahan sederhana a/b
  const fracMatch = normalized.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/)
  if (fracMatch) {
    const num = Number(fracMatch[1])
    const den = Number(fracMatch[2])
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return { valid: true, numericValue: num / den, displayValue: trimmed }
    }
  }

  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    const num = Number(normalized)
    if (Number.isFinite(num)) {
      return { valid: true, numericValue: num, displayValue: trimmed }
    }
  }

  return { valid: false, numericValue: null, displayValue: trimmed }
}

/**
 * Mengeksekusi script komputasi numerik ringan dari AI menggunakan evaluator AST murni
 * (tanpa node:vm, eval, maupun Function).
 */
export function runNumericComputationScript(rawScript) {
  return evaluateSafeMathScript(rawScript)
}

async function loadSelectedNotesContext(workspacePath, selectedNotePaths = []) {
  const contexts = []
  const resolvedNames = []

  for (const rawPath of Array.isArray(selectedNotePaths) ? selectedNotePaths : []) {
    if (!rawPath) continue
    try {
      const candidate = resolve(workspacePath, rawPath)
      const safePath = await assertInsideWorkspace(workspacePath, candidate)
      if (!existsSync(safePath)) continue
      const content = await fs.readFile(safePath, 'utf-8')
      const rel = relative(workspacePath, safePath).replace(/\\/g, '/')
      const title = basename(safePath, extname(safePath))
      resolvedNames.push(rel)
      contexts.push(`### Catatan: ${title} (${rel})\n${content.slice(0, 4500)}`)
    } catch {
      // Abaikan file catatan yang tidak dapat diakses
    }
  }

  return {
    resolvedPaths: resolvedNames,
    contextText: contexts.join('\n\n---\n\n')
  }
}

async function loadActiveSkillsText(workspacePath) {
  try {
    const skills = await listWorkspaceSkills(workspacePath)
    const active = skills.filter((s) => s.enabled !== false)
    if (active.length === 0) return ''
    return `\n\nPedoman Kapabilitas Aktif:\n${active
      .map((s) => `- ${s.name}: ${s.description}`)
      .join('\n')}`
  } catch {
    return ''
  }
}

export const MAX_AI_PRACTICE_DIFFICULTY = 5

export function clampAiPracticeDifficulty(difficulty, fallback = 3) {
  const parsed = Number(difficulty)
  if (!Number.isFinite(parsed)) return Math.min(MAX_AI_PRACTICE_DIFFICULTY, Math.max(1, fallback))
  return Math.min(MAX_AI_PRACTICE_DIFFICULTY, Math.max(1, Math.round(parsed)))
}

function getDifficultyDescription(difficulty) {
  const d = clampAiPracticeDifficulty(difficulty, 2)
  const map = {
    1: 'Level 1/5 (Pengenalan Dasar): Definisi fundamental, konsep inti, dan identifikasi atau hitungan elementer langsung.',
    2: 'Level 2/5 (Pemahaman Konsep): Penerapan dasar, perbandingan konsep, dan penalaran langsung.',
    3: 'Level 3/5 (Aplikasi Standar): Studi skenario teknik standar, penurunan/perhitungan menengah, dan analisis algoritma/desain.',
    4: 'Level 4/5 (Analisis Mendalam): Trade-off arsitektur, pembuktian/analisis formal, edge case, dan penalaran multi-tahap.',
    5: 'Level 5/5 (Persiapan Ujian Sarjana): Kompleksitas sedikit di atas ujian perguruan tinggi sarjana, kombinasi beberapa konsep, analisis kritis, dan perhitungan presisi.'
  }
  return map[d] || map[2]
}

/**
 * Membersihkan state jawaban pada pohon soal baru (memastikan semua jawaban `unanswered` dan opsi pilihan ganda valid)
 */
function sanitizeNewQuestionAnswers(questionTree) {
  const cleanAnswerForNew = (ans) => {
    if (!ans) return null
    const norm = normalizeAnswer(ans)
    if (!norm) return null
    if (norm.type === 'multiple_choice') {
      if (Object.keys(norm.options || {}).length < 2) return null
      return {
        type: 'multiple_choice',
        status: 'unanswered',
        selected: null,
        options: norm.options,
        explanation: ''
      }
    }
    if (norm.type === 'numeric') {
      return {
        type: 'numeric',
        status: 'unanswered',
        hint: norm.hint || 'Masukkan jawaban berupa bilangan',
        value: null,
        explanation: ''
      }
    }
    if (norm.type === 'short_text') {
      return {
        type: 'short_text',
        status: 'unanswered',
        hint: norm.hint || '',
        value: '',
        explanation: ''
      }
    }
    return {
      type: 'markdown_text',
      status: 'unanswered',
      hint: norm.hint || '',
      value: '',
      explanation: ''
    }
  }

  function cleanSubList(subs) {
    const out = []
    for (const node of Array.isArray(subs) ? subs : []) {
      const cleanedAns = cleanAnswerForNew(node.answer)
      const cleanedChildren = cleanSubList(node.sub_questions)
      if (!cleanedAns && cleanedChildren.length === 0) continue
      out.push({
        ...node,
        answer: cleanedAns,
        sub_questions: cleanedChildren
      })
    }
    return out
  }

  return {
    ...questionTree,
    answer: cleanAnswerForNew(questionTree.answer),
    sub_questions: cleanSubList(questionTree.sub_questions)
  }
}

/**
 * Mengonversi payload AI/tool (format baru soal tunggal/bertingkat maupun toleransi format lama)
 * menjadi pohon soal tunggal tervalidasi.
 */
function buildQuestionTreeFromAiPayload(rawPayload = {}, { fallbackField = 'Software Engineering', fallbackDifficulty = 3 } = {}) {
  if (!rawPayload || typeof rawPayload !== 'object') return null

  let candidate = null

  // Format baru: payload langsung memiliki `question` objek atau langsung `prompt` + (`answer` / `sub_questions`)
  if (rawPayload.question && typeof rawPayload.question === 'object' && !Array.isArray(rawPayload.question)) {
    candidate = {
      difficulty: clampAiPracticeDifficulty(rawPayload.question.difficulty ?? rawPayload.difficulty, fallbackDifficulty),
      field: String(rawPayload.question.field || rawPayload.field || fallbackField).trim(),
      style: rawPayload.question.style || rawPayload.style || '',
      prompt: rawPayload.question.prompt || rawPayload.prompt || '',
      answer: rawPayload.question.answer || null,
      sub_questions: rawPayload.question.sub_questions || rawPayload.question.subQuestions || []
    }
  } else if (
    rawPayload.prompt ||
    rawPayload.answer ||
    (Array.isArray(rawPayload.sub_questions) && rawPayload.sub_questions.length > 0) ||
    (Array.isArray(rawPayload.subQuestions) && rawPayload.subQuestions.length > 0)
  ) {
    candidate = {
      difficulty: clampAiPracticeDifficulty(rawPayload.difficulty, fallbackDifficulty),
      field: String(rawPayload.field || fallbackField).trim(),
      style: rawPayload.style || '',
      prompt: rawPayload.prompt || rawPayload.intro || '',
      answer: rawPayload.answer || null,
      sub_questions: rawPayload.sub_questions || rawPayload.subQuestions || []
    }
  } else if (Array.isArray(rawPayload.questions) && rawPayload.questions.length > 0) {
    // Toleransi jika model LLM mengirim array `questions`:
    if (rawPayload.questions.length === 1) {
      const only = rawPayload.questions[0]
      candidate = {
        difficulty: clampAiPracticeDifficulty(only.difficulty ?? rawPayload.difficulty, fallbackDifficulty),
        field: String(only.field || rawPayload.field || fallbackField).trim(),
        style: only.style || rawPayload.style || '',
        prompt: [rawPayload.intro, only.prompt].filter((s) => String(s || '').trim()).join('\n\n'),
        answer: only.answer || null,
        answers: only.answers,
        sub_questions: only.sub_questions || only.subQuestions || []
      }
    } else {
      candidate = {
        difficulty: clampAiPracticeDifficulty(rawPayload.difficulty, fallbackDifficulty),
        field: String(rawPayload.field || fallbackField).trim(),
        style: 'long_form',
        prompt: String(rawPayload.intro || rawPayload.title || '').trim(),
        answer: null,
        sub_questions: rawPayload.questions.map((q) => ({
          prompt: q.prompt || '',
          answer: q.answer || null,
          answers: q.answers,
          sub_questions: q.sub_questions || q.subQuestions || []
        }))
      }
    }
  }

  if (!candidate) return null

  const normalized = normalizeQuestionTree(candidate, fallbackField, fallbackDifficulty)
  const sanitized = sanitizeNewQuestionAnswers(normalized)
  const targets = flattenAnswerTargets(sanitized)
  if (targets.length === 0) return null

  return sanitized
}

// =============================================================================
// 1. LIST & READ PRACTICE ITEMS
// =============================================================================

export async function listPracticeItems(workspacePath) {
  if (!workspacePath) return []

  const categories = [
    { dir: getPracticeQuestionsDir(workspacePath), category: 'questions' },
    { dir: getPracticeCodingDir(workspacePath), category: 'coding' }
  ]

  const items = []
  const entries = []

  for (const { dir, category } of categories) {
    const files =
      category === 'coding'
        ? await collectPracticeCodingFiles(dir, [])
        : await collectPracticeQuestionFiles(dir, [])
    for (const filePath of files) {
      entries.push({ filePath, category })
    }
  }

  for (let i = 0; i < entries.length; i += PRACTICE_STAT_CONCURRENCY) {
    const batch = entries.slice(i, i + PRACTICE_STAT_CONCURRENCY)
    const batchResults = await Promise.all(
      batch.map(async ({ filePath, category }) => {
        try {
          const stat = await fs.stat(filePath)
          const cached = practiceSummaryCache.get(filePath)
          if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
            return cached.item
          }

          const raw = await fs.readFile(filePath, 'utf-8')
          const fallbackTitle = derivePracticeFallbackTitle(filePath)
          const relPath = relative(workspacePath, filePath).replace(/\\/g, '/')

          let item
          if (category === 'coding') {
            const parsed = parseCodingPracticeAuto(raw, fallbackTitle, filePath)
            const testCases = parsed.spec?.testCases || []
            const lastRun = parsed.spec?.lastRun || null
            const bugId = parsed.spec?.bugIdentification || null
            item = {
              id: relPath,
              path: filePath,
              relativePath: relPath,
              fileName: basename(filePath),
              category: 'coding',
              codingMode: parsed.spec?.codingMode || 'implementation',
              languageMode: parsed.spec?.languageMode || 'restricted',
              allowedLanguages: parsed.spec?.allowedLanguages || [],
              bugIdentified: Boolean(!bugId?.enabled || bugId?.unlocked),
              title: parsed.meta.title || fallbackTitle,
              field: parsed.meta.field || 'Umum',
              subtopic: parsed.meta.subtopic || '',
              language: parsed.meta.language || parsed.spec?.language || 'Python',
              difficulty: parsed.meta.difficulty || 2,
              status: parsed.meta.status || 'unanswered',
              score: parsed.meta.score,
              questionCount: 1,
              solvedParts: lastRun?.passedCount || 0,
              totalParts: testCases.length,
              sourceNotes: parsed.meta.source_notes || [],
              createdAt: parsed.meta.created_at || stat.birthtime.toISOString(),
              lastSubmittedAt: parsed.meta.last_submitted_at || ''
            }
          } else {
            const parsed = parseQuestionPracticeSummaryAuto(raw, fallbackTitle, filePath)
            item = {
              id: relPath,
              path: filePath,
              relativePath: relPath,
              fileName: basename(filePath),
              category,
              title: parsed.meta.title || fallbackTitle,
              field: parsed.meta.field || 'Umum',
              subtopic: parsed.meta.subtopic || '',
              language: normalizeQuestionLanguageLabel(parsed.meta.language),
              style: parsed.style || 'to_the_point',
              difficulty: parsed.meta.difficulty || 2,
              status: parsed.meta.status || 'unanswered',
              score: parsed.meta.score,
              questionCount: 1,
              subQuestionCount: parsed.stats.subQuestionCount || 0,
              maxDepth: parsed.stats.maxDepth || 0,
              answerTypes: parsed.stats.answerTypes || [],
              solvedParts: parsed.stats.correctParts,
              answeredParts: parsed.stats.answeredParts,
              totalParts: parsed.stats.totalParts,
              sourceNotes: parsed.meta.source_notes || [],
              createdAt: parsed.meta.created_at || stat.birthtime.toISOString(),
              lastSubmittedAt: parsed.meta.last_submitted_at || ''
            }
          }

          setPracticeSummaryCache(filePath, {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            item
          })
          return item
        } catch {
          practiceSummaryCache.delete(filePath)
          return null
        }
      })
    )
    for (const item of batchResults) {
      if (item) items.push(item)
    }
  }

  // Urutkan terbaru di atas sebagai default
  items.sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime()
    const tb = new Date(b.createdAt || 0).getTime()
    return tb - ta
  })

  return items
}

function sanitizeCodingSpecForClient(spec) {
  if (!spec || typeof spec !== 'object' || !Array.isArray(spec.testCases)) {
    return spec
  }
  return {
    ...spec,
    testCases: spec.testCases.map((tc) => {
      if (!tc?.isHidden) return tc
      return {
        ...tc,
        description: 'Kasus Uji Tersembunyi',
        input: null,
        expectedOutput: null,
        isHidden: true
      }
    })
  }
}

function sanitizePracticeItemForClient(item) {
  if (!item || item.category !== 'coding' || !item.spec) {
    return item
  }
  return {
    ...item,
    spec: sanitizeCodingSpecForClient(item.spec)
  }
}

async function readPracticeItemInternal(workspacePath, filePath) {
  const safePath = await assertInsidePracticeDir(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File latihan tidak ditemukan.')
  }

  const raw = await fs.readFile(safePath, 'utf-8')
  const relPath = relative(workspacePath, safePath).replace(/\\/g, '/')
  const fallbackTitle = derivePracticeFallbackTitle(safePath)
  let isCodingPath = relPath.toLowerCase().startsWith('.silicon/practice/coding/')
  if (!isCodingPath) {
    if (isJsonPracticeContent(raw, safePath)) {
      try {
        const parsedKind = JSON.parse(raw.replace(/^\uFEFF/, ''))
        isCodingPath = parsedKind?.kind === 'coding' || parsedKind?.meta?.type === 'coding'
      } catch {
        isCodingPath = false
      }
    } else {
      isCodingPath = parsePracticeFrontmatter(raw, fallbackTitle).meta.type === 'coding'
    }
  }

  if (isCodingPath) {
    const parsed = parseCodingPracticeAuto(raw, fallbackTitle, safePath)
    const activeLang = parsed.meta.language || parsed.spec?.language || 'Python'
    let studentCode =
      parsed.spec?.starterCodeByLanguage?.[activeLang] ||
      parsed.spec?.starterCode ||
      buildDefaultStarterTemplate(activeLang, parsed.meta.title || fallbackTitle)
    let solutionAbsPath = null
    let solutionDirPath = null

    if (parsed.meta.solution_file) {
      try {
        const candidate = await assertInsidePracticeDir(
          workspacePath,
          join(workspacePath, parsed.meta.solution_file)
        )
        solutionAbsPath = candidate
        solutionDirPath = dirname(candidate)
        if (existsSync(candidate)) {
          studentCode = await fs.readFile(candidate, 'utf-8')
        }
      } catch {
        solutionAbsPath = null
      }
    }

    if (!solutionDirPath) {
      const codingDir = resolve(getPracticeCodingDir(workspacePath))
      const parentDir = resolve(dirname(safePath))
      if (basename(safePath).toLowerCase() === 'problem.json' && parentDir !== codingDir) {
        solutionDirPath = join(parentDir, 'solutions')
      } else {
        const slug = sanitizeFolderSlug(fallbackTitle)
        solutionDirPath = join(getPracticeCodingSolutionsDir(workspacePath), slug)
      }
    }
    const savedLanguages = await listSavedCodingLanguages(solutionDirPath)

    return {
      id: relPath,
      path: safePath,
      relativePath: relPath,
      fileName: basename(safePath),
      category: 'coding',
      meta: parsed.meta,
      descriptionMarkdown: parsed.descriptionMarkdown,
      spec: parsed.spec,
      studentCode,
      solutionPath: solutionAbsPath,
      savedLanguages
    }
  }

  const parsed = parseQuestionPracticeAuto(raw, fallbackTitle, safePath)

  return {
    id: relPath,
    path: safePath,
    relativePath: relPath,
    fileName: basename(safePath),
    category: 'questions',
    meta: parsed.meta,
    question: parsed.question,
    stats: parsed.stats
  }
}

export async function readPracticeItem(workspacePath, filePath) {
  const item = await readPracticeItemInternal(workspacePath, filePath)
  return sanitizePracticeItemForClient(item)
}

export async function deletePracticeItem(workspacePath, filePath) {
  const safePath = await assertInsidePracticeDir(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File latihan tidak ditemukan.')
  }

  const codingDir = resolve(getPracticeCodingDir(workspacePath))
  const problemDir = resolve(dirname(safePath))
  let removedProblemDir = false

  try {
    const raw = await fs.readFile(safePath, 'utf-8')
    const fallbackTitle = derivePracticeFallbackTitle(safePath)
    let solutionFile = ''
    if (isJsonPracticeContent(raw, safePath)) {
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
      solutionFile = String(parsed?.meta?.solution_file || '')
    } else {
      solutionFile = String(parsePracticeFrontmatter(raw, fallbackTitle).meta?.solution_file || '')
    }

    if (solutionFile) {
      try {
        const solAbs = await assertInsidePracticeDir(workspacePath, join(workspacePath, solutionFile))
        const solDir = dirname(solAbs)
        const solutionsRoot = resolve(getPracticeCodingSolutionsDir(workspacePath))
        const safeSolDir = await resolveSafeSubpath(solutionsRoot, solDir, {
          allowRoot: false,
          blockHiddenApp: true
        })
        if (existsSync(safeSolDir)) {
          const solStat = await fs.lstat(safeSolDir)
          if (!solStat.isSymbolicLink()) {
            await fs.rm(safeSolDir, { recursive: true, force: true })
          }
        }
      } catch {
        // Bukan folder _solutions warisan atau sudah bersih
      }
    }
  } catch {
    // Abaikan jika gagal membersihkan solusi lama
  }

  if (basename(safePath).toLowerCase() === 'problem.json' && problemDir !== codingDir) {
    try {
      const safeProblemDir = await resolveSafeSubpath(codingDir, problemDir, {
        allowRoot: false,
        blockHiddenApp: true
      })
      if (dirname(safeProblemDir) === codingDir && existsSync(safeProblemDir)) {
        const dirStat = await fs.lstat(safeProblemDir)
        if (!dirStat.isSymbolicLink() && dirStat.isDirectory()) {
          await fs.rm(safeProblemDir, { recursive: true, force: true })
          removedProblemDir = true
        }
      }
    } catch {
      removedProblemDir = false
    }
  }

  if (!removedProblemDir && existsSync(safePath)) {
    await fs.unlink(safePath)
  }
  practiceSummaryCache.delete(safePath)
  return { deletedPath: safePath }
}

// =============================================================================
// 2. AI GENERATION: LATIHAN SOAL TUNGGAL / BERTINGKAT (EVALUATION AGENT)
// =============================================================================

export async function generateQuestionPractice({
  workspacePath,
  field = '',
  subtopic = '',
  language = '',
  selectedNotePaths = [],
  goal = '',
  extraInstructions = '',
  difficulty = 2,
  style = 'auto', // 'auto' | 'to_the_point' | 'long_form'
  answerFormat = 'mixed', // 'mixed' | 'multiple_choice' | 'numeric' | 'short_text' | 'markdown_text'
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanDiff = clampAiPracticeDifficulty(difficulty, 2)

  const { resolvedPaths, contextText } = await loadSelectedNotesContext(
    workspacePath,
    selectedNotePaths
  )
  const skillsText = await loadActiveSkillsText(workspacePath)

  const styleInstruction =
    style === 'to_the_point'
      ? 'Susun sebagai SATU soal langsung (to-the-point) yang ringkas, jelas, tajam, dan langsung memiliki 1 komponen jawaban (`answer`) tanpa `sub_questions`.'
      : style === 'long_form'
        ? 'Susun sebagai SATU soal teks panjang (long-form) bergaya ujian/buku teks perguruan tinggi (seperti soal CLRS/MIT) dengan paragraf konteks utama di `prompt` dan beberapa sub-soal terstruktur di `sub_questions` (dapat memiliki 1 atau 2 lapis sub-soal jika konsepnya bertingkat).'
        : 'Pilih secara cerdas antara SATU soal langsung (`style: "to_the_point"` tanpa `sub_questions`) ATAU SATU soal teks panjang bertingkat (`style: "long_form"` dengan 1 atau beberapa lapis `sub_questions`) sesuai karakter materi atau dokumen sumber.'

  const formatMap = {
    multiple_choice:
      'Gunakan tipe jawaban `"multiple_choice"` dengan TEPAT 5 opsi jawaban (`A`, `B`, `C`, `D`, `E`) yang masuk akal dan tidak membocorkan kunci jawaban.',
    numeric:
      'Gunakan tipe jawaban `"numeric"` berupa bilangan bulat/desimal dengan petunjuk satuan/format yang jelas di `"hint"`.',
    short_text:
      'Gunakan tipe jawaban `"short_text"` berupa teks singkat (istilah, notasi kompleksitas, ekspresi singkat) dengan petunjuk format singkat di `"hint"`.',
    markdown_text:
      'Gunakan tipe jawaban `"markdown_text"` berupa uraian/pembuktian/analisis dalam format Markdown (+ rumus LaTeX bila relevan) dengan panduan singkat di `"hint"`.',
    mixed:
      'Pilih tipe jawaban paling tepat di antara 4 tipe: `"multiple_choice"` (WAJIB tepat 5 opsi A, B, C, D, E), `"numeric"` (bilangan), `"short_text"` (teks singkat), atau `"markdown_text"` (uraian/pembuktian Markdown). Untuk soal bertingkat, kombinasikan tipe jawaban yang paling sesuai untuk tiap sub-soal.'
  }
  const formatInstruction = formatMap[answerFormat] || formatMap.mixed

  const systemPrompt = `Kamu adalah Evaluator & Perancang Soal Ahli untuk Aplikasi Pembelajaran Software Engineering tingkat perguruan tinggi.
Gunakan Bahasa Indonesia yang jelas, presisi, dan akademis.
Aturan Mutlak:
1. Kamu merancang SATU Latihan Soal tunggal per permintaan (bukan paket banyak soal terpisah). Soal tersebut bisa langsung *to-the-point* atau teks panjang dengan 1 atau beberapa lapis sub-soal yang saling berkaitan secara mendalam.
2. Soal WAJIB relevan dengan bidang ilmu yang diminta dan penerapannya dalam Software Engineering / ilmu komputer / matematika pendukung.
3. Hanya gunakan 4 tipe jawaban resmi:
   - "multiple_choice": WAJIB memiliki TEPAT 5 opsi jawaban (A, B, C, D, E).
   - "numeric": jawaban berupa bilangan (bulat atau desimal, jelas satuannya di "hint").
   - "short_text": jawaban berupa teks singkat.
   - "markdown_text": jawaban berupa teks panjang/pembuktian/penjelasan dalam format Markdown.
4. DILARANG membocorkan kunci jawaban di dalam teks prompt, opsi, maupun hint.
5. Mendukung penuh Markdown, rumus matematika LaTeX ($...$ inline dan $$...$$ blok), serta blok kode. DILARANG membungkus rumus LaTeX ($...$ atau $$...$$) di dalam inline code backtick (\`...\`) maupun blok kode (\`\`\`...\`\`\`); tulis $...$ langsung di teks biasa dan gunakan backtick HANYA untuk kode program.
6. Jangan pernah menyebut kode spesifikasi internal atau nama file tersembunyi.
7. Keluarkan HANYA satu objek JSON valid tanpa teks pengantar atau penutup lain.${skillsText}`

  const userPrompt = `Buat SATU Latihan Soal dengan spesifikasi berikut:
- Bidang/Topik: ${field || 'Software Engineering'}
${subtopic ? `- Subtopik Fokus: ${subtopic}` : ''}
- Tingkat Kesulitan: ${getDifficultyDescription(cleanDiff)}
- Gaya Soal: ${styleInstruction}
- Tipe Jawaban: ${formatInstruction}
- Tujuan Pemahaman: ${goal || 'Menguji pemahaman konsep inti, analisis, dan penerapannya.'}
${extraInstructions ? `- Instruksi Tambahan: ${extraInstructions}` : ''}

${
  contextText
    ? `Gunakan catatan pelajar berikut sebagai acuan utama penyusunan soal:\n\n${contextText}`
    : `Catatan acuan belum dipilih, susun soal berkualitas setara kurikulum perguruan tinggi untuk bidang "${field || 'Software Engineering'}"${subtopic ? ` khusus subtopik "${subtopic}"` : ''}.`
}

Kembalikan HANYA JSON valid dengan struktur tepat berikut:

Jika soal LANGSUNG (to_the_point, tanpa sub-soal):
{
  "title": "Judul soal yang ringkas, spesifik, dan jelas",
  "field": "${field || 'Software Engineering'}",
  "language": "Kosongkan \"\" jika agnostik bahasa, atau isi nama bahasa pemrograman jika soal spesifik membahas bahasa tertentu (mis. \"Python\")",
  "style": "to_the_point",
  "difficulty": ${cleanDiff},
  "prompt": "Pernyataan soal langsung (mendukung Markdown & $...$ langsung tanpa backtick)",
  "answer": {
    "type": "numeric | multiple_choice | short_text | markdown_text",
    "hint": "Petunjuk singkat (untuk numeric / short_text / markdown_text)",
    "options": {
      "A": "Opsi A (hanya jika multiple_choice)",
      "B": "Opsi B",
      "C": "Opsi C",
      "D": "Opsi D",
      "E": "Opsi E"
    }
  }
}

Jika soal TEKS PANJANG / BERTINGKAT (long_form, dengan 1 atau beberapa lapis sub-soal):
{
  "title": "Judul soal yang ringkas, spesifik, dan jelas",
  "field": "${field || 'Software Engineering'}",
  "language": "Kosongkan \"\" jika agnostik bahasa, atau isi nama bahasa pemrograman jika soal spesifik membahas bahasa tertentu (mis. \"Python\")",
  "style": "long_form",
  "difficulty": ${cleanDiff},
  "prompt": "Paragraf konteks/pernyataan masalah utama (mendukung Markdown & $...$)",
  "sub_questions": [
    {
      "label": "a",
      "prompt": "Pertanyaan sub-soal a",
      "answer": {
        "type": "markdown_text",
        "hint": "Petunjuk singkat"
      }
    },
    {
      "label": "b",
      "prompt": "Konteks sub-soal b (bisa memiliki sub_questions lapis kedua seperti i, ii jika relevan)",
      "sub_questions": [
        {
          "label": "i",
          "prompt": "Pertanyaan sub-sub-soal i",
          "answer": {
            "type": "numeric",
            "hint": "Masukkan bilangan bulat"
          }
        },
        {
          "label": "ii",
          "prompt": "Pertanyaan sub-sub-soal ii",
          "answer": {
            "type": "multiple_choice",
            "options": { "A": "...", "B": "...", "C": "...", "D": "...", "E": "..." }
          }
        }
      ]
    }
  ]
}

Pastikan setiap leaf sub-soal memiliki "answer" yang valid (dan jika "multiple_choice", wajib tepat 5 opsi A–E).`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  const resolvedField = String(parsed?.field || field || 'Software Engineering').trim()
  const questionTree = buildQuestionTreeFromAiPayload(parsed, {
    fallbackField: resolvedField,
    fallbackDifficulty: cleanDiff
  })

  if (!questionTree) {
    throw new AiServiceError(
      'AI mengembalikan format soal yang tidak valid. Silakan coba buat ulang latihan atau ganti model AI.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const title = String(parsed?.title || `Latihan Soal ${subtopic || resolvedField}`).trim()
  const targetDir = getPracticeQuestionsDir(workspacePath)
  const filePath = await resolveUniqueQuestionJsonPath(targetDir, title)

  const jsonContent = serializeQuestionPracticeJson({
    meta: {
      title,
      type: 'questions',
      style: questionTree.style,
      field: resolvedField,
      subtopic: subtopic || '',
      language: normalizeQuestionLanguageLabel(parsed?.language || language),
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: goal || '',
      source_notes: resolvedPaths,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    question: questionTree
  })

  await writeJsonAtomic(filePath, jsonContent)
  practiceSummaryCache.delete(filePath)
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)

  return { item, list }
}

// =============================================================================
// 3. AI GENERATION: LATIHAN CODING (IMPLEMENTASI & DEBUGGING + RESTRIKSI BAHASA)
// =============================================================================

export async function generateCodingPractice({
  workspacePath,
  field = '',
  subtopic = '',
  selectedNotePaths = [],
  codingMode = 'implementation',
  languageMode = '',
  allowedLanguages = [],
  language = 'Python',
  goal = '',
  extraInstructions = '',
  difficulty = 3,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanCodingMode = normalizeCodingMode(codingMode)
  const cleanLangMode = normalizeCodingLanguageMode(
    languageMode || (cleanCodingMode === 'debugging' ? 'restricted' : 'free'),
    cleanCodingMode,
    allowedLanguages
  )
  const langMeta = getLangMeta(language)
  const cleanAllowed =
    cleanLangMode === 'free'
      ? []
      : normalizeAllowedLanguages(allowedLanguages, langMeta.label)
  const effectiveLangLabel =
    cleanLangMode === 'restricted' && cleanAllowed.length > 0 && !cleanAllowed.includes(langMeta.label)
      ? cleanAllowed[0]
      : langMeta.label
  const effectiveLangMeta = getLangMeta(effectiveLangLabel)

  const cleanDiff = clampAiPracticeDifficulty(difficulty, 3)
  const { resolvedPaths, contextText } = await loadSelectedNotesContext(
    workspacePath,
    selectedNotePaths
  )
  const skillsText = await loadActiveSkillsText(workspacePath)

  const isDebugging = cleanCodingMode === 'debugging'
  const languageDirective = isDebugging
    ? `Mode Debugging menggunakan kode bermasalah pada bahasa ${effectiveLangMeta.label} (bahasa dibatasi).`
    : cleanLangMode === 'free'
      ? `Bahasa pemrograman BEBAS (language-agnostic). Deskripsi masalah HARUS fokus pada algoritma, struktur data, atau desain yang dapat dikerjakan dengan bahasa apa pun. Sediakan starterCode awal dalam bahasa ${effectiveLangMeta.label} sebagai default.`
      : `Bahasa pemrograman DIBATASI pada: ${cleanAllowed.join(', ')} (bahasa aktif awal: ${effectiveLangMeta.label}). Sesuaikan soal agar relevan menguji pemahaman pada bahasa tersebut.`

  const commentPrefix = getCommentPrefixForLanguage(effectiveLangMeta.label)
  const templateQualityRules = `- Penanda Bagian Terkunci: WAJIB pisahkan boilerplate/import/parsing I/O atau kerangka yang tidak boleh disentuh pelajar dengan komentar penanda eksplisit: "${commentPrefix} Jangan ubah bagian di atas baris ini" dan/atau "${commentPrefix} Jangan ubah bagian di bawah baris ini" (sesuai sintaks komentar bahasa ${effectiveLangMeta.label}).
- Type Hints Eksplisit: WAJIB sertakan type hint/anotasi tipe yang jelas pada parameter fungsi, return type, dan variabel kunci dalam starterCode — terutama untuk bahasa dynamically-typed seperti Python (gunakan anotasi tipe mis. \`def solve(nama_variabel: tipe_data) -> tipe_return:\`, variabel \`hasil: tipe_data = ...\`, serta \`from typing import ...\` bila perlu) dan JavaScript (gunakan JSDoc \`@param {tipe} nama_variabel\` & \`@returns {tipe}\`).`

  const systemPrompt = isDebugging
    ? `Kamu adalah Mentor & Perancang Tantangan Debugging Software Engineering.
Gunakan Bahasa Indonesia yang jelas, presisi, dan profesional.
Aturan Penting:
1. Rancang tantangan Debugging berbasis Standard Input (stdin) dan Standard Output (stdout) dalam bahasa ${effectiveLangMeta.label}.
2. starterCode WAJIB berupa implementasi yang hampir lengkap namun mengandung 1-2 bug realistis dan non-trivial sehingga minimal sebagian test case GAGAL sampai bug diperbaiki.
3. JANGAN membocorkan letak atau perbaikan bug pada descriptionMarkdown maupun komentar kode!
4. Sertakan penanda bagian yang tidak boleh diubah serta type hint eksplisit pada starterCode:
${templateQualityRules}
5. Sertakan objek bugIdentification untuk Tahap 1 agar pelajar HARUS mengidentifikasi akar penyebab bug sebelum editor terbuka untuk mengedit kode. Tipe bisa "markdown_text", "short_text", atau "multiple_choice" (WAJIB tepat 5 opsi A-E bila pilihan ganda).
6. Pastikan seluruh test case memiliki input dan expectedOutput 100% akurat sesuai perilaku program yang BENAR setelah bug diperbaiki.
7. Keluarkan HANYA satu objek JSON valid tanpa teks tambahan di luar JSON.${skillsText}`
    : `Kamu adalah Mentor & Perancang Tantangan Implementasi Kode (Algoritma, Struktur Data, & Rekayasa Perangkat Lunak).
Gunakan Bahasa Indonesia yang jelas, presisi, dan profesional.
Aturan Penting:
1. Rancang tantangan pemrograman berbasis Standard Input (stdin) dan Standard Output (stdout) agar solusi dapat dieksekusi langsung dan diverifikasi secara otomatis dengan test case deterministik!
2. ${languageDirective}
3. starterCode WAJIB berupa kerangka kode bersih dalam bahasa ${effectiveLangMeta.label} tanpa membocorkan solusi akhir, serta memenuhi syarat struktur berikut:
${templateQualityRules}
4. Pastikan seluruh test case memiliki "input" dan "expectedOutput" yang 100% akurat dan terverifikasi secara matematis/logis.
5. Keluarkan HANYA satu objek JSON valid tanpa teks tambahan di luar JSON.${skillsText}`

  const bugIdSchemaSnippet = isDebugging
    ? `,
  "bugIdentification": {
    "type": "markdown_text | multiple_choice | short_text",
    "prompt": "Pertanyaan tahap 1 untuk mengidentifikasi akar penyebab bug pada kode sebelum mengedit (mendukung Markdown & $LaTeX$)",
    "options": {
      "A": "Opsional — wajib tepat 5 opsi A-E HANYA jika type = multiple_choice",
      "B": "...",
      "C": "...",
      "D": "...",
      "E": "..."
    },
    "hint": "Petunjuk singkat tanpa membocorkan bug secara langsung"
  }`
    : ''

  const userPrompt = `Buat satu soal Latihan Coding dengan spesifikasi berikut:
- Mode Latihan Coding: ${isDebugging ? 'Debugging (Identifikasi Masalah & Perbaikan Bug)' : 'Implementasi (Melengkapi Kerangka Kode untuk Algoritma / Struktur Data / Desain)'}
- Bidang/Topik: ${field || 'Struktur Data dan Algoritma'}
${subtopic ? `- Subtopik Fokus: ${subtopic}` : ''}
- Kebijakan Bahasa: ${cleanLangMode === 'free' ? `Bahasa Bebas (default awal: ${effectiveLangMeta.label})` : `Bahasa Dibatasi (${cleanAllowed.join(', ')})`}
- Tingkat Kesulitan: ${getDifficultyDescription(cleanDiff)}
- Tujuan Pemahaman: ${goal || (isDebugging ? 'Melatih diagnosis bug, membaca kode secara kritis, dan melakukan perbaikan bersih.' : 'Melatih implementasi algoritma, struktur data, dan rekayasa kode yang bersih.')}
${extraInstructions ? `- Instruksi Tambahan: ${extraInstructions}` : ''}

${
  contextText
    ? `Catatan pelajar yang dijadikan acuan soal:\n\n${contextText}`
    : `Susun soal coding berkualitas setara kurikulum perguruan tinggi / wawancara teknis untuk bidang "${field || 'Struktur Data dan Algoritma'}".`
}

Kembalikan HANYA JSON valid dengan struktur tepat berikut:
{
  "title": "Judul tantangan coding yang ringkas dan jelas",
  "field": "${field || 'Struktur Data dan Algoritma'}",
  "codingMode": "${cleanCodingMode}",
  "languageMode": "${cleanLangMode}",
  "descriptionMarkdown": "Deskripsi lengkap masalah dalam Markdown (Latar Belakang/Spesifikasi Perilaku yang Diharapkan, Format Input, Format Output, Batasan/Constraints, serta 2 Contoh I/O beserta penjelasannya). Boleh memakai $...$ langsung tanpa backtick.",
  "starterCode": "${isDebugging ? `Kode bermasalah (buggy code) dalam bahasa ${effectiveLangMeta.label} dengan penanda '${commentPrefix} Jangan ubah bagian di atas/bawah baris ini' pada bagian I/O/helper serta type hint eksplisit (mis. nama_variabel: tipe_data di Python)` : `Kode kerangka awal siap jalan dalam bahasa ${effectiveLangMeta.label} dengan penanda '${commentPrefix} Jangan ubah bagian di atas/bawah baris ini' untuk area boilerplate & signature, serta type hint eksplisit pada fungsi, parameter, return type, dan variabel (mis. nama_variabel: tipe_data di Python)`}"${bugIdSchemaSnippet},
  "hints": [
    "Petunjuk 1 tanpa membocorkan solusi penuh",
    "Petunjuk 2 terkait edge case atau analisis logika"
  ],
  "testCases": [
    { "description": "Kasus dasar contoh 1", "input": "input stdin", "expectedOutput": "output persis", "isHidden": false },
    { "description": "Kasus dasar contoh 2", "input": "input stdin", "expectedOutput": "output persis", "isHidden": false },
    { "description": "Kasus tepi (edge case)", "input": "input edge case", "expectedOutput": "output edge case", "isHidden": true },
    { "description": "Kasus ukuran lebih besar / kompleks", "input": "input kompleks", "expectedOutput": "output kompleks", "isHidden": true }
  ]
}

Pastikan minimal ada 4 testCases (2 visible isHidden: false, dan 2 hidden isHidden: true).`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  if (
    !parsed ||
    !String(parsed.descriptionMarkdown || '').trim() ||
    !Array.isArray(parsed.testCases) ||
    parsed.testCases.length === 0
  ) {
    throw new AiServiceError(
      'AI mengembalikan format soal coding yang tidak lengkap. Silakan coba generate ulang.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const resolvedField = String(parsed.field || field || 'Struktur Data dan Algoritma').trim()
  const title = String(parsed.title || `Latihan Coding ${subtopic || resolvedField}`).trim()
  const codingDir = getPracticeCodingDir(workspacePath)
  const { problemJsonPath: filePath, solutionsDir: solutionDir } = await resolveUniqueCodingDir(
    codingDir,
    title
  )

  await fs.mkdir(solutionDir, { recursive: true })
  const solutionFilePath = join(solutionDir, effectiveLangMeta.fileName)
  const rawStarterCode =
    String(parsed.starterCode || '').trim() ||
    buildDefaultStarterTemplate(effectiveLangMeta.label, title).trim()
  const starterCode = ensureCodingSectionMarkers(rawStarterCode, effectiveLangMeta.label)
  await writeTextAtomic(solutionFilePath, starterCode ? `${starterCode}\n` : '')
  const solutionRelPath = relative(workspacePath, solutionFilePath).replace(/\\/g, '/')

  const testCases = parsed.testCases.map((tc, idx) => ({
    id: `tc_${idx + 1}`,
    description: String(tc.description || `Kasus Uji ${idx + 1}`).trim(),
    input: String(tc.input ?? ''),
    expectedOutput: String(tc.expectedOutput ?? ''),
    isHidden: Boolean(tc.isHidden)
  }))

  const hints = Array.isArray(parsed.hints)
    ? parsed.hints.map((h) => String(h || '').trim()).filter(Boolean)
    : []

  const bugIdentification = isDebugging
    ? normalizeBugIdentification(
        {
          ...(parsed.bugIdentification || parsed.bug_identification || {}),
          status: 'unanswered',
          selected: null,
          studentAnswer: '',
          explanation: '',
          unlocked: false
        },
        'debugging'
      )
    : null

  const starterCodeByLanguage = {
    ...(parsed.starterCodeByLanguage && typeof parsed.starterCodeByLanguage === 'object'
      ? parsed.starterCodeByLanguage
      : {}),
    [effectiveLangMeta.label]: starterCode
  }

  const jsonContent = serializeCodingPracticeJson({
    meta: {
      title,
      type: 'coding',
      coding_mode: cleanCodingMode,
      language_mode: cleanLangMode,
      allowed_languages: cleanAllowed,
      field: resolvedField,
      subtopic: subtopic || '',
      language: effectiveLangMeta.label,
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: goal || '',
      solution_file: solutionRelPath,
      source_notes: resolvedPaths,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    descriptionMarkdown: String(parsed.descriptionMarkdown).trim(),
    spec: {
      codingMode: cleanCodingMode,
      languageMode: cleanLangMode,
      allowedLanguages: cleanAllowed,
      language: effectiveLangMeta.label,
      starterCode,
      starterCodeByLanguage,
      bugIdentification,
      testCases,
      hints,
      lastRun: null,
      lastReview: null
    }
  })

  await writeJsonAtomic(filePath, jsonContent)
  practiceSummaryCache.delete(filePath)
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)

  return { item, list }
}

// =============================================================================
// 3B. PENYIMPANAN LATIHAN LANGSUNG DARI SKILL CHAT AI (/create-soal)
// =============================================================================

export async function createPracticeFromStructuredData({
  workspacePath,
  category = 'questions',
  title = '',
  field = '',
  subtopic = '',
  difficulty = 3,
  goal = '',
  sourceNotes = [],
  // Format baru Latihan Soal (soal tunggal / bertingkat)
  style = '',
  prompt = '',
  answer = null,
  subQuestions = [],
  sub_questions = [],
  question = null,
  // Toleransi payload lama
  intro = '',
  questions = [],
  // Format Latihan Coding
  codingMode = 'implementation',
  languageMode = '',
  allowedLanguages = [],
  language = 'Python',
  descriptionMarkdown = '',
  starterCode = '',
  starterCodeByLanguage = null,
  bugIdentification = null,
  hints = [],
  testCases = []
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanCat = String(category || 'questions').trim().toLowerCase() === 'coding' ? 'coding' : 'questions'
  const cleanDiff = clampAiPracticeDifficulty(difficulty, 3)
  const resolvedField = String(field || 'Software Engineering').trim() || 'Software Engineering'
  const cleanSubtopic = String(subtopic || '').trim()
  const cleanGoal = String(goal || '').trim()
  const resolvedSourceNotes = Array.isArray(sourceNotes)
    ? sourceNotes.map((p) => String(p || '').trim()).filter(Boolean)
    : []

  if (cleanCat === 'coding') {
    const cleanDesc = String(descriptionMarkdown || '').trim()
    const rawTests = Array.isArray(testCases) ? testCases : []
    if (!cleanDesc || rawTests.length === 0) {
      throw new Error('Latihan coding wajib menyertakan deskripsi masalah dan minimal satu test case.')
    }
    const cleanCodingMode = normalizeCodingMode(codingMode)
    const cleanLangMode = normalizeCodingLanguageMode(
      languageMode || (cleanCodingMode === 'debugging' ? 'restricted' : 'restricted'),
      cleanCodingMode,
      allowedLanguages
    )
    const initialLangMeta = getLangMeta(language)
    const cleanAllowed =
      cleanLangMode === 'free'
        ? []
        : normalizeAllowedLanguages(allowedLanguages, initialLangMeta.label)
    const effectiveLang =
      cleanLangMode === 'restricted' && cleanAllowed.length > 0 && !cleanAllowed.includes(initialLangMeta.label)
        ? cleanAllowed[0]
        : initialLangMeta.label
    const langMeta = getLangMeta(effectiveLang)

    const resolvedTitle = String(title || `Latihan Coding ${cleanSubtopic || resolvedField}`).trim()
    const codingDir = getPracticeCodingDir(workspacePath)
    const { problemJsonPath: filePath, solutionsDir: solutionDir } = await resolveUniqueCodingDir(
      codingDir,
      resolvedTitle
    )

    await fs.mkdir(solutionDir, { recursive: true })
    const solutionFilePath = join(solutionDir, langMeta.fileName)
    const rawCleanStarter =
      String(starterCode || '').trim() ||
      buildDefaultStarterTemplate(langMeta.label, resolvedTitle).trim()
    const cleanStarter = ensureCodingSectionMarkers(rawCleanStarter, langMeta.label)
    await writeTextAtomic(solutionFilePath, cleanStarter ? `${cleanStarter}\n` : '')
    const solutionRelPath = relative(workspacePath, solutionFilePath).replace(/\\/g, '/')

    const normalizedTests = rawTests.map((tc, idx) => ({
      id: `tc_${idx + 1}`,
      description: String(tc?.description || `Kasus Uji ${idx + 1}`).trim(),
      input: String(tc?.input ?? ''),
      expectedOutput: String(tc?.expectedOutput ?? tc?.expected_output ?? ''),
      isHidden: Boolean(tc?.isHidden ?? tc?.is_hidden)
    }))
    const normalizedHints = Array.isArray(hints)
      ? hints.map((h) => String(h || '').trim()).filter(Boolean)
      : []

    const normalizedBugId =
      cleanCodingMode === 'debugging'
        ? normalizeBugIdentification(
            {
              ...(bugIdentification || {}),
              status: 'unanswered',
              selected: null,
              studentAnswer: '',
              explanation: '',
              unlocked: bugIdentification?.enabled === false
            },
            'debugging'
          )
        : null

    const normalizedStarterMap = {
      ...(starterCodeByLanguage && typeof starterCodeByLanguage === 'object' ? starterCodeByLanguage : {}),
      [langMeta.label]: cleanStarter
    }

    const jsonContent = serializeCodingPracticeJson({
      meta: {
        title: resolvedTitle,
        type: 'coding',
        coding_mode: cleanCodingMode,
        language_mode: cleanLangMode,
        allowed_languages: cleanAllowed,
        field: resolvedField,
        subtopic: cleanSubtopic,
        language: langMeta.label,
        difficulty: cleanDiff,
        status: 'unanswered',
        goal: cleanGoal,
        solution_file: solutionRelPath,
        source_notes: resolvedSourceNotes,
        created_at: new Date().toISOString(),
        last_submitted_at: ''
      },
      descriptionMarkdown: cleanDesc,
      spec: {
        codingMode: cleanCodingMode,
        languageMode: cleanLangMode,
        allowedLanguages: cleanAllowed,
        language: langMeta.label,
        starterCode: cleanStarter,
        starterCodeByLanguage: normalizedStarterMap,
        bugIdentification: normalizedBugId,
        testCases: normalizedTests,
        hints: normalizedHints,
        lastRun: null,
        lastReview: null
      }
    })

    await writeJsonAtomic(filePath, jsonContent)
    practiceSummaryCache.delete(filePath)
    const item = await readPracticeItem(workspacePath, filePath)
    const list = await listPracticeItems(workspacePath)
    return { item, list }
  }

  const questionTree = buildQuestionTreeFromAiPayload(
    {
      title,
      field: resolvedField,
      difficulty: cleanDiff,
      style,
      prompt,
      answer,
      sub_questions: Array.isArray(sub_questions) && sub_questions.length > 0 ? sub_questions : subQuestions,
      question,
      intro,
      questions
    },
    {
      fallbackField: resolvedField,
      fallbackDifficulty: cleanDiff
    }
  )

  if (!questionTree) {
    throw new Error(
      'Struktur soal belum valid. Sertakan pertanyaan serta minimal satu komponen jawaban (Pilihan Ganda 5 opsi, Isian Bilangan, Isian Singkat, atau Teks Markdown) di tingkat utama maupun sub-soal.'
    )
  }

  const resolvedTitle = String(title || `Latihan Soal ${cleanSubtopic || resolvedField}`).trim()
  const targetDir = getPracticeQuestionsDir(workspacePath)
  const filePath = await resolveUniqueQuestionJsonPath(targetDir, resolvedTitle)

  const jsonContent = serializeQuestionPracticeJson({
    meta: {
      title: resolvedTitle,
      type: 'questions',
      style: questionTree.style,
      field: resolvedField,
      subtopic: cleanSubtopic,
      language: normalizeQuestionLanguageLabel(language),
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: cleanGoal,
      source_notes: resolvedSourceNotes,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    question: questionTree
  })

  await writeJsonAtomic(filePath, jsonContent)
  practiceSummaryCache.delete(filePath)
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)
  return { item, list }
}

// =============================================================================
// 5. AI EVALUATION: CEK JAWABAN LATIHAN SOAL (EVALUATION AGENT + SAFE MATH EVALUATOR)
// =============================================================================

export async function evaluateQuestionAnswer({
  workspacePath,
  filePath,
  submissions = [],
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category === 'coding' || !doc.question) {
    throw new Error('Dokumen latihan soal tidak ditemukan.')
  }

  const allTargets = flattenAnswerTargets(doc.question)
  if (allTargets.length === 0) {
    throw new Error('Soal ini belum memiliki bagian jawaban yang dapat dievaluasi.')
  }

  // Normalisasi input submissions (mendukung array [{ targetId, ... }] atau map { [targetId]: {...} })
  const submissionMap = new Map()
  if (Array.isArray(submissions)) {
    for (const sub of submissions) {
      if (sub && sub.targetId) {
        submissionMap.set(String(sub.targetId), sub)
      }
    }
  } else if (submissions && typeof submissions === 'object') {
    for (const [tid, sub] of Object.entries(submissions)) {
      if (tid && sub && typeof sub === 'object') {
        submissionMap.set(String(tid), { targetId: String(tid), ...sub })
      }
    }
  }

  const targetsToEvaluate = allTargets.filter((t) => submissionMap.has(t.targetId))
  if (targetsToEvaluate.length === 0) {
    throw new Error('Tidak ada jawaban yang dikirim untuk dievaluasi.')
  }

  const { contextText } = await loadSelectedNotesContext(workspacePath, doc.meta.source_notes || [])

  // Susun ringkasan jawaban yang akan dikirim ke AI Evaluator
  const evalPayloadItems = targetsToEvaluate.map((t) => {
    const sub = submissionMap.get(t.targetId) || {}
    const base = {
      targetId: t.targetId,
      label: t.fullLabel || 'Jawaban Utama',
      type: t.answer.type,
      subPrompt: t.targetId === 'root' ? '' : t.prompt,
      ancestorContexts: t.contextChain
        .filter((c) => c.label !== 'Soal Utama')
        .map((c) => ({ label: c.label, prompt: c.prompt }))
    }

    const cleanWorkingProcess = String(sub.working_process ?? sub.workingProcess ?? '')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, 1500)

    if (t.answer.type === 'multiple_choice') {
      const sel = String(sub.selected || '').trim().toUpperCase()
      return {
        ...base,
        options: t.answer.options || {},
        studentSelected: sel,
        studentSelectedText: sel && t.answer.options?.[sel] ? t.answer.options[sel] : '',
        ...(cleanWorkingProcess ? { studentWorkingProcess: cleanWorkingProcess } : {})
      }
    }

    if (t.answer.type === 'numeric') {
      const parsedNum = parseStudentNumericInput(sub.value)
      return {
        ...base,
        hint: t.answer.hint || '',
        studentRawInput: parsedNum.displayValue,
        studentNumericValue: parsedNum.numericValue,
        ...(cleanWorkingProcess ? { studentWorkingProcess: cleanWorkingProcess } : {})
      }
    }

    if (t.answer.type === 'short_text') {
      return {
        ...base,
        hint: t.answer.hint || '',
        studentText: String(sub.value ?? '').trim(),
        ...(cleanWorkingProcess ? { studentWorkingProcess: cleanWorkingProcess } : {})
      }
    }

    // markdown_text
    return {
      ...base,
      hint: t.answer.hint || '',
      studentMarkdown: String(sub.value ?? '').trim()
    }
  })

  const systemPrompt = `Kamu adalah Evaluator Akademik Software Engineering yang sangat teliti, adil, dan akurat.
Tugasmu:
1. Periksa kebenaran setiap target jawaban pelajar secara objektif dan mendalam (tanpa bergantung pada kunci jawaban statis).
2. Status evaluasi HANYA boleh "correct" atau "incorrect".
3. Aturan evaluasi per tipe jawaban:
   - "multiple_choice": periksa ketepatan opsi yang dipilih (A–E). Jelaskan mengapa opsi yang benar tepat serta evaluasi pilihan pelajar.
   - "numeric": periksa ketepatan nilai matematis/teknis. WAJIB sertakan field "computationJs" berisi ekspresi atau blok kode JavaScript murni yang singkat (hanya menggunakan operasi matematika/Math) yang menghitung nilai eksak yang diharapkan agar sistem dapat memverifikasi komputasi secara deterministik, serta "expectedValue" (angka) dan "tolerance" (misal 1e-6 untuk hasil eksak/bulat atau 0.01 jika ada pembulatan desimal wajar).
   - "short_text": evaluasi kesetaraan makna/notasi teknis secara semantik (toleransi perbedaan kapitalisasi, spasi, atau notasi setara seperti $\\Theta(\\lg n)$ / Theta(log n) bila secara matematis setara dan sesuai konteks soal).
   - "markdown_text": evaluasi ketepatan substansi, alur logika, pembuktian matematis, atau analisis desain pada jawaban Markdown pelajar. Tetapkan "correct" bila argumen/langkah utama benar dan memadai; tetapkan "incorrect" bila keliru secara konsep atau melewatkan inti pembuktian, lalu berikan umpan balik konstruktif dan solusi idealnya.
4. Berikan "explanation" dalam Bahasa Indonesia yang jelas, mendalam, mendukung Markdown dan rumus LaTeX ($...$ inline / $$...$$ blok). Jika pelajar menyertakan "studentWorkingProcess" (diketahui, ditanya, penyelesaian), evaluasi juga alur penalarannya di dalam "explanation" (koreksi miskonsepsi meski jawaban akhir benar, atau apresiasi langkah yang sudah tepat meski ada kesalahan hitung kecil). DILARANG membungkus $...$ di dalam inline code backtick maupun blok kode; tulis rumus langsung di teks biasa.
5. Jangan pernah menyebut metadata internal aplikasi.
6. Kembalikan HANYA satu objek JSON valid.`

  const userPrompt = `Evaluasi jawaban pelajar untuk latihan soal berikut:

Judul Soal: ${doc.meta.title}
Bidang: ${doc.question.field || doc.meta.field || 'Software Engineering'}
Tingkat Kesulitan: ${doc.question.difficulty || doc.meta.difficulty || 2}/10

Pernyataan Soal Utama:
${doc.question.prompt || '(Lihat pernyataan tiap sub-soal di bawah)'}

Daftar Target Jawaban yang Dikirim Pelajar:
${JSON.stringify(evalPayloadItems, null, 2)}

${contextText ? `\nCatatan Acuan Pelajar:\n${contextText.slice(0, 4500)}\n` : ''}

Kembalikan HANYA JSON valid dengan format berikut:
{
  "results": [
    {
      "targetId": "id target persis seperti pada input",
      "status": "correct | incorrect",
      "expectedValue": 6,
      "tolerance": 0.01,
      "computationJs": "opsional khusus numeric: ekspresi/script JS murni yang menghasilkan angka jawaban benar, mis. 'const x = 4; return 3 * Math.sqrt(x);'",
      "explanation": "Penjelasan mendalam mengenai jawaban yang tepat dan analisis jawaban pelajar (mendukung Markdown & $...$ tanpa dibungkus backtick)"
    }
  ]
}`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  if (!parsed || !Array.isArray(parsed.results) || parsed.results.length === 0) {
    throw new AiServiceError(
      'AI mengembalikan hasil evaluasi yang tidak dapat dibaca. Silakan kirim ulang jawaban.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  // Indeks hasil evaluasi per targetId
  const resultByTarget = new Map()
  for (const r of parsed.results) {
    if (r && r.targetId) {
      resultByTarget.set(String(r.targetId), r)
    }
  }
  // Fallback posisi jika AI tidak menyalin targetId dengan tepat namun jumlahnya cocok
  if (resultByTarget.size === 0 && parsed.results.length === targetsToEvaluate.length) {
    targetsToEvaluate.forEach((t, idx) => {
      resultByTarget.set(t.targetId, parsed.results[idx])
    })
  }

  const applyEvaluationToQuestion = (baseQuestion) =>
    updateQuestionTreeAnswers(baseQuestion, (targetId, ans) => {
    if (!submissionMap.has(targetId)) return ans

    const sub = submissionMap.get(targetId) || {}
    const evalRes = resultByTarget.get(targetId)
    const rawStatus = String(evalRes?.status || 'incorrect').trim().toLowerCase()
    let finalStatus = rawStatus === 'correct' ? 'correct' : 'incorrect'
    const explanation = String(evalRes?.explanation || '').trim()

    const storedWorkingProcess = String(sub.working_process ?? sub.workingProcess ?? '')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, 2000)

    if (ans.type === 'multiple_choice') {
      const sel = String(sub.selected || '').trim().toUpperCase() || null
      return {
        ...ans,
        status: sel ? finalStatus : 'incorrect',
        selected: sel,
        ...(storedWorkingProcess ? { working_process: storedWorkingProcess } : {}),
        explanation
      }
    }

    if (ans.type === 'numeric') {
      const parsedStudent = parseStudentNumericInput(sub.value)
      // Verifikasi deterministik menggunakan script komputasi JS terisolasi jika disediakan AI
      const computedExpected = runNumericComputationScript(evalRes?.computationJs)
      const fallbackExpected =
        evalRes?.expectedValue !== undefined && evalRes?.expectedValue !== null
          ? Number(evalRes.expectedValue)
          : NaN
      const referenceNum =
        computedExpected !== null
          ? computedExpected
          : Number.isFinite(fallbackExpected)
            ? fallbackExpected
            : null

      if (parsedStudent.valid && parsedStudent.numericValue !== null && referenceNum !== null) {
        const rawTol = Number(evalRes?.tolerance)
        const baseTol = Number.isFinite(rawTol) && rawTol >= 0 ? Math.min(rawTol, Math.max(0.05, Math.abs(referenceNum) * 0.01)) : null
        const effectiveTol =
          baseTol !== null
            ? baseTol
            : Number.isInteger(referenceNum)
              ? 1e-6
              : Math.max(0.01, Math.abs(referenceNum) * 1e-4)
        const diff = Math.abs(parsedStudent.numericValue - referenceNum)
        finalStatus = diff <= effectiveTol ? 'correct' : 'incorrect'
      } else if (!parsedStudent.valid) {
        finalStatus = 'incorrect'
      }

      const storedVal =
        parsedStudent.valid && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(parsedStudent.displayValue)
          ? parsedStudent.numericValue
          : parsedStudent.displayValue || null

      return {
        ...ans,
        status: finalStatus,
        value: storedVal,
        ...(storedWorkingProcess ? { working_process: storedWorkingProcess } : {}),
        explanation
      }
    }

    if (ans.type === 'short_text') {
      return {
        ...ans,
        status: finalStatus,
        value: String(sub.value ?? '').trim(),
        ...(storedWorkingProcess ? { working_process: storedWorkingProcess } : {}),
        explanation
      }
    }

    // markdown_text
    return {
      ...ans,
      status: finalStatus,
      value: String(sub.value ?? '').replace(/\r\n/g, '\n').trimEnd(),
      explanation
    }
  })

  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItem(workspacePath, doc.path)) || doc
    const updatedQuestion = applyEvaluationToQuestion(latestDoc.question || doc.question)
    const updatedJson = serializeQuestionPracticeJson({
      meta: {
        ...(latestDoc.meta || doc.meta),
        last_submitted_at: new Date().toISOString()
      },
      question: updatedQuestion
    })
    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    practiceSummaryCache.delete(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return { item: updatedItem, list }
}

export async function resetQuestionAnswer({ workspacePath, filePath, targetId = null }) {
  const initialDoc = await readPracticeItem(workspacePath, filePath)
  if (!initialDoc || initialDoc.category === 'coding' || !initialDoc.question) {
    throw new Error('Dokumen latihan soal tidak ditemukan.')
  }

  const cleanTarget = targetId && targetId !== 'all' ? String(targetId).trim() : null

  await withPracticeFileLock(initialDoc.path, async () => {
    const doc = (await readPracticeItem(workspacePath, initialDoc.path)) || initialDoc
    const updatedQuestion = updateQuestionTreeAnswers(doc.question, (tid, ans) => {
      const shouldReset =
        !cleanTarget ||
        tid === cleanTarget ||
        tid.startsWith(`${cleanTarget}.`)
      if (!shouldReset) return ans

      if (ans.type === 'multiple_choice') {
        return { ...ans, status: 'unanswered', selected: null, working_process: '', explanation: '' }
      }
      if (ans.type === 'numeric') {
        return { ...ans, status: 'unanswered', value: null, working_process: '', explanation: '' }
      }
      return { ...ans, status: 'unanswered', value: '', working_process: '', explanation: '' }
    })

    const updatedJson = serializeQuestionPracticeJson({
      meta: doc.meta,
      question: updatedQuestion
    })

    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    practiceSummaryCache.delete(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, initialDoc.path)
  const list = await listPracticeItems(workspacePath)
  return { item: updatedItem, list }
}

// =============================================================================
// 6. SANDBOXED TERMINAL RUNNER, LANGUAGE SWITCH, DEBUGGING STAGE 1 & CODING REVIEW
// =============================================================================

async function ensureSolutionFile(workspacePath, doc, codeOverride = null, languageOverride = null) {
  const activeLang = normalizeCodingLanguageLabel(
    languageOverride || doc.meta.language || doc.spec?.language || 'Python',
    'Python'
  )
  const langMeta = getLangMeta(activeLang)
  const codingDir = resolve(getPracticeCodingDir(workspacePath))
  const docParentDir = resolve(dirname(doc.path))
  const slug = sanitizeFolderSlug(derivePracticeFallbackTitle(doc.path))

  const defaultSolutionDir =
    basename(doc.path).toLowerCase() === 'problem.json' && docParentDir !== codingDir
      ? join(docParentDir, 'solutions')
      : join(codingDir, slug, 'solutions')

  let solutionDir = defaultSolutionDir
  if (doc.meta.solution_file) {
    try {
      const existingAbs = await assertInsidePracticeDir(
        workspacePath,
        join(workspacePath, doc.meta.solution_file)
      )
      solutionDir = dirname(existingAbs)
    } catch {
      solutionDir = defaultSolutionDir
    }
  }

  const solutionAbs = await assertInsidePracticeDir(
    workspacePath,
    join(solutionDir, langMeta.fileName)
  )
  await fs.mkdir(solutionDir, { recursive: true })

  if (codeOverride !== null && codeOverride !== undefined) {
    await writeTextAtomic(solutionAbs, String(codeOverride))
  } else if (!existsSync(solutionAbs)) {
    const initialCode =
      doc.spec?.starterCodeByLanguage?.[langMeta.label] ||
      (langMeta.label === (doc.spec?.language || doc.meta?.language) ? doc.spec?.starterCode : '') ||
      buildDefaultStarterTemplate(langMeta.label, doc.meta?.title || 'Solusi')
    await writeTextAtomic(solutionAbs, String(initialCode))
  }

  return {
    solutionAbs,
    solutionDir,
    solutionRel: relative(workspacePath, solutionAbs).replace(/\\/g, '/'),
    langMeta
  }
}

export async function saveCodingDraft({ workspacePath, filePath, code = '', language = null }) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }
  const { solutionRel } = await ensureSolutionFile(workspacePath, doc, code, language)

  if (!doc.meta.solution_file || doc.meta.solution_file !== solutionRel) {
    await withPracticeFileLock(doc.path, async () => {
      const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
      if (!latestDoc.meta.solution_file || latestDoc.meta.solution_file !== solutionRel) {
        const updatedJson = serializeCodingPracticeJson({
          meta: { ...latestDoc.meta, solution_file: solutionRel },
          descriptionMarkdown: latestDoc.descriptionMarkdown,
          spec: latestDoc.spec
        })
        await writeJsonAtomicUnlocked(doc.path, updatedJson)
        practiceSummaryCache.delete(doc.path)
      }
    })
  }

  return { ok: true, solutionFile: solutionRel }
}

export async function switchCodingLanguage({
  workspacePath,
  filePath,
  targetLanguage,
  currentCode = null
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const nextLang = normalizeCodingLanguageLabel(targetLanguage, '')
  if (!nextLang) {
    throw new Error(`Bahasa pemrograman "${targetLanguage}" tidak dikenali.`)
  }

  const langMode = doc.spec?.languageMode || 'restricted'
  const allowed = Array.isArray(doc.spec?.allowedLanguages) ? doc.spec.allowedLanguages : []
  if (langMode === 'restricted' && !allowed.includes(nextLang)) {
    throw new Error(
      `Soal ini membatasi bahasa pemrograman hanya pada: ${allowed.join(', ') || doc.meta.language}.`
    )
  }

  const prevLang = doc.meta.language || doc.spec?.language || 'Python'
  if (currentCode !== null && currentCode !== undefined) {
    await ensureSolutionFile(workspacePath, doc, currentCode, prevLang)
  }

  const nextStarterMap = { ...(doc.spec?.starterCodeByLanguage || {}) }
  if (!nextStarterMap[nextLang]) {
    nextStarterMap[nextLang] = buildDefaultStarterTemplate(nextLang, doc.meta.title || 'Solusi')
  }

  const { solutionRel } = await ensureSolutionFile(
    workspacePath,
    {
      ...doc,
      spec: {
        ...doc.spec,
        starterCodeByLanguage: nextStarterMap
      }
    },
    null,
    nextLang
  )

  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
    const mergedStarterMap = {
      ...(latestDoc.spec?.starterCodeByLanguage || {}),
      ...nextStarterMap
    }
    const updatedJson = serializeCodingPracticeJson({
      meta: {
        ...latestDoc.meta,
        language: nextLang,
        solution_file: solutionRel
      },
      descriptionMarkdown: latestDoc.descriptionMarkdown,
      spec: {
        ...latestDoc.spec,
        language: nextLang,
        starterCode: mergedStarterMap[nextLang],
        starterCodeByLanguage: mergedStarterMap
      }
    })

    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    practiceSummaryCache.delete(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return { ok: true, item: updatedItem, list }
}

export async function evaluateDebuggingIdentification({
  workspacePath,
  filePath,
  selected = null,
  answer = '',
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }
  if (doc.spec?.codingMode !== 'debugging' || !doc.spec?.bugIdentification) {
    throw new Error('Latihan ini bukan mode Debugging dengan tahap identifikasi bug.')
  }

  const bugId = doc.spec.bugIdentification
  const isMc = bugId.type === 'multiple_choice'
  const cleanSelected = isMc ? String(selected || '').trim().toUpperCase() : null
  const cleanAnswer = String(answer ?? '').trim()

  if (isMc && !cleanSelected) {
    throw new Error('Pilih salah satu opsi identifikasi masalah terlebih dahulu.')
  }
  if (!isMc && !cleanAnswer) {
    throw new Error('Tuliskan hasil identifikasi masalah terlebih dahulu sebelum mengirim.')
  }

  const systemPrompt = `Kamu adalah Mentor Debugging Software Engineering yang teliti, adil, dan edukatif.
Tugasmu adalah mengevaluasi apakah pelajar telah berhasil mengidentifikasi akar penyebab bug (root cause) pada kode bermasalah pada Tahap 1 sebelum pelajar diizinkan mengedit kode.
Aturan Evaluasi:
1. Nilai apakah identifikasi pelajar secara substansial mengarah ke akar masalah/bug nyata pada kode bermasalah (terima variasi istilah yang setara selama pemahaman tepat).
2. Jika BENAR (isCorrect: true): berikan apresiasi singkat, jelaskan ringkas mengapa analisisnya tepat, dan persilakan pelajar memperbaiki kode di editor.
3. Jika BELUM TEPAT (isCorrect: false): jelaskan mengapa diagnosisnya kurang tepat dan berikan arahan terarah agar pelajar menelaah ulang kode — JANGAN membocorkan solusi kode lengkapnya.
4. Gunakan Bahasa Indonesia yang jelas. Boleh memakai Markdown dan $...$ langsung tanpa backtick.
5. Keluarkan HANYA satu objek JSON valid.`

  const optionsText = isMc
    ? `\nOpsi Pilihan Ganda:\n${Object.entries(bugId.options || {})
        .map(([k, v]) => `${k}. ${v}`)
        .join('\n')}`
    : ''

  const studentResponseText = isMc
    ? `Pilihan pelajar: ${cleanSelected} — "${bugId.options?.[cleanSelected] || ''}"`
    : `Jawaban pelajar:\n${cleanAnswer}`

  const visibleTestsText = (doc.spec?.testCases || [])
    .filter((tc) => !tc?.isHidden)
    .slice(0, 4)
    .map(
      (tc, idx) =>
        `Kasus ${idx + 1} (${tc.description || 'Uji'}): input=${JSON.stringify(tc.input)} -> expected=${JSON.stringify(tc.expectedOutput)}`
    )
    .join('\n')

  const userPrompt = `Evaluasi identifikasi bug tahap 1 untuk tantangan Debugging berikut:

Judul: ${doc.meta.title}
Bidang: ${doc.meta.field}
Bahasa: ${doc.meta.language}

Deskripsi Masalah:
${doc.descriptionMarkdown}

Kode Bermasalah Awal:
\`\`\`${String(doc.meta.language || '').toLowerCase()}
${String(doc.spec?.starterCode || '')}
\`\`\`

Test Case Acuan:
${visibleTestsText}

Pertanyaan Identifikasi Bug:
${bugId.prompt}${optionsText}

${studentResponseText}

Kembalikan HANYA JSON valid dengan struktur tepat:
{
  "isCorrect": true,
  "explanation": "Penjelasan umpan balik yang konstruktif (mendukung Markdown & $...$ langsung)"
}`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  if (!parsed || typeof parsed.isCorrect !== 'boolean') {
    throw new AiServiceError(
      'AI mengembalikan format evaluasi identifikasi bug yang tidak valid. Silakan coba kirim ulang.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const isCorrect = Boolean(parsed.isCorrect)
  const explanation = String(parsed.explanation || '').trim()
  let nextUnlocked = Boolean(bugId.unlocked) || isCorrect

  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
    const latestBugId = latestDoc.spec?.bugIdentification || bugId
    nextUnlocked = Boolean(latestBugId.unlocked) || isCorrect
    const updatedBugId = {
      ...latestBugId,
      status: isCorrect ? 'correct' : 'incorrect',
      selected: isMc ? cleanSelected : null,
      studentAnswer: isMc ? latestBugId.options?.[cleanSelected] || cleanSelected : cleanAnswer,
      explanation,
      unlocked: nextUnlocked,
      evaluatedAt: new Date().toISOString()
    }

    const nextStatus = latestDoc.meta.status === 'solved' ? 'solved' : 'attempted'
    const updatedJson = serializeCodingPracticeJson({
      meta: {
        ...latestDoc.meta,
        status: nextStatus
      },
      descriptionMarkdown: latestDoc.descriptionMarkdown,
      spec: {
        ...latestDoc.spec,
        bugIdentification: updatedBugId
      }
    })

    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    practiceSummaryCache.delete(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return {
    ok: true,
    isCorrect,
    unlocked: nextUnlocked,
    explanation,
    item: updatedItem,
    list
  }
}

const SANDBOX_ENV_ALLOWLIST = [
  'PATH',
  'Path',
  'SYSTEMROOT',
  'SystemRoot',
  'COMSPEC',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LC_ALL',
  'JAVA_HOME',
  'GOROOT',
  'GOPATH',
  'CARGO_HOME',
  'RUSTUP_HOME',
  'DOTNET_ROOT'
]

function buildSanitizedSandboxEnv() {
  const safeEnv = {
    PYTHONUTF8: '1',
    NODE_ENV: 'production'
  }
  for (const key of SANDBOX_ENV_ALLOWLIST) {
    if (process.env[key] !== undefined) {
      safeEnv[key] = process.env[key]
    }
  }
  return safeEnv
}

function killProcessTree(child) {
  if (!child || !child.pid) return
  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    } catch {
      // Abaikan
    }
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      // Fallback ke child.kill
    }
  }
  try {
    child.kill('SIGKILL')
  } catch {
    // Abaikan
  }
}

function spawnSandboxedCommand(cmd, args, { cwd, stdinText = '', timeoutMs = RUN_TIMEOUT_MS }) {
  return new Promise((resolvePromise) => {
    const start = Date.now()
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    let child
    try {
      child = spawn(cmd, args, {
        cwd,
        env: buildSanitizedSandboxEnv(),
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false
      })
    } catch (err) {
      resolvePromise({
        spawnError: err,
        exitCode: -1,
        stdout: '',
        stderr: err?.message || String(err),
        timedOut: false,
        durationMs: Date.now() - start
      })
      return
    }

    const timer = setTimeout(() => {
      timedOut = true
      killProcessTree(child)
    }, timeoutMs)

    const finish = (payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({
        ...payload,
        durationMs: Date.now() - start
      })
    }

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stdout.length)
      }
    })

    child.stderr?.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stderr.length)
      }
    })

    child.on('error', (err) => {
      finish({
        spawnError: err,
        exitCode: -1,
        stdout,
        stderr: stderr || err?.message || String(err),
        timedOut
      })
    })

    child.on('close', (code) => {
      finish({
        spawnError: null,
        exitCode: code ?? 0,
        stdout,
        stderr,
        timedOut
      })
    })

    if (child.stdin) {
      child.stdin.on('error', () => {
        // Abaikan EPIPE bila proses keluar lebih cepat
      })
      if (stdinText !== undefined && stdinText !== null) {
        child.stdin.write(String(stdinText))
      }
      child.stdin.end()
    }
  })
}

async function findAvailableBinary(candidates, cwd) {
  for (const cand of candidates) {
    const res = await spawnSandboxedCommand(cand.cmd, cand.probeArgs || ['--version'], {
      cwd,
      timeoutMs: 3000
    })
    if (!res.spawnError && res.exitCode === 0) {
      return cand
    }
  }
  return null
}

async function prepareExecutionCommand(language, solutionAbs, solutionDir) {
  const key = String(language || 'Python').trim().toLowerCase()
  const isWin = process.platform === 'win32'
  const outBin = join(solutionDir, isWin ? 'solution_run.exe' : 'solution_run')

  if (key === 'python') {
    const py = await findAvailableBinary(
      isWin
        ? [
            { cmd: 'python', args: [] },
            { cmd: 'py', args: ['-3'] },
            { cmd: 'python3', args: [] }
          ]
        : [
            { cmd: 'python3', args: [] },
            { cmd: 'python', args: [] }
          ],
      solutionDir
    )
    if (!py) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Runtime Python tidak ditemukan di PATH sistem. Instal Python 3 untuk menjalankan uji lokal.'
      }
    }
    return { ok: true, runCmd: py.cmd, runArgs: [...py.args, solutionAbs] }
  }

  if (key === 'javascript') {
    const nodeBin = await findAvailableBinary([{ cmd: 'node', args: [] }], solutionDir)
    if (!nodeBin) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Runtime Node.js tidak ditemukan di PATH sistem.'
      }
    }
    return { ok: true, runCmd: nodeBin.cmd, runArgs: [solutionAbs] }
  }

  if (key === 'typescript') {
    const nodeBin = await findAvailableBinary([{ cmd: 'node', args: [] }], solutionDir)
    if (nodeBin) {
      return { ok: true, runCmd: nodeBin.cmd, runArgs: ['--experimental-strip-types', solutionAbs] }
    }
    return {
      ok: false,
      runtimeMissing: true,
      error: 'Runtime Node.js untuk mengeksekusi TypeScript tidak ditemukan di PATH sistem.'
    }
  }

  if (key === 'go') {
    const goBin = await findAvailableBinary([{ cmd: 'go', probeArgs: ['version'] }], solutionDir)
    if (!goBin) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler Go tidak ditemukan di PATH sistem. Instal Go untuk menjalankan uji lokal.'
      }
    }
    const buildRes = await spawnSandboxedCommand('go', ['build', '-o', outBin, solutionAbs], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi Go gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  if (key === 'c++' || key === 'cpp') {
    const cpp = await findAvailableBinary(
      [
        { cmd: 'g++', probeArgs: ['--version'] },
        { cmd: 'clang++', probeArgs: ['--version'] }
      ],
      solutionDir
    )
    if (!cpp) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler C++ (g++ / clang++) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand(
      cpp.cmd,
      ['-std=c++17', '-O2', solutionAbs, '-o', outBin],
      { cwd: solutionDir, timeoutMs: COMPILE_TIMEOUT_MS }
    )
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi C++ gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  if (key === 'c') {
    const cc = await findAvailableBinary(
      [
        { cmd: 'gcc', probeArgs: ['--version'] },
        { cmd: 'clang', probeArgs: ['--version'] }
      ],
      solutionDir
    )
    if (!cc) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler C (gcc / clang) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand(cc.cmd, ['-O2', solutionAbs, '-o', outBin], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi C gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  if (key === 'java') {
    const javac = await findAvailableBinary([{ cmd: 'javac', probeArgs: ['-version'] }], solutionDir)
    if (!javac) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'JDK (javac/java) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand('javac', [solutionAbs], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi Java gagal.'
      }
    }
    return { ok: true, runCmd: 'java', runArgs: ['-cp', solutionDir, 'Main'] }
  }

  if (key === 'rust') {
    const rustc = await findAvailableBinary([{ cmd: 'rustc', probeArgs: ['--version'] }], solutionDir)
    if (!rustc) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler Rust (rustc) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand('rustc', [solutionAbs, '-o', outBin], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi Rust gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  return {
    ok: false,
    runtimeMissing: true,
    error: `Eksekusi lokal untuk bahasa "${language}" belum didukung.`
  }
}

function normalizeOutputForCompare(str = '') {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()
}

export async function runCodingTests({
  workspacePath,
  filePath,
  code,
  includeHidden = false,
  customInput = null
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const language = doc.meta.language || doc.spec?.language || 'Python'
  const { solutionAbs, solutionDir } = await ensureSolutionFile(workspacePath, doc, code)
  const prepared = await prepareExecutionCommand(language, solutionAbs, solutionDir)

  if (!prepared.ok) {
    return {
      ok: false,
      runtimeMissing: Boolean(prepared.runtimeMissing),
      compileError: Boolean(prepared.compileError),
      error: prepared.error,
      ranAt: new Date().toISOString(),
      passedCount: 0,
      totalCount: (doc.spec?.testCases || []).length,
      results: []
    }
  }

  if (customInput !== null && customInput !== undefined) {
    const execRes = await spawnSandboxedCommand(prepared.runCmd, prepared.runArgs, {
      cwd: solutionDir,
      stdinText: String(customInput),
      timeoutMs: RUN_TIMEOUT_MS
    })
    return {
      ok: true,
      mode: 'custom',
      stdout: execRes.stdout,
      stderr: execRes.stderr,
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      durationMs: execRes.durationMs,
      ranAt: new Date().toISOString()
    }
  }

  const allCases = Array.isArray(doc.spec?.testCases) ? doc.spec.testCases : []
  const effectiveCases = includeHidden ? allCases : allCases.filter((tc) => !tc.isHidden)

  const results = []
  let passedCount = 0

  for (const tc of effectiveCases) {
    const execRes = await spawnSandboxedCommand(prepared.runCmd, prepared.runArgs, {
      cwd: solutionDir,
      stdinText: String(tc.input ?? ''),
      timeoutMs: RUN_TIMEOUT_MS
    })

    const actualNorm = normalizeOutputForCompare(execRes.stdout)
    const expectedNorm = normalizeOutputForCompare(tc.expectedOutput)
    const passed = !execRes.timedOut && execRes.exitCode === 0 && actualNorm === expectedNorm
    const isHiddenCase = Boolean(tc.isHidden)

    if (passed) passedCount += 1

    results.push({
      id: tc.id,
      description: isHiddenCase ? 'Kasus Uji Tersembunyi' : tc.description,
      isHidden: isHiddenCase,
      input: isHiddenCase ? null : tc.input,
      expectedOutput: isHiddenCase ? null : tc.expectedOutput,
      actualOutput: isHiddenCase ? null : execRes.stdout,
      stderr: isHiddenCase
        ? execRes.stderr
          ? 'Terjadi galat runtime pada kasus uji tersembunyi.'
          : ''
        : execRes.stderr,
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      durationMs: execRes.durationMs,
      passed
    })
  }

  return {
    ok: true,
    mode: includeHidden ? 'all' : 'visible',
    ranAt: new Date().toISOString(),
    passedCount,
    totalCount: effectiveCases.length,
    allPassed: effectiveCases.length > 0 && passedCount === effectiveCases.length,
    results
  }
}

export async function submitCodingSolution({
  workspacePath,
  filePath,
  code,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const isDebugging = doc.spec?.codingMode === 'debugging'
  const bugId = doc.spec?.bugIdentification
  if (isDebugging && bugId?.enabled && !bugId?.unlocked) {
    throw new Error(
      'Selesaikan Tahap 1 (Identifikasi Masalah) terlebih dahulu sebelum mengirim perbaikan kode.'
    )
  }

  const { solutionRel } = await ensureSolutionFile(workspacePath, doc, code)
  const runResult = await runCodingTests({
    workspacePath,
    filePath,
    code,
    includeHidden: true
  })

  const systemPrompt = isDebugging
    ? `Kamu adalah Mentor Debugging & Reviewer Kode Software Engineering.
Tugasmu:
1. Tinjau kode perbaikan pelajar dibandingkan kode bermasalah awal, hasil eksekusi test case (termasuk kasus tersembunyi), kompleksitas waktu & ruang, serta kebersihan perbaikan bug.
2. Pastikan akar penyebab bug benar-benar diperbaiki dengan bersih (bukan hardcode atau tambal sulam rapuh).
3. Jika solusi belum lulus semua test case atau masih ada celah, JANGAN langsung menuliskan kode solusi lengkap — berikan panduan terarah agar pelajar bisa memperbaikinya sendiri.
4. Gunakan Bahasa Indonesia yang jelas dan konstruktif.
5. Kembalikan HANYA satu objek JSON valid.`
    : `Kamu adalah Mentor Coding & Reviewer Kode Software Engineering.
Tugasmu:
1. Tinjau solusi kode pelajar berdasarkan deskripsi masalah, hasil eksekusi test case (termasuk kasus tersembunyi), kompleksitas waktu & ruang, serta kualitas rekayasa kode.
2. Jika solusi belum lulus semua test case atau memiliki celah logika, JANGAN langsung menuliskan kode solusi lengkap — berikan analisis bug dan panduan perbaikan agar pelajar dapat menyelesaikannya sendiri.
3. Gunakan Bahasa Indonesia yang jelas dan konstruktif.
4. Kembalikan HANYA satu objek JSON valid.`

  const testSummaryText = runResult.ok
    ? `Lulus ${runResult.passedCount}/${runResult.totalCount} test case.\nDetail:\n${JSON.stringify(
        runResult.results.map((r) => ({
          description: r.description,
          passed: r.passed,
          exitCode: r.exitCode,
          timedOut: r.timedOut,
          expected: r.isHidden ? '(hidden)' : r.expectedOutput,
          actual: r.isHidden ? (r.passed ? '(sesuai)' : '(tidak sesuai)') : r.actualOutput,
          stderr: r.stderr ? r.stderr.slice(0, 400) : ''
        })),
        null,
        2
      )}`
    : `Eksekusi lokal tidak selesai (${runResult.compileError ? 'Galat Kompilasi' : 'Runtime tidak tersedia'}): ${runResult.error}`

  const debuggingDiffContext = isDebugging
    ? `\nKode Bermasalah Awal (Sebelum Diperbaiki):
\`\`\`${String(doc.meta.language || '').toLowerCase()}
${String(doc.spec?.starterCode || '')}
\`\`\`
Identifikasi Bug Pelajar (Tahap 1): ${bugId?.studentAnswer || '(sudah diverifikasi)'}\n`
    : ''

  const userPrompt = `Tinjau solusi kode pelajar untuk latihan berikut:

Judul: ${doc.meta.title}
Mode: ${isDebugging ? 'Debugging (Perbaikan Bug)' : 'Implementasi Solusi'}
Bidang: ${doc.meta.field}
Bahasa: ${doc.meta.language}
Tingkat Kesulitan: ${doc.meta.difficulty}/10

Deskripsi Soal:
${doc.descriptionMarkdown}${debuggingDiffContext}

Kode Pelajar:
\`\`\`${String(doc.meta.language || '').toLowerCase()}
${String(code || '')}
\`\`\`

Hasil Eksekusi Test Case:
${testSummaryText}

Kembalikan HANYA JSON valid dengan struktur berikut:
{
  "verdict": "accepted | needs_improvement",
  "summary": "Ringkasan evaluasi solusi dalam 2-3 kalimat",
  "timeComplexity": "Contoh: O(n log n)",
  "spaceComplexity": "Contoh: O(n)",
  "strengths": ["Kelebihan 1", "Kelebihan 2"],
  "improvements": ["Saran perbaikan atau edge case yang perlu ditangani"],
  "guidance": "Panduan teknis atau analisis mendalam (mendukung Markdown & $...$ langsung tanpa dibungkus backtick)"
}`

  let review = null
  let aiError = null

  try {
    const aiRes = await runStructuredAiCompletion({
      workspacePath,
      model,
      thinkingLevel,
      externalAgentId,
      systemPrompt,
      userPrompt
    })
    const parsed = extractJsonFromAiText(aiRes.text)
    if (!parsed || !parsed.summary) {
      throw new AiServiceError(
        'AI mengembalikan format review kode yang tidak valid.',
        { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
      )
    }
    review = {
      verdict: parsed.verdict === 'accepted' ? 'accepted' : 'needs_improvement',
      summary: String(parsed.summary || '').trim(),
      timeComplexity: String(parsed.timeComplexity || '-').trim(),
      spaceComplexity: String(parsed.spaceComplexity || '-').trim(),
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map(String) : [],
      guidance: String(parsed.guidance || '').trim(),
      reviewedAt: new Date().toISOString()
    }
  } catch (err) {
    aiError = {
      message: err?.message || 'Gagal memperoleh review kode dari AI.',
      code: err?.code || 'AI_ERROR',
      needsSettings: Boolean(err?.needsSettings),
      isRateLimit: Boolean(err?.isRateLimit)
    }
  }

  const isSolved = runResult.ok
    ? Boolean(runResult.allPassed)
    : Boolean(review && review.verdict === 'accepted')

  const score =
    runResult.ok && runResult.totalCount > 0
      ? Math.round((runResult.passedCount / runResult.totalCount) * 100)
      : isSolved
        ? 100
        : 0

  const nextStatus = isSolved ? 'solved' : 'attempted'
  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
    const updatedSpec = {
      ...latestDoc.spec,
      lastRun: runResult,
      lastReview: review || latestDoc.spec?.lastReview || null
    }
    const updatedJson = serializeCodingPracticeJson({
      meta: {
        ...latestDoc.meta,
        solution_file: solutionRel,
        status: nextStatus,
        score,
        last_submitted_at: new Date().toISOString()
      },
      descriptionMarkdown: latestDoc.descriptionMarkdown,
      spec: updatedSpec
    })
    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    practiceSummaryCache.delete(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return {
    item: updatedItem,
    list,
    runResult,
    review,
    aiError
  }
}
