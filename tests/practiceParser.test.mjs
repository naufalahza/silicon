import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseQuestionPracticeDocument,
  parseCodingPracticeDocument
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

test('practiceParser: legacy Markdown multiple_choice parser preserves 5 options and LaTeX', () => {
  const latexPrompt =
    'Hitung $\\nabla f(\\theta)$ untuk $f(\\theta) = \\frac{\\alpha}{\\beta}\\rho + \\text{bias}$ dengan $\\theta \\neq 0$ dan $\\to \\infty$.'
  const latexExplanation =
    'Gunakan turunan parsial $\\theta$, $\\nabla$, $\\rho$, $\\beta$, $\\forall x \\in \\mathbb{R}$, serta baris ganda `\\\\` dan kutip "teks".'

  const legacyMarkdown = [
    '---',
    'title: "Gradien $\\\\nabla \\\\theta$ & $\\\\rho$-norm"',
    'type: questions',
    'style: to_the_point',
    'field: Kalkulus Multivariabel',
    'difficulty: 3',
    'status: solved',
    '---',
    '',
    '~~~question',
    'difficulty: 3',
    'field: Kalkulus Multivariabel',
    'style: to_the_point',
    'prompt: |',
    `  ${latexPrompt}`,
    'answer:',
    '  type: multiple_choice',
    '  status: correct',
    '  selected: A',
    '  options:',
    '    A: "$\\\\theta \\\\cdot \\\\nabla \\\\rho$"',
    '    B: "$\\\\frac{\\\\theta}{\\\\beta} + \\\\text{const}$"',
    '    C: "$\\\\rho \\\\to 0$"',
    '    D: "$\\\\nabla^2 \\\\theta$"',
    '    E: "$\\\\forall \\\\theta \\\\neq \\\\rho$"',
    '  explanation: |',
    `    ${latexExplanation}`,
    '~~~',
    ''
  ].join('\n')

  const parsed = parseQuestionPracticeDocument(legacyMarkdown)

  assert.equal(parsed.meta.title, 'Gradien $\\nabla \\theta$ & $\\rho$-norm')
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

test('practiceParser: legacy Markdown recursive sub_questions supports numeric, short_text, and markdown_text answers', () => {
  const legacyMarkdown = [
    '---',
    'title: Analisis Kompleksitas Rekursif',
    'type: questions',
    'style: long_form',
    'field: "Algoritma & Struktur Data"',
    'difficulty: 4',
    '---',
    '',
    '~~~question',
    'difficulty: 4',
    'field: "Algoritma & Struktur Data"',
    'style: long_form',
    'prompt: |',
    '  Diberikan relasi rekurensi $T(n) = 2T(n/2) + n$.',
    'sub_questions:',
    '  - id: a',
    '    label: a',
    '    prompt: |',
    '      Berapa nilai $\\log_2 8$?',
    '    answer:',
    '      type: numeric',
    '      status: correct',
    '      value: 3',
    '      explanation: |',
    '        Karena $2^3 = 8$.',
    '  - id: b',
    '    label: b',
    '    prompt: |',
    '      Tuliskan kompleksitas asimtotik.',
    '    sub_questions:',
    '      - id: b.i',
    '        label: i',
    '        prompt: |',
    '          Notasi Big-Theta:',
    '        answer:',
    '          type: short_text',
    '          status: correct',
    '          value: "$\\\\Theta(n \\\\log n)$"',
    '          explanation: |',
    '            Kasus 2 Master Theorem.',
    '      - id: b.ii',
    '        label: ii',
    '        prompt: |',
    '          Jelaskan alasannya secara singkat.',
    '        answer:',
    '          type: markdown_text',
    '          status: unanswered',
    '          value: |',
    '            Pohon rekursi memiliki kedalaman $\\log_2 n$ dengan biaya $n$ per level.',
    '          explanation: ""',
    '~~~',
    ''
  ].join('\n')

  const parsed = parseQuestionPracticeDocument(legacyMarkdown)

  assert.equal(parsed.question.sub_questions.length, 2)
  assert.equal(parsed.question.sub_questions[0].answer.type, 'numeric')
  assert.equal(parsed.question.sub_questions[0].answer.value, 3)
  assert.equal(parsed.question.sub_questions[0].answer.status, 'correct')
  assert.equal(parsed.question.sub_questions[1].sub_questions.length, 2)
  assert.equal(parsed.question.sub_questions[1].sub_questions[0].answer.value, '$\\Theta(n \\log n)$')
  assert.equal(parsed.question.sub_questions[1].sub_questions[1].answer.type, 'markdown_text')
})

test('practiceParser: legacy Markdown coding debugging spec preserves bugIdentification & testCases', () => {
  const legacySpec = {
    codingMode: 'debugging',
    language: 'Python',
    languageMode: 'restricted',
    allowedLanguages: ['Python'],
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
      { id: 'tc_1', description: 'Kasus Dasar', input: '1 3 5\n3', expectedOutput: '1', isHidden: false },
      { id: 'tc_2', description: 'Kasus Tersembunyi', input: '2 4 6\n6', expectedOutput: '2', isHidden: true }
    ]
  }

  const legacyMarkdown = [
    '---',
    'title: Perbaiki Off-by-One Binary Search',
    'type: coding',
    'coding_mode: debugging',
    'language_mode: restricted',
    'language: Python',
    'field: Algoritma',
    'difficulty: 3',
    'solution_file: _solutions/binary-search/solution.py',
    '---',
    '',
    'Temukan bug pada implementasi binary search berikut.',
    '',
    '~~~coding-spec',
    JSON.stringify(legacySpec, null, 2),
    '~~~',
    ''
  ].join('\n')

  const parsed = parseCodingPracticeDocument(legacyMarkdown)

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

test('practiceJson: preserves optional working_process on non-essay answered questions and omits on unanswered/markdown_text', () => {
  const doc = {
    meta: { title: 'Uji Proses Berpikir', field: 'Struktur Data', difficulty: 3 },
    question: {
      style: 'long_form',
      prompt: 'Analisis pohon biner.',
      sub_questions: [
        {
          id: 'a',
          label: 'a',
          prompt: 'Tinggi minimum pohon dengan 7 node?',
          answer: {
            type: 'numeric',
            status: 'correct',
            value: 2,
            working_process: 'Diketahui n = 7. Ditanya tinggi minimum. Penyelesaian: floor(log2(7)) = 2.',
            explanation: 'Tepat.'
          }
        },
        {
          id: 'b',
          label: 'b',
          prompt: 'Pilih traversal terurut untuk BST.',
          answer: {
            type: 'multiple_choice',
            status: 'correct',
            selected: 'B',
            options: { A: 'Preorder', B: 'Inorder', C: 'Postorder', D: 'Level', E: 'Reverse' },
            working_process: 'BST kiri < root < kanan sehingga inorder menghasilkan urutan menaik.',
            explanation: 'Benar.'
          }
        },
        {
          id: 'c',
          label: 'c',
          prompt: 'Belum dijawab.',
          answer: {
            type: 'short_text',
            status: 'unanswered',
            value: '',
            working_process: 'Harus tidak tersimpan jika belum dijawab.'
          }
        }
      ]
    }
  }

  const serialized = serializeQuestionPracticeJson(doc)
  const parsed = parseQuestionPracticeJson(serialized)
  assert.match(parsed.question.sub_questions[0].answer.working_process, /Diketahui n = 7/)
  assert.match(parsed.question.sub_questions[1].answer.working_process, /inorder/)
  assert.equal(parsed.question.sub_questions[2].answer.working_process, undefined)
})
