import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseQuestionPracticeDocument,
  serializeQuestionPracticeDocument,
  parseCodingPracticeDocument,
  serializeCodingPracticeDocument
} from '../src/main/practiceParser.js'
import {
  PRACTICE_JSON_SCHEMA_VERSION,
  serializeQuestionPracticeJson,
  parseQuestionPracticeJson,
  parseQuestionPracticeSummaryJson,
  serializeCodingPracticeJson,
  parseCodingPracticeJson,
  parseQuestionPracticeAuto,
  parseCodingPracticeAuto
} from '../src/main/utils/practiceJson.js'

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

test('practiceJson: question JSON round-trip preserves schemaVersion, LaTeX, stats, and nested answers', () => {
  const doc = {
    meta: {
      title: 'Optimasi Gradien $\\nabla_{\\theta} L$',
      field: 'Machine Learning',
      subtopic: 'Gradient Descent',
      language: 'Indonesia',
      difficulty: 4,
      goal: 'Menguji penurunan aturan rantai dan analisis konvergensi',
      source_notes: ['Optimasi/Catatan A.md'],
      created_at: '2026-04-01T10:00:00.000Z',
      last_submitted_at: '2026-04-01T10:05:00.000Z'
    },
    question: {
      style: 'long_form',
      difficulty: 4,
      field: 'Machine Learning',
      prompt: 'Diberikan fungsi loss $L(\\theta) = \\frac{1}{2}\\|X\\theta - y\\|_2^2 + \\lambda \\rho(\\theta)$.',
      sub_questions: [
        {
          id: 'a',
          label: 'a',
          prompt: 'Pilih bentuk gradien suku pertama terhadap $\\theta$:',
          answer: {
            type: 'multiple_choice',
            options: {
              A: '$X^\\top (X\\theta - y)$',
              B: '$X(X\\theta - y)$',
              C: '$\\theta^\\top X$',
              D: '$\\nabla^2 \\theta$',
              E: '$\\rho(\\theta)$'
            },
            selected: 'A',
            status: 'correct',
            explanation: 'Turunan $\\frac{1}{2}(X\\theta - y)^\\top (X\\theta - y)$ menghasilkan $X^\\top(X\\theta - y)$.'
          },
          sub_questions: []
        },
        {
          id: 'b',
          label: 'b',
          prompt: 'Laju belajar $\\eta$ jika $\\|X\\|_2 = 2$ dan $\\eta = 1/\\|X\\|_2^2$:',
          answer: {
            type: 'numeric',
            value: '0.25',
            status: 'incorrect',
            explanation: 'Seharusnya $1/4 = 0.25$.'
          },
          sub_questions: []
        }
      ]
    }
  }

  const serialized = serializeQuestionPracticeJson(doc)
  const rawObj = JSON.parse(serialized)
  assert.equal(rawObj.schemaVersion, PRACTICE_JSON_SCHEMA_VERSION)
  assert.equal(rawObj.kind, 'questions')
  assert.equal(rawObj.meta.status, 'attempted')
  assert.equal(rawObj.meta.score, 50)

  const parsed = parseQuestionPracticeJson(serialized)
  assert.equal(parsed.meta.title, doc.meta.title)
  assert.deepEqual(parsed.meta.source_notes, ['Optimasi/Catatan A.md'])
  assert.equal(parsed.meta.status, 'attempted')
  assert.equal(parsed.meta.score, 50)
  assert.equal(parsed.question.sub_questions[0].answer.options.A, '$X^\\top (X\\theta - y)$')
  assert.equal(parsed.question.sub_questions[1].answer.value, 0.25)

  const summary = parseQuestionPracticeSummaryJson(serialized)
  assert.equal(summary.stats.totalParts, 2)
  assert.equal(summary.stats.correctParts, 1)

  const autoParsed = parseQuestionPracticeAuto(serialized, 'Fallback', 'q.json')
  assert.equal(autoParsed.meta.title, doc.meta.title)
})

test('practiceJson: coding JSON round-trip preserves problem spec, bugIdentification, lastRun, and lastReview', () => {
  const codingDoc = {
    meta: {
      title: 'Binary Search Debug',
      field: 'Algoritma',
      subtopic: 'Pencarian Biner',
      language: 'Python',
      coding_mode: 'debugging',
      language_mode: 'restricted',
      allowed_languages: ['Python'],
      difficulty: 3,
      status: 'solved',
      score: 100,
      solution_file: '.silicon/practice/coding/binary-search-debug/solutions/solution.py',
      created_at: '2026-04-01T11:00:00.000Z',
      last_submitted_at: '2026-04-01T11:10:00.000Z'
    },
    descriptionMarkdown: 'Temukan bug *off-by-one* pada pencarian biner.',
    spec: {
      codingMode: 'debugging',
      languageMode: 'restricted',
      allowedLanguages: ['Python'],
      language: 'Python',
      starterCode: 'def search(a, x):\n    return -1\n',
      starterCodeByLanguage: {
        Python: 'def search(a, x):\n    return -1\n'
      },
      bugIdentification: {
        enabled: true,
        type: 'short_text',
        prompt: 'Jelaskan letak bug:',
        hint: 'Periksa batas hi',
        status: 'correct',
        studentAnswer: 'hi = len(a) menyebabkan loop melewati indeks atau berhenti keliru',
        explanation: 'Tepat.',
        unlocked: true,
        evaluatedAt: '2026-04-01T11:03:00.000Z'
      },
      testCases: [
        { id: 'tc_1', description: 'Dasar', input: '1 2 3\n2', expectedOutput: '1', isHidden: false },
        { id: 'tc_2', description: 'Tepi', input: '1\n9', expectedOutput: '-1', isHidden: true }
      ],
      hints: ['Periksa kondisi while'],
      lastRun: { ok: true, passedCount: 2, totalCount: 2, allPassed: true },
      lastReview: { verdict: 'accepted', summary: 'Perbaikan tepat.' }
    }
  }

  const serialized = serializeCodingPracticeJson(codingDoc)
  const rawObj = JSON.parse(serialized)
  assert.equal(rawObj.schemaVersion, PRACTICE_JSON_SCHEMA_VERSION)
  assert.equal(rawObj.kind, 'coding')

  const parsed = parseCodingPracticeJson(serialized)
  assert.equal(parsed.meta.solution_file, codingDoc.meta.solution_file)
  assert.equal(parsed.meta.status, 'solved')
  assert.equal(parsed.meta.score, 100)
  assert.equal(parsed.spec.bugIdentification.unlocked, true)
  assert.equal(parsed.spec.lastRun.passedCount, 2)
  assert.equal(parsed.spec.lastReview.verdict, 'accepted')
  assert.deepEqual(parsed.spec.hints, ['Periksa kondisi while'])

  const autoParsed = parseCodingPracticeAuto(serialized, 'Fallback', 'problem.json')
  assert.equal(autoParsed.spec.testCases[1].isHidden, true)
})
