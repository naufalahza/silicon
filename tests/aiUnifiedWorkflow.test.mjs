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

test('roadmapPlanUtils: incremental batching via mergeRoadmapPlans reaches >= 50 nodes with valid DAG & groups', () => {
  const batch1 = normalizeProposedPlan({
    field_name: 'Sistem Operasi',
    se_connection: 'Fondasi eksekusi proses, memori, dan konkurensi sistem modern.',
    modules: makeBatchModules(1, 28, 0)
  })
  const v1 = validateRoadmapPlan(batch1, { minNodes: MIN_ROADMAP_NODES })
  assert.equal(v1.valid, false)
  assert.equal(v1.needsMoreNodes, true)
  assert.equal(v1.stats.moduleCount, 28)
  assert.equal(v1.stats.remainingNodes, 22)

  // Batch 2 menyertakan 1 node tumpang tindih untuk menguji deduplikasi & merge edge
  const batch2Mods = [
    {
      title: 'Konsep Spesifik 28',
      group: 'Kelompok 6',
      level: 'Inti',
      mastery: 'PEMULA',
      description: 'Penjelasan singkat konsep 28.',
      links: ['Konsep Spesifik 29', 'Konsep Spesifik 30']
    },
    ...makeBatchModules(29, 27, 6)
  ]
  const batch2 = normalizeProposedPlan({
    field_name: 'Sistem Operasi',
    modules: batch2Mods
  })

  const merged = mergeRoadmapPlans(batch1, batch2)
  assert.equal(merged.fieldName, 'Sistem Operasi')
  assert.equal(merged.seConnection, batch1.seConnection)
  assert.equal(merged.modules.length, 55)

  const v2 = validateRoadmapPlan(merged, { minNodes: MIN_ROADMAP_NODES })
  assert.equal(v2.valid, true)
  assert.equal(v2.needsMoreNodes, false)
  assert.equal(v2.needsBranchingDag, false)
  assert.equal(v2.needsGrouping, false)
  assert.ok(v2.stats.fanOutCount >= 2)
  assert.ok(v2.stats.uniqueGroupCount >= 8)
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

test('systemPromptBuilder: unified prompt supports simultaneous create-field and create-soal plus Mermaid', async () => {
  const prompt = await buildUnifiedSystemPrompt({
    workspacePath: null,
    thread: {
      mode: 'general',
      activeSkills: ['create-field', 'create-soal'],
      topicName: null
    },
    activeSkillsList: [
      { id: 'create-field', name: 'Create Field', description: 'Buat bidang & roadmap >= 50 node', instructions: 'Susun roadmap.' },
      { id: 'create-soal', name: 'Create Soal', description: 'Buat latihan soal 1-5', instructions: 'Susun latihan soal.' }
    ],
    listWorkspaceSkills: async () => [],
    buildProbingRandomizationDirective: () => 'RANDOMIZATION_DIRECTIVE'
  })

  assert.match(prompt, /Semua percakapan AI adalah SAMA/i)
  assert.match(prompt, /append:\s*true/i)
  assert.match(prompt, /minimal 50 node/i)
  assert.match(prompt, /create_practice_soal/i)
  assert.match(prompt, /```mermaid/i)
  assert.match(prompt, /BERSAMAAN/i)
  assert.match(prompt, /PRASYARAT MUTLAK SUMBER BELAJAR/i)
  assert.match(prompt, /Gratis.*Freemium.*Berbayar/i)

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

test('unified AI architecture invariants: all threads share tools, strict >= 50 node gate, safe JSON parsing', () => {
  const aiChatSrc = readFileSync(resolve(ROOT_DIR, 'src/main/aiChatService.js'), 'utf8')
  const llmAdaptersSrc = readFileSync(resolve(ROOT_DIR, 'src/main/ai/llmAdapters.js'), 'utf8')
  const roadmapSvcSrc = readFileSync(resolve(ROOT_DIR, 'src/main/roadmapService.js'), 'utf8')

  // Semua thread mengembalikan seluruh AI_TOOLS tanpa kunci mode eksklusif
  assert.match(aiChatSrc, /export function getActiveToolsForThread\([^)]*\)\s*\{\s*return \[\.\.\.AI_TOOLS\]\s*\}/)
  // Tidak ada lagi penetapan mode khusus 'create-field' atau 'create-soal'
  assert.doesNotMatch(aiChatSrc, /thread\.mode\s*=\s*['"](?:create-field|create-soal|topic-linked)['"]/)
  // Hard gate minimal 50 node pada create_topic_field & roadmapService
  assert.match(aiChatSrc, /requireMinimumNodes:\s*MIN_ROADMAP_NODES/)
  assert.match(roadmapSvcSrc, /requireMinimumNodes/)
  // llmAdapters menggunakan safeParseToolArguments & maxOutputTokens tinggi untuk Gemini
  assert.match(llmAdaptersSrc, /safeParseToolArguments/)
  assert.match(llmAdaptersSrc, /maxOutputTokens:\s*32768/)
})
