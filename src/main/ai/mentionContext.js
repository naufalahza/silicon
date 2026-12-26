import { extname, join } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { readWorkspaceSettingsCached } from '../settingsService.js'
import { loadAllWorkspaceRoadmaps } from '../roadmapService.js'
import { readPracticeItem } from '../practice/practiceRepository.js'
import { resolveSafeWorkspacePath, isHiddenAppEntryName } from '../utils/pathGuard.js'
import {
  buildPracticeMentionSection,
  buildPracticeReferenceTutorRules
} from './codingTutorHelpers.js'

export function resolveModelContextLimit(modelName = '', extra = {}) {
  const override = Number(extra?.maxTokens)
  if (Number.isFinite(override) && override > 0) return Math.round(override)

  const lower = String(modelName || '').trim().toLowerCase()
  if (!lower) return 128000
  if (lower.includes('gemini')) return 1000000
  if (lower.includes('claude')) return 200000
  if (lower.includes('gpt-4.1')) return 1000000
  if (/(?:^|[-_\s])(?:o1|o3|o4|gpt-5)(?:$|[-_\s])/i.test(lower)) return 200000
  if (
    lower.includes('gpt-4o') ||
    lower.includes('gpt-4') ||
    lower.includes('deepseek') ||
    lower.includes('qwen')
  ) {
    return 128000
  }
  if (
    lower.includes('llama') ||
    lower.includes('mistral') ||
    lower.includes('gemma') ||
    lower.includes('ollama') ||
    lower.includes('phi')
  ) {
    return 32768
  }
  return 128000
}

function estimateTokenCountFromText(text = '') {
  const len = String(text || '').length
  if (!len) return 0
  return Math.ceil(len / 3.6)
}

export function estimateHistoryTokens(systemPrompt = '', llmHistory = []) {
  let total = estimateTokenCountFromText(systemPrompt)
  if (!Array.isArray(llmHistory)) return total
  for (const msg of llmHistory) {
    if (!msg) continue
    total += 6
    if (msg.content) total += estimateTokenCountFromText(String(msg.content))
    if (Array.isArray(msg.toolCalls)) {
      total += estimateTokenCountFromText(JSON.stringify(msg.toolCalls))
    }
    if (msg.result !== undefined) {
      total += estimateTokenCountFromText(JSON.stringify(msg.result))
    }
  }
  return total
}

export function updateThreadContextUsage(
  thread,
  { systemPrompt = '', lastUsage = null, maxTokensOverride = null } = {}
) {
  if (!thread || typeof thread !== 'object') return null
  const maxTokens = resolveModelContextLimit(thread.model, { maxTokens: maxTokensOverride })
  const usageTotal = Number(lastUsage?.totalTokens)
  const usageIn = Number(lastUsage?.inputTokens ?? lastUsage?.promptTokens)
  const usageOut = Number(lastUsage?.outputTokens ?? lastUsage?.completionTokens)

  let usedTokens = 0
  let source = 'estimated'
  if (Number.isFinite(usageTotal) && usageTotal > 0) {
    usedTokens = Math.round(usageTotal)
    source = 'provider'
  } else if (Number.isFinite(usageIn) && usageIn > 0) {
    usedTokens = Math.round(usageIn + (Number.isFinite(usageOut) && usageOut > 0 ? usageOut : 0))
    source = 'provider'
  } else {
    usedTokens = estimateHistoryTokens(systemPrompt, thread.llmHistory || [])
    source = 'estimated'
  }

  const percentage =
    maxTokens > 0 ? Math.min(100, Math.round((usedTokens / maxTokens) * 1000) / 10) : 0

  thread.contextUsage = {
    usedTokens,
    maxTokens,
    percentage,
    source,
    model: thread.model || '',
    updatedAt: new Date().toISOString()
  }
  return thread.contextUsage
}

const MAX_FOLDER_MENTION_ENTRIES = 40

async function describeFolderMention(targetAbs, cleanPath) {
  const entries = await fs.readdir(targetAbs, { withFileTypes: true })
  const visible = entries
    .filter(
      (entry) =>
        !entry.isSymbolicLink() &&
        !isHiddenAppEntryName(entry.name) &&
        !entry.name.startsWith('.DS_Store')
    )
    .sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
      return a.name.localeCompare(b.name, 'id')
    })
  const lines = visible
    .slice(0, MAX_FOLDER_MENTION_ENTRIES)
    .map((entry) => `- ${entry.name}${entry.isDirectory() ? '/' : ''}`)
  const omitted = visible.length - lines.length
  const omittedNote = omitted > 0 ? `\n...(${omitted} item lainnya tidak ditampilkan)` : ''
  const body = lines.length > 0 ? lines.join('\n') : '(folder kosong)'
  return `### Folder Referensi: ${cleanPath}\nIsi folder (${visible.length} item):\n${body}${omittedNote}`
}

const BINARY_MENTION_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.bmp',
  '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx',
  '.zip', '.rar', '.7z', '.tar', '.gz', '.obj', '.fbx', '.glb', '.gltf',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.exe', '.dll', '.bin'
])

export async function resolveChatMentionsContext(workspacePath, mentions = [], options = {}) {
  if (!workspacePath || !Array.isArray(mentions) || mentions.length === 0) {
    return { cleanMentions: [], contextBlock: '', hasPracticeMention: false, practiceCategories: [] }
  }

  const seenKeys = new Set()
  const cleanMentions = []
  const sections = []
  const practiceCategories = new Set()
  let remainingBudget = 12000
  let roadmapsCache = null
  const existingHistory = Array.isArray(options?.existingHistory) ? options.existingHistory : []
  const priorMentionTextBlob = existingHistory
    .filter((m) => m?.role === 'user' && typeof m.content === 'string')
    .map((m) => m.content)
    .join('\n')

  const getRoadmaps = async () => {
    if (roadmapsCache !== null) return roadmapsCache
    try {
      const wsSettings = await readWorkspaceSettingsCached(workspacePath)
      const fields = Array.isArray(wsSettings?.fields) ? wsSettings.fields : []
      roadmapsCache = (await loadAllWorkspaceRoadmaps(workspacePath, fields)) || {}
    } catch {
      roadmapsCache = {}
    }
    return roadmapsCache
  }

  for (const raw of mentions.slice(0, 8)) {
    if (!raw || typeof raw !== 'object') continue
    const type = String(raw.type || '').trim().toLowerCase()
    const cleanPath = String(raw.path || raw.relativePath || '')
      .replace(/^[/\\]+/, '')
      .split('\\')
      .join('/')
      .trim()
    const fieldName = String(raw.fieldName || '').trim()
    const nodeTitle = String(raw.nodeTitle || raw.label || '').trim()
    const label = String(raw.label || nodeTitle || fieldName || cleanPath).trim()
    const key =
      type === 'roadmap-node'
        ? `${type}:${fieldName}:${nodeTitle || label}`.toLowerCase()
        : `${type}:${cleanPath || fieldName || label}`.toLowerCase()
    if (!label || seenKeys.has(key)) continue
    seenKeys.add(key)

    if (type === 'note' || type === 'file') {
      if (!cleanPath) continue
      let targetAbs
      try {
        targetAbs = await resolveSafeWorkspacePath(workspacePath, cleanPath, { allowRoot: false })
      } catch {
        continue
      }
      if (!existsSync(targetAbs)) continue
      cleanMentions.push({ type, label, path: cleanPath, ...(fieldName ? { fieldName } : {}) })

      if (remainingBudget <= 200) continue
      const ext = extname(targetAbs).toLowerCase()
      if (BINARY_MENTION_EXTENSIONS.has(ext)) {
        sections.push(`### File Referensi: ${cleanPath}\n(File non-teks berformat ${ext || 'biner'})`)
        continue
      }
      try {
        const stat = await fs.stat(targetAbs)
        if (!stat.isFile()) continue
        const rawFile = await fs.readFile(targetAbs, 'utf-8')
        const perFileLimit = Math.min(3600, remainingBudget)
        const snippet = rawFile.slice(0, perFileLimit)
        const truncNote = rawFile.length > perFileLimit ? '\n...(dipotong agar ringkas)' : ''
        const fullSection = `### ${type === 'note' ? 'Catatan' : 'File'} Referensi: ${cleanPath}\n\`\`\`\`markdown\n${snippet}${truncNote}\n\`\`\`\``
        if (fullSection.length > 180 && priorMentionTextBlob.includes(fullSection)) {
          sections.push(
            `### ${type === 'note' ? 'Catatan' : 'File'} Referensi (konten identik dengan konteks giliran sebelumnya): ${cleanPath}`
          )
        } else {
          remainingBudget -= snippet.length
          sections.push(fullSection)
        }
      } catch {
        // Skip unreadable file
      }
    } else if (type === 'folder') {
      if (!cleanPath) continue
      let targetAbs
      try {
        targetAbs = await resolveSafeWorkspacePath(workspacePath, cleanPath, { allowRoot: false })
      } catch {
        continue
      }
      try {
        const stat = await fs.lstat(targetAbs)
        if (!stat.isDirectory() || stat.isSymbolicLink()) continue
        cleanMentions.push({ type: 'folder', label, path: cleanPath })
        if (remainingBudget <= 200) continue
        const block = await describeFolderMention(targetAbs, cleanPath)
        if (block.length > 180 && priorMentionTextBlob.includes(block)) {
          sections.push(`### Folder Referensi (identik dengan konteks giliran sebelumnya): ${cleanPath}`)
        } else {
          remainingBudget -= Math.min(remainingBudget, block.length)
          sections.push(block)
        }
      } catch {
        // Skip removed/unreadable folder
      }
    } else if (type === 'field') {
      const targetField = fieldName || label
      cleanMentions.push({ type: 'field', label: targetField, fieldName: targetField })
      if (remainingBudget <= 200) continue
      const roadmaps = await getRoadmaps()
      const rmEntry = Object.entries(roadmaps).find(
        ([k]) => String(k || '').trim().toLowerCase() === targetField.toLowerCase()
      )
      const resolvedFieldName = rmEntry ? rmEntry[0] : targetField
      const rm = rmEntry ? rmEntry[1] : null
      if (rm && Array.isArray(rm.nodes)) {
        const groupCounts = new Map()
        for (const n of rm.nodes) {
          const g = String(n?.group || 'Umum').trim()
          groupCounts.set(g, (groupCounts.get(g) || 0) + 1)
        }
        const groupsText = [...groupCounts.entries()].map(([g, c]) => `${g} (${c} node)`).join(', ')
        const sampleNodes = rm.nodes
          .slice(0, 24)
          .map(
            (n) =>
              `- ${n.title} [${n.mastery || 'BELUM DIUJI'}]${n.notePath ? ` (catatan: ${n.notePath})` : ''}`
          )
          .join('\n')
        const block = `### Bidang Referensi: ${resolvedFieldName}\nTotal node roadmap: ${rm.nodes.length}\nKelompok: ${groupsText || '-'}\nRingkasan node:\n${sampleNodes}`
        if (block.length > 180 && priorMentionTextBlob.includes(block)) {
          sections.push(`### Bidang Referensi (identik dengan konteks sebelumnya): ${targetField}`)
        } else {
          remainingBudget -= Math.min(remainingBudget, block.length)
          sections.push(block)
        }
      } else {
        sections.push(`### Bidang Referensi: ${targetField}`)
      }
    } else if (type === 'roadmap-node') {
      cleanMentions.push({
        type: 'roadmap-node',
        label,
        fieldName,
        nodeTitle: nodeTitle || label
      })
      if (remainingBudget <= 200) continue
      const roadmaps = await getRoadmaps()
      const rm = fieldName ? roadmaps[fieldName] : null
      const foundNode = rm?.nodes?.find(
        (n) => String(n.title || '').toLowerCase() === (nodeTitle || label).toLowerCase()
      )
      if (foundNode) {
        const refs =
          Array.isArray(foundNode.references) && foundNode.references.length > 0
            ? `\nReferensi: ${foundNode.references.map((r) => `${r.title || r.url} (${r.url || ''})`).join('; ')}`
            : ''
        const block = `### Node Roadmap Referensi: ${foundNode.title} (Bidang: ${fieldName || '-'})\nKelompok: ${foundNode.group || '-'} | Status: ${foundNode.mastery || 'BELUM DIUJI'}\nDeskripsi: ${foundNode.description || '-'}${refs}`
        remainingBudget -= Math.min(remainingBudget, block.length)
        sections.push(block)
      } else {
        sections.push(
          `### Node Roadmap Referensi: ${nodeTitle || label} (Bidang: ${fieldName || '-'})`
        )
      }
    } else if (type === 'practice') {
      if (!cleanPath) continue
      let item
      try {
        item = await readPracticeItem(workspacePath, join(workspacePath, cleanPath))
      } catch {
        continue
      }
      if (!item) continue
      const category = item.category === 'coding' ? 'coding' : 'question'
      practiceCategories.add(category)
      cleanMentions.push({
        type: 'practice',
        category,
        label: String(raw.label || item.meta?.title || item.title || label).trim(),
        path: cleanPath,
        ...(fieldName || item.meta?.field ? { fieldName: fieldName || item.meta?.field } : {})
      })
      if (remainingBudget <= 200) continue
      const block = buildPracticeMentionSection(item)
      if (!block) continue
      if (block.length > 180 && priorMentionTextBlob.includes(block)) {
        sections.push(
          `### ${category === 'coding' ? 'Latihan Coding' : 'Latihan Soal'} Referensi (identik dengan giliran sebelumnya): ${label}`
        )
      } else {
        remainingBudget -= Math.min(remainingBudget, block.length)
        sections.push(block)
      }
    }
  }

  const practiceCats = [...practiceCategories]
  if (practiceCats.length > 0) {
    sections.push(buildPracticeReferenceTutorRules(practiceCats))
  }

  const contextBlock =
    sections.length > 0 ? `\n\n[KONTEKS REFERENSI PENGGUNA (@)]\n${sections.join('\n\n')}` : ''

  return {
    cleanMentions,
    contextBlock,
    hasPracticeMention: practiceCats.length > 0,
    practiceCategories: practiceCats
  }
}
