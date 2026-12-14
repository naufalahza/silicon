import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  BUILT_IN_SKILL_IDS,
  LEARN_SKILL_MARKDOWN,
  CREATE_SOAL_SKILL_MARKDOWN,
  syncWorkspaceBuiltInSkills
} from '../src/main/ai/builtInSkills.js'
import { parseSkillDocumentClient } from '../src/renderer/src/lib/markdown/sourceHighlight.js'

test('builtInSkills: contains only pseudocode, learn, and create-soal without legacy agents metadata', () => {
  assert.deepEqual([...BUILT_IN_SKILL_IDS].sort(), ['create-soal', 'learn', 'pseudocode'])
  assert.equal(BUILT_IN_SKILL_IDS.has('interactive-design'), false)
  assert.equal(BUILT_IN_SKILL_IDS.has('create-field'), false)

  for (const [id, content] of [
    ['learn', LEARN_SKILL_MARKDOWN],
    ['create-soal', CREATE_SOAL_SKILL_MARKDOWN]
  ]) {
    const parsed = parseSkillDocumentClient(id, content)
    assert.equal(parsed.name, id)
    assert.equal(parsed.enabled, true)
    assert.ok(parsed.description.length > 40)
    assert.ok(parsed.tools.length > 0)
    assert.equal('agents' in parsed, false)
    assert.match(parsed.instructions, /## When to Use/)
    assert.match(parsed.instructions, /## Steps/)
    assert.match(parsed.instructions, /## Gotchas/)
    assert.doesNotMatch(content, /\b(?:TEACHING_AGENT|RESEARCH_AGENT|CODING_AGENT|EVALUATION_AGENT)\b/)
    assert.doesNotMatch(content, /\bFR-\d{2}-\d{2}\b/)
    assert.doesNotMatch(content, /^agents:/m)
  }

  // Prasyarat sumber belajar, roadmap inkremental, dan Prerequisite Gate pada learn
  assert.match(LEARN_SKILL_MARKDOWN, /Prasyarat Mutlak Sumber Belajar/i)
  assert.match(LEARN_SKILL_MARKDOWN, /Gratis.*Freemium.*Berbayar/i)
  assert.match(LEARN_SKILL_MARKDOWN, /buku fisik/i)
  assert.match(LEARN_SKILL_MARKDOWN, /Prerequisite Gate/i)
  assert.match(LEARN_SKILL_MARKDOWN, /source_kind:\s*"workspace"/i)
})

test('builtInSkills: syncWorkspaceBuiltInSkills scaffolds clean workspace with learn without create-field, interactive-design or agents/', async () => {
  const wsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-skills-fresh-'))
  try {
    await syncWorkspaceBuiltInSkills(wsDir)

    assert.equal(existsSync(path.join(wsDir, '.silicon', 'ai', 'skills', 'pseudocode', 'SKILL.md')), true)
    assert.equal(existsSync(path.join(wsDir, '.silicon', 'ai', 'skills', 'learn', 'SKILL.md')), true)
    assert.equal(existsSync(path.join(wsDir, '.silicon', 'ai', 'skills', 'create-soal', 'SKILL.md')), true)
    assert.equal(existsSync(path.join(wsDir, '.silicon', 'ai', 'skills', 'create-field')), false)
    assert.equal(existsSync(path.join(wsDir, '.silicon', 'ai', 'skills', 'interactive-design')), false)
    assert.equal(existsSync(path.join(wsDir, '.silicon', 'ai', 'agents')), false)
  } finally {
    await fs.rm(wsDir, { recursive: true, force: true })
  }
})

test('builtInSkills: upgrades legacy defaults and cleans untouched legacy directories while preserving custom edits', async () => {
  const wsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-skills-upgrade-'))
  try {
    const skillsRoot = path.join(wsDir, '.silicon', 'ai', 'skills')
    const agentsDir = path.join(wsDir, '.silicon', 'ai', 'agents')

    await fs.mkdir(path.join(skillsRoot, 'create-field'), { recursive: true })
    await fs.mkdir(path.join(skillsRoot, 'create-soal'), { recursive: true })
    await fs.mkdir(path.join(skillsRoot, 'interactive-design'), { recursive: true })
    await fs.mkdir(agentsDir, { recursive: true })

    // Legacy create-field -> should upgrade
    await fs.writeFile(
      path.join(skillsRoot, 'create-field', 'SKILL.md'),
      '---\nname: create-field\ndescription: Lama\nagents:\n  - TEACHING_AGENT\n---\n\n# Skill /create-field\n1. Aktifkan penuh alur pembuatan bidang baru.\n',
      'utf-8'
    )
    // Customized create-soal -> must NOT be overwritten
    const customSoal = '---\nname: create-soal\ndescription: Kustom pengguna\n---\n\n# Aturan Kustom Saya\n'
    await fs.writeFile(path.join(skillsRoot, 'create-soal', 'SKILL.md'), customSoal, 'utf-8')

    // Legacy default interactive-design & agents -> should be cleaned up
    await fs.writeFile(
      path.join(skillsRoot, 'interactive-design', 'SKILL.md'),
      '---\nname: interactive-design\n---\n\n# Interactive Design Skill\nBantu pelajar memahami konsep abstrak melalui visualisasi data dan persamaan.\n',
      'utf-8'
    )
    await fs.writeFile(
      path.join(agentsDir, 'TEACHING_AGENT.md'),
      '# Teaching Agent\nBertugas menyusun kurikulum/silabus setara pendidikan perguruan tinggi.\n',
      'utf-8'
    )

    await syncWorkspaceBuiltInSkills(wsDir)

    assert.equal(existsSync(path.join(skillsRoot, 'create-field')), false)
    const learnContent = await fs.readFile(path.join(skillsRoot, 'learn', 'SKILL.md'), 'utf-8')
    assert.match(learnContent, /# Pembelajaran Terstruktur & Roadmap Inkremental/)
    assert.doesNotMatch(learnContent, /TEACHING_AGENT/)

    const keptCustomSoal = await fs.readFile(path.join(skillsRoot, 'create-soal', 'SKILL.md'), 'utf-8')
    assert.equal(keptCustomSoal, customSoal)

    assert.equal(existsSync(path.join(skillsRoot, 'interactive-design')), false)
    assert.equal(existsSync(agentsDir), false)
  } finally {
    await fs.rm(wsDir, { recursive: true, force: true })
  }
})

test('parseSkillDocumentClient: ignores legacy agents frontmatter cleanly without polluting tools or body', () => {
  const legacyRaw = `---
name: custom-skill
description: Skill lama pengguna
enabled: true
agents:
  - TEACHING_AGENT
  - RESEARCH_AGENT
tools:
  - read_file
  - web_search
---

# Panduan Kustom
Ikuti langkah ini.
`
  const parsed = parseSkillDocumentClient('custom-skill', legacyRaw)
  assert.equal(parsed.name, 'custom-skill')
  assert.equal(parsed.description, 'Skill lama pengguna')
  assert.equal(parsed.enabled, true)
  assert.deepEqual(parsed.tools, ['read_file', 'web_search'])
  assert.equal('agents' in parsed, false)
  assert.equal(parsed.instructions, '# Panduan Kustom\nIkuti langkah ini.\n')
})
