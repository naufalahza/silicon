import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  MIN_ROADMAP_NODES,
  getFieldDraftKey,
  safeParseToolArguments,
  normalizeProposedPlan,
  mergeRoadmapPlans,
  validateRoadmapPlan
} from '../src/main/ai/roadmapPlanUtils.js'
import {
  buildUnifiedSystemPrompt,
  buildUnifiedAcpAppendix
} from '../src/main/ai/systemPromptBuilder.js'

const ROOT_DIR = resolve(process.cwd())

function makeBatchModules(startIdx, count, groupOffset = 0) {
  const mods = []
  for (let i = 0; i < count; i += 1) {
    const n = startIdx + i
    const groupIdx = Math.floor(i / 5) + groupOffset + 1
    const links = []
    if (i === 0 && count >= 3) {
      links.push(`Konsep Spesifik ${n + 1}`, `Konsep Spesifik ${n + 2}`)
    } else if (i === 1 && count >= 4) {
      links.push(`Konsep Spesifik ${n + 2}`, `Konsep Spesifik ${n + 3}`)
    } else if (i + 1 < count) {
      links.push(`Konsep Spesifik ${n + 1}`)
    }
    mods.push({
      title: `Konsep Spesifik ${n}`,
      group: `Kelompok ${groupIdx}`,
      level: n <= 15 ? 'Fondasi' : n <= 35 ? 'Inti' : 'Lanjutan',
      mastery: 'PEMULA',
      description: `Penjelasan singkat konsep ${n}.`,
      links
    })
  }
  return mods
}

test('roadmapPlanUtils: safeParseToolArguments parses valid, repairs minor issues, and flags truncated JSON', () => {
  const valid = safeParseToolArguments('{"field_name":"Sistem Operasi","append":true}')
  assert.equal(valid.ok, true)
  assert.equal(valid.args.field_name, 'Sistem Operasi')
  assert.equal(valid.args.append, true)

  const fencedWithTrailingComma = safeParseToolArguments(
    '```json\n{"field_name":"Jaringan",\n"notes":"Baris 1\nBaris 2",}\n```'
  )
  assert.equal(fencedWithTrailingComma.ok, true)
  assert.equal(fencedWithTrailingComma.repaired, true)
  assert.equal(fencedWithTrailingComma.args.field_name, 'Jaringan')
  assert.equal(fencedWithTrailingComma.args.notes, 'Baris 1\nBaris 2')

  const truncated = safeParseToolArguments('{"field_name":"Sistem Operasi","modules":[{"title":"Proses"')
  assert.equal(truncated.ok, false)
  assert.equal(truncated.args.__jsonParseError, true)
  assert.ok(truncated.args.__errorMessage.length > 0)
})

test('roadmapPlanUtils: incremental micro-roadmap (1 group, 5-12 nodes) is valid without 50-node floor and supports workspace references', () => {
  const plan = normalizeProposedPlan({
    field_name: 'Struktur Data',
    se_connection: 'Struktur data pohon menjadi fondasi indeks basis data dan AST compiler.',
    modules: [
      {
        title: 'Terminologi & Properti Tree',
        group: 'Struktur Data Tree',
        level: 'Fondasi',
        mastery: 'PEMULA',
        description: 'Memahami root, leaf, depth, dan height pada pohon.',
        references: [
          {
            title: 'CLRS — Bab 12 Binary Search Trees',
            source_kind: 'workspace',
            workspace_path: 'Buku/CLRS.pdf',
            locator: 'Bab 12',
            type: 'Book'
          }
        ],
        links: ['Binary Tree & Representasi']
      },
      {
        title: 'Binary Tree & Representasi',
        group: 'Struktur Data Tree',
        level: 'Inti',
        mastery: 'PEMULA',
        description: 'Representasi node pointer dan array pada binary tree.',
        links: ['Traversal Preorder Inorder Postorder']
      },
      {
        title: 'Traversal Preorder Inorder Postorder',
        group: 'Struktur Data Tree',
        level: 'Inti',
        mastery: 'PEMULA',
        description: 'Menelusuri node pohon secara rekursif dan iteratif.',
        links: ['Binary Search Tree (BST)']
      },
      {
        title: 'Binary Search Tree (BST)',
        group: 'Struktur Data Tree',
        level: 'Inti',
        mastery: 'PEMULA',
        description: 'Operasi pencarian, penyisipan, dan penghapusan pada BST.',
        links: ['Balanced Tree (AVL & Red-Black)']
      },
      {
        title: 'Balanced Tree (AVL & Red-Black)',
        group: 'Struktur Data Tree',
        level: 'Lanjutan',
        mastery: 'PEMULA',
        description: 'Menjaga tinggi pohon tetap logaritmik melalui rotasi.'
      }
    ]
  })

  assert.equal(MIN_ROADMAP_NODES, 1)
  const v = validateRoadmapPlan(plan)
  assert.equal(v.valid, true)
  assert.equal(v.needsMoreNodes, false)
  assert.equal(v.needsBranchingDag, false)
  assert.equal(v.needsGrouping, false)
  assert.equal(plan.modules[0].references[0].sourceKind, 'workspace')
  assert.equal(plan.modules[0].references[0].workspacePath, 'Buku/CLRS.pdf')
  assert.equal(plan.modules[0].references[0].locator, 'Bab 12')
  assert.equal(plan.modules[0].references[0].url, '')
})

test('roadmapPlanUtils: incremental mergeRoadmapPlans deduplicates titles and merges links', () => {
  const batch1 = normalizeProposedPlan({
    field_name: 'Sistem Operasi',
    se_connection: 'Fondasi eksekusi proses, memori, dan konkurensi sistem modern.',
    modules: makeBatchModules(1, 6, 0)
  })
  const batch2 = normalizeProposedPlan({
    field_name: 'Sistem Operasi',
    modules: [
      {
        title: 'Konsep Spesifik 6',
        group: 'Kelompok 2',
        level: 'Inti',
        mastery: 'PEMULA',
        description: 'Penjelasan singkat konsep 6.',
        links: ['Konsep Spesifik 7']
      },
      ...makeBatchModules(7, 4, 1)
    ]
  })

  const merged = mergeRoadmapPlans(batch1, batch2)
  assert.equal(merged.fieldName, 'Sistem Operasi')
  assert.equal(merged.seConnection, batch1.seConnection)
  assert.equal(merged.modules.length, 10)
  assert.equal(validateRoadmapPlan(merged).valid, true)
})

test('roadmapPlanUtils: normalizeProposedPlan parses stringified modules and flags invalid stringified JSON', () => {
  const stringified = normalizeProposedPlan({
    field_name: 'Basis Data',
    modules: JSON.stringify([{ title: 'B-Tree Index', group: 'Storage', description: 'Indeks pohon seimbang.' }])
  })
  assert.equal(stringified.modules.length, 1)
  assert.equal(stringified.modules[0].title, 'B-Tree Index')
  assert.equal(stringified.modulesParseError, undefined)

  const broken = normalizeProposedPlan({
    field_name: 'Basis Data',
    modules: '[{"title":"B-Tree'
  })
  assert.equal(broken.modules.length, 0)
  assert.ok(broken.modulesParseError)
  assert.equal(getFieldDraftKey('  Basis   Data  '), 'basis data')
})

test('systemPromptBuilder: unified prompt supports /learn + /create-soal, prompt caching marker, and conditional guidance', async () => {
  const prompt = await buildUnifiedSystemPrompt({
    workspacePath: null,
    thread: {
      mode: 'general',
      activeSkills: ['learn', 'create-soal'],
      topicName: null
    },
    activeSkillsList: [
      { id: 'learn', name: 'Learn', description: 'Pembelajaran inkremental', instructions: 'Susun roadmap.' },
      { id: 'create-soal', name: 'Create Soal', description: 'Buat latihan soal 1-5', instructions: 'Susun latihan soal.' }
    ],
    listWorkspaceSkills: async () => [],
    buildProbingRandomizationDirective: () => 'RANDOMIZATION_DIRECTIVE'
  })

  assert.match(prompt, /KONTEKS SESI AKTIF/)
  assert.match(prompt, /\/learn/i)
  assert.match(prompt, /Prerequisite Gate/i)
  assert.match(prompt, /5–12 node/i)
  assert.match(prompt, /create_practice_soal/i)
  assert.match(prompt, /```mermaid/i)
  assert.match(prompt, /PRASYARAT MUTLAK SUMBER BELAJAR/i)
  assert.match(prompt, /Gratis.*Freemium.*Berbayar/i)

  const generalPrompt = await buildUnifiedSystemPrompt({
    workspacePath: null,
    thread: { mode: 'general', activeSkills: [], topicName: null },
    activeSkillsList: [],
    listWorkspaceSkills: async () => []
  })
  // Chat biasa lebih ringkas karena tidak memuat panduan panjang /create-soal dan /learn penuh
  assert.ok(generalPrompt.length < prompt.length)

  const acpAppendix = buildUnifiedAcpAppendix([
    'propose_topic_plan',
    'create_topic_field',
    'create_practice_soal',
    'ask_user_question'
  ])
  assert.match(acpAppendix, /propose_topic_plan/)
  assert.match(acpAppendix, /create_topic_field/)
  assert.match(acpAppendix, /create_practice_soal/)
})

test('unified AI architecture invariants: token optimizations, incremental roadmap, prompt caching, safe JSON parsing', () => {
  const aiChatSrc = readFileSync(resolve(ROOT_DIR, 'src/main/aiChatService.js'), 'utf8')
  const llmAdaptersSrc = readFileSync(resolve(ROOT_DIR, 'src/main/ai/llmAdapters.js'), 'utf8')
  const roadmapSvcSrc = readFileSync(resolve(ROOT_DIR, 'src/main/roadmapService.js'), 'utf8')

  // Tool filtering aktif untuk hemat token skema
  assert.match(aiChatSrc, /export function getActiveToolsForThread\(/)
  assert.match(aiChatSrc, /t\.name !== 'create_practice_soal'/)
  // Tidak ada lagi penetapan mode khusus 'create-field' atau 'create-soal'
  assert.doesNotMatch(aiChatSrc, /thread\.mode\s*=\s*['"](?:create-field|create-soal|topic-linked)['"]/)
  // Incremental merge saat menyimpan roadmap ke bidang eksisting
  assert.match(aiChatSrc, /mergeExisting:\s*true/)
  assert.match(roadmapSvcSrc, /shouldMergeExisting/)
  // Anthropic prompt caching & safeParseToolArguments
  assert.match(llmAdaptersSrc, /cache_control:\s*\{\s*type:\s*'ephemeral'\s*\}/)
  assert.match(llmAdaptersSrc, /safeParseToolArguments/)
  assert.match(llmAdaptersSrc, /maxOutputTokens:\s*32768/)
})
