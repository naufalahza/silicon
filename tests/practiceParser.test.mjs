import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseQuestionPracticeDocument,
  serializeQuestionPracticeDocument,
  parseCodingPracticeDocument,
  serializeCodingPracticeDocument
} from '../src/main/practiceParser.js'

test('practiceParser: standalone multiple_choice round-trip preserves 5 options and LaTeX', () => {
  const latexPrompt =
    'Hitung $\\nabla f(\\theta)$ untuk $f(\\theta) = \\frac{\\alpha}{\\beta}\\rho + \\text{bias}$ dengan $\\theta \\neq 0$ dan $\\to \\infty$.'
  const latexExplanation =
    'Gunakan turunan parsial $\\theta$, $\\nabla$, $\\rho$, $\\beta$, $\\forall x \\in \\mathbb{R}$, serta baris ganda `\\\\` dan kutip "teks".'

  const doc = {
    meta: {
      id: 'q-latex-mc',
      title: 'Gradien $\\nabla \\theta$ & $\\rho$-norm',
      field: 'Kalkulus Multivariabel',
      difficulty: 3,
      question_style: 'to_the_point',
      answer_type: 'multiple_choice',
      status: 'correct',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z'
    },
    question: {
      prompt: latexPrompt,
      answer: {
        type: 'multiple_choice',
        options: {
          A: '$\\theta \\cdot \\nabla \\rho$',
          B: '$\\frac{\\theta}{\\beta} + \\text{const}$',
          C: '$\\rho \\to 0$',
          D: '$\\nabla^2 \\theta$',
          E: '$\\forall \\theta \\neq \\rho$'
        },
        selected: 'A',
        status: 'correct',
        explanation: latexExplanation
      },
      sub_questions: []
    }
  }

  const serialized = serializeQuestionPracticeDocument(doc)
  const parsed = parseQuestionPracticeDocument(serialized)

  assert.equal(parsed.meta.title, doc.meta.title)
  assert.equal(parsed.question.prompt, latexPrompt)
  assert.equal(parsed.question.answer.type, 'multiple_choice')
  assert.equal(parsed.question.answer.selected, 'A')
  assert.equal(parsed.question.answer.status, 'correct')
  assert.equal(parsed.question.answer.explanation, latexExplanation)
  assert.equal(parsed.question.answer.options.A, '$\\theta \\cdot \\nabla \\rho$')
  assert.equal(parsed.question.answer.options.B, '$\\frac{\\theta}{\\beta} + \\text{const}$')
  assert.equal(parsed.question.answer.options.C, '$\\rho \\to 0$')
  assert.equal(parsed.question.answer.options.D, '$\\nabla^2 \\theta$')
  assert.equal(parsed.question.answer.options.E, '$\\forall \\theta \\neq \\rho$')
})

test('practiceParser: recursive sub_questions supports numeric, short_text, and markdown_text answers', () => {
  const doc = {
    meta: {
      id: 'q-nested-1',
      title: 'Analisis Kompleksitas Rekursif',
      field: 'Algoritma & Struktur Data',
      difficulty: 4,
      question_style: 'long_form',
      status: 'in_progress'
    },
    question: {
      prompt: 'Diberikan relasi rekurensi $T(n) = 2T(n/2) + n$.',
      sub_questions: [
        {
          id: 'a',
          label: 'a',
          prompt: 'Berapa nilai $\\log_2 8$?',
          answer: {
            type: 'numeric',
            value: '3',
            status: 'correct',
            explanation: 'Karena $2^3 = 8$.'
          },
          sub_questions: []
        },
        {
          id: 'b',
          label: 'b',
          prompt: 'Tuliskan kompleksitas asimtotik.',
          sub_questions: [
            {
              id: 'b.i',
              label: 'i',
              prompt: 'Notasi Big-Theta:',
              answer: {
                type: 'short_text',
                value: '$\\Theta(n \\log n)$',
                status: 'correct',
                explanation: 'Kasus 2 Master Theorem.'
              },
              sub_questions: []
            },
            {
              id: 'b.ii',
              label: 'ii',
              prompt: 'Jelaskan alasannya secara singkat.',
              answer: {
                type: 'markdown_text',
                value: 'Pohon rekursi memiliki kedalaman $\\log_2 n$ dengan biaya $n$ per level.',
                status: 'unanswered',
                explanation: ''
              },
              sub_questions: []
            }
          ]
        }
      ]
    }
  }

  const serialized = serializeQuestionPracticeDocument(doc)
  const parsed = parseQuestionPracticeDocument(serialized)

  assert.equal(parsed.question.sub_questions.length, 2)
  assert.equal(parsed.question.sub_questions[0].answer.type, 'numeric')
  assert.equal(parsed.question.sub_questions[0].answer.value, 3)
  assert.equal(parsed.question.sub_questions[0].answer.status, 'correct')
  assert.equal(parsed.question.sub_questions[1].sub_questions.length, 2)
  assert.equal(parsed.question.sub_questions[1].sub_questions[0].answer.value, '$\\Theta(n \\log n)$')
  assert.equal(parsed.question.sub_questions[1].sub_questions[1].answer.type, 'markdown_text')
})

test('practiceParser: coding practice debugging spec round-trip preserves bugIdentification & testCases', () => {
  const codingDoc = {
    meta: {
      id: 'c-debug-1',
      title: 'Perbaiki Off-by-One Binary Search',
      field: 'Algoritma',
      difficulty: 3,
      coding_mode: 'debugging',
      language: 'Python',
      language_mode: 'restricted',
      solution_file: '_solutions/binary-search/solution.py'
    },
    descriptionMarkdown: 'Temukan bug pada implementasi binary search berikut.',
    spec: {
      codingMode: 'debugging',
      language: 'Python',
      languageMode: 'restricted',
      allowedLanguages: ['Python'],
      timeLimitMs: 2000,
      starterCode: 'def search(arr, x):\n    lo, hi = 0, len(arr)\n    return -1\n',
      bugIdentification: {
        prompt: 'Di baris mana bug terjadi?',
        type: 'multiple_choice',
        options: {
          A: 'hi diinisialisasi ke len(arr) tanpa batas eksklusif konsisten',
          B: 'lo dimulai dari 0',
          C: 'return -1 tidak valid',
          D: 'arr tidak boleh berupa list',
          E: 'x harus string'
        },
        selected: 'A',
        status: 'correct',
        explanation: 'Batas atas tidak konsisten dengan kondisi loop.'
      },
      testCases: [
        { name: 'Kasus Dasar', input: '1 3 5\n3', expectedOutput: '1', isHidden: false },
        { name: 'Kasus Tersembunyi', input: '2 4 6\n6', expectedOutput: '2', isHidden: true }
      ]
    }
  }

  const serialized = serializeCodingPracticeDocument(codingDoc)
  const parsed = parseCodingPracticeDocument(serialized)

  assert.equal(parsed.meta.coding_mode, 'debugging')
  assert.equal(parsed.spec.codingMode, 'debugging')
  assert.equal(parsed.spec.language, 'Python')
  assert.equal(parsed.spec.bugIdentification.selected, 'A')
  assert.equal(parsed.spec.bugIdentification.status, 'correct')
  assert.equal(parsed.spec.testCases.length, 2)
  assert.equal(parsed.spec.testCases[0].isHidden, false)
  assert.equal(parsed.spec.testCases[1].isHidden, true)
})
