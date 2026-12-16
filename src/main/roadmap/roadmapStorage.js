import { join, basename, relative, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { resolveSafeWorkspacePath, isHiddenAppEntryName } from '../utils/pathGuard.js'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'
import { ROADMAP_SCHEMA_VERSION, FIELD_ROADMAP_TEMPLATES } from './roadmapTemplates.js'
import {
  makeId,
  sanitizeFolder,
  normalizeHexColor,
  isReferenceCountedForProgress,
  buildFallbackNodeDescription,
  ensureNodeDescriptionsAndReferences,
  computeNodeProgress
} from './roadmapSchema.js'
import {
  buildLinearEdges,
  isLegacySyntheticGridEdges,
  layoutRoadmapGraph
} from './roadmapGraphOps.js'

export function getRoadmapsFilePath(workspacePath) {
  return join(workspacePath, '.silicon', 'roadmaps.json')
}

export async function readSavedRoadmaps(workspacePath) {
  const filePath = getRoadmapsFilePath(workspacePath)
  if (!existsSync(filePath)) return {}
  try {
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export async function writeSavedRoadmapsUnlocked(workspacePath, roadmapsMap) {
  await writeJsonAtomic(getRoadmapsFilePath(workspacePath), roadmapsMap)
}

export async function writeSavedRoadmaps(workspacePath, roadmapsMap) {
  const filePath = getRoadmapsFilePath(workspacePath)
  await withFileLock(filePath, async () => {
    await writeJsonAtomic(filePath, roadmapsMap)
  })
}

function buildDynamicRoadmapForField(fieldName, fieldNodes = []) {
  const wsNodes = Array.isArray(fieldNodes) ? fieldNodes : []
  const slug = sanitizeFolder(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '_')

  const rawItems =
    wsNodes.length > 0
      ? wsNodes.map((n, idx) => {
          const m = String(n.mastery || '').toUpperCase()
          const isMahir = m === 'MAHIR'
          const rawExcerpt = String(n.excerpt || '').replace(/\s+/g, ' ').trim()
          const desc =
            rawExcerpt && rawExcerpt.length >= 24
              ? rawExcerpt.slice(0, 180)
              : buildFallbackNodeDescription({ title: n.title }, fieldName)
          return {
            id: `${slug}_node_${idx}`,
            title: n.title,
            description: desc,
            completed: isMahir,
            references: [],
            notes: [
              {
                id: n.id || `note_${idx}`,
                title: n.title,
                relativePath: n.relativePath || null
              }
            ],
            questions: [],
            coding: []
          }
        })
      : [
          {
            id: `${slug}_node_0`,
            title: `Fondasi ${fieldName}`,
            description: `Memahami konsep dasar, terminologi inti, serta prinsip kerja utama dalam ${fieldName}.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          },
          {
            id: `${slug}_node_1`,
            title: `Arsitektur & Pola`,
            description: `Mempelajari pola desain, struktur komponen, dan pendekatan arsitektural pada ${fieldName}.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          },
          {
            id: `${slug}_node_2`,
            title: `Implementasi Produksi`,
            description: `Menerapkan konsep ${fieldName} untuk membangun solusi perangkat lunak yang andal dan terukur.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          },
          {
            id: `${slug}_node_3`,
            title: `Optimasi & Pengujian`,
            description: `Mengevaluasi performa, melakukan debugging, serta menulis pengujian menyeluruh pada ${fieldName}.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          }
        ]

  const { groups, nodes, edges } = layoutRoadmapGraph(rawItems, buildLinearEdges(rawItems))

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    fieldName,
    description: `Peta pembelajaran terstruktur untuk menguasai ${fieldName} beserta penerapannya dalam rekayasa perangkat lunak.`,
    webSources: [
      {
        id: `web_${slug}_1`,
        title: `${fieldName} - Referensi Dokumentasi Teknis`,
        url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(fieldName)}`,
        domain: 'wikipedia.org/wiki/Special:Search'
      }
    ],
    groups,
    nodes,
    edges
  }
}

export function stripUnlinkedPracticeEntries(roadmap) {
  if (!roadmap || !Array.isArray(roadmap.nodes)) return false
  let stripped = false
  for (const node of roadmap.nodes) {
    const prevQs = Array.isArray(node.questions) ? node.questions : []
    const nextQs = prevQs.filter((q) => Boolean(q?.filePath || q?.relativePath))
    if (nextQs.length !== prevQs.length) {
      node.questions = nextQs
      stripped = true
    }
    const prevCs = Array.isArray(node.coding) ? node.coding : []
    const nextCs = prevCs.filter((c) => Boolean(c?.filePath || c?.relativePath))
    if (nextCs.length !== prevCs.length) {
      node.coding = nextCs
      stripped = true
    }
  }
  return stripped
}

export function migrateLegacyRoadmapIfNeeded(roadmap, fieldName, fieldNodes = []) {
  if (
    roadmap &&
    roadmap.schemaVersion >= ROADMAP_SCHEMA_VERSION &&
    Array.isArray(roadmap.groups) &&
    Array.isArray(roadmap.nodes)
  ) {
    if (roadmap.isManual === true) {
      const stripped = stripUnlinkedPracticeEntries(roadmap)
      const refsUpdated = ensureNodeDescriptionsAndReferences(roadmap, fieldName, {
        preserveEmptyDescription: true
      })
      return { roadmap, migrated: stripped || refsUpdated }
    }
    if (roadmap.nodes.length === 0) {
      return { roadmap, migrated: false }
    }
    const stripped = stripUnlinkedPracticeEntries(roadmap)
    const descUpdated = ensureNodeDescriptionsAndReferences(roadmap, fieldName)
    return { roadmap, migrated: stripped || descUpdated }
  }

  if (roadmap && roadmap.schemaVersion >= 2 && Array.isArray(roadmap.nodes) && roadmap.nodes.length > 0) {
    const tpl = FIELD_ROADMAP_TEMPLATES[fieldName]
    const tplGroupByNodeId = new Map(
      Array.isArray(tpl?.nodes)
        ? tpl.nodes.filter((tn) => tn?.id && tn?.group).map((tn) => [tn.id, tn.group])
        : []
    )
    const enrichedNodes = roadmap.nodes.map((n) => ({
      ...n,
      group: n.group || tplGroupByNodeId.get(n.id) || '',
      questions: (Array.isArray(n.questions) ? n.questions : []).filter((q) => Boolean(q?.filePath || q?.relativePath)),
      coding: (Array.isArray(n.coding) ? n.coding : []).filter((c) => Boolean(c?.filePath || c?.relativePath))
    }))
    const useLinear = !tpl && isLegacySyntheticGridEdges(enrichedNodes, roadmap.edges)
    const candidateEdges = useLinear ? buildLinearEdges(enrichedNodes) : roadmap.edges || []
    const { groups, nodes, edges } = layoutRoadmapGraph(enrichedNodes, candidateEdges, {
      fallbackToLinear: true,
      existingGroups: roadmap.groups
    })
    const migratedRoadmap = {
      ...roadmap,
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      groups,
      nodes,
      edges
    }
    ensureNodeDescriptionsAndReferences(migratedRoadmap, fieldName)
    return {
      roadmap: migratedRoadmap,
      migrated: true
    }
  }

  const tpl = FIELD_ROADMAP_TEMPLATES[fieldName]
  if (tpl) {
    const fresh = JSON.parse(JSON.stringify({ fieldName, ...tpl }))
    fresh.nodes = (fresh.nodes || []).map((n) => ({
      ...n,
      completed: false,
      references: (Array.isArray(n.references) ? n.references : []).map((r) => ({
        ...r,
        completed: false
      })),
      notes: [],
      questions: [],
      coding: []
    }))
    const { groups, nodes, edges } = layoutRoadmapGraph(fresh.nodes, fresh.edges)
    fresh.schemaVersion = ROADMAP_SCHEMA_VERSION
    fresh.groups = groups
    fresh.nodes = nodes
    fresh.edges = edges
    if (Array.isArray(roadmap?.webSources) && roadmap.webSources.length > 0) {
      fresh.webSources = roadmap.webSources
    }
    const preservedColor = normalizeHexColor(roadmap?.graphColor || '')
    if (preservedColor) {
      fresh.graphColor = preservedColor
    }
    return { roadmap: fresh, migrated: true }
  }

  if (roadmap && Array.isArray(roadmap.stages) && roadmap.stages.length > 0) {
    const flatSubs = []
    for (const st of roadmap.stages) {
      const stageGroup = String(st.title || st.name || '').trim()
      for (const sub of st.subtopics || []) {
        flatSubs.push({
          id: sub.id || makeId('node'),
          title: sub.title,
          group: stageGroup,
          description: String(sub.description || sub.summary || '').trim(),
          completed: Boolean(sub.completed),
          notes: Array.isArray(sub.notes) ? sub.notes : [],
          questions: (Array.isArray(sub.questions) ? sub.questions : []).filter((q) => Boolean(q?.filePath || q?.relativePath)),
          coding: (Array.isArray(sub.coding) ? sub.coding : []).filter((c) => Boolean(c?.filePath || c?.relativePath))
        })
      }
    }
    if (flatSubs.length > 0) {
      const { groups, nodes, edges } = layoutRoadmapGraph(flatSubs, buildLinearEdges(flatSubs))
      const preservedColor = normalizeHexColor(roadmap?.graphColor || '')
      const stageRoadmap = {
        schemaVersion: ROADMAP_SCHEMA_VERSION,
        fieldName,
        description: roadmap.description || '',
        ...(preservedColor ? { graphColor: preservedColor } : {}),
        webSources: Array.isArray(roadmap.webSources) ? roadmap.webSources : [],
        groups,
        nodes,
        edges
      }
      ensureNodeDescriptionsAndReferences(stageRoadmap, fieldName)
      return {
        roadmap: stageRoadmap,
        migrated: true
      }
    }
  }

  return {
    roadmap: buildDynamicRoadmapForField(fieldName, fieldNodes),
    migrated: true
  }
}

export async function readFieldSourcesTree(workspacePath, _fieldName = null) {
  if (!workspacePath || !existsSync(workspacePath)) {
    return []
  }

  async function scanDir(currentDir) {
    if (!existsSync(currentDir)) return []
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    const visible = entries.filter(
      (e) =>
        !e.isSymbolicLink() &&
        !isHiddenAppEntryName(e.name) &&
        !e.name.startsWith('.DS_Store')
    )
    visible.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1
      if (!a.isDirectory() && b.isDirectory()) return 1
      return a.name.localeCompare(b.name, 'id')
    })

    const list = []
    for (const entry of visible) {
      const fullPath = join(currentDir, entry.name)
      const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
      if (entry.isDirectory()) {
        const children = await scanDir(fullPath)
        list.push({
          name: entry.name,
          path: fullPath,
          relativePath: relPath,
          type: 'directory',
          children
        })
      } else {
        list.push({
          name: entry.name,
          path: fullPath,
          relativePath: relPath,
          extension: extname(entry.name).toLowerCase(),
          type: 'file'
        })
      }
    }
    return list
  }

  return await scanDir(workspacePath)
}

export function syncWorkspaceNotesIntoRoadmap(roadmap, fieldNodes = []) {
  if (!roadmap || !Array.isArray(roadmap.nodes) || roadmap.nodes.length === 0 || !Array.isArray(fieldNodes)) {
    return roadmap
  }

  const unlinkedNoteKeys = new Set(
    (Array.isArray(roadmap.unlinkedNoteKeys) ? roadmap.unlinkedNoteKeys : [])
      .map((k) => String(k || '').replace(/\\/g, '/').trim().toLowerCase())
      .filter(Boolean)
  )

  for (const wsNode of fieldNodes) {
    const cleanTitle = String(wsNode.title || '').trim()
    if (!cleanTitle) continue
    const wsRelKey = String(wsNode.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
    const wsTitleKey = cleanTitle.toLowerCase()
    if ((wsRelKey && unlinkedNoteKeys.has(wsRelKey)) || unlinkedNoteKeys.has(wsTitleKey)) {
      continue
    }

    let alreadyLinked = false
    for (const rNode of roadmap.nodes) {
      if (!Array.isArray(rNode.notes)) rNode.notes = []
      if (
        rNode.notes.some(
          (n) =>
            String(n.title || '').toLowerCase() === cleanTitle.toLowerCase() ||
            (n.relativePath && n.relativePath === wsNode.relativePath)
        )
      ) {
        alreadyLinked = true
        break
      }
    }

    if (!alreadyLinked) {
      const lowerTitle = cleanTitle.toLowerCase()
      const matched =
        roadmap.nodes.find(
          (r) =>
            lowerTitle.includes(String(r.title || '').toLowerCase()) ||
            String(r.title || '').toLowerCase().includes(lowerTitle)
        ) || roadmap.nodes[0]

      matched.notes.push({
        id: wsNode.id || makeId('note'),
        title: cleanTitle,
        relativePath: wsNode.relativePath || null
      })
    }
  }

  return roadmap
}

function mapPracticeDifficultyLabel(level = 2) {
  const n = Number(level) || 2
  if (n <= 3) return 'Mudah'
  if (n <= 6) return 'Sedang'
  return 'Sulit'
}

function normalizePracticeMatchText(val = '') {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function syncWorkspacePracticeIntoRoadmap(roadmap, fieldName, practiceItems = []) {
  if (!roadmap || !Array.isArray(roadmap.nodes) || roadmap.nodes.length === 0) {
    return roadmap
  }

  const normPracticeKey = (val = '') =>
    String(val || '').replace(/\\/g, '/').trim().toLowerCase()

  const getItemKeys = (item) => {
    const keys = new Set()
    const rel = normPracticeKey(item?.relativePath || '')
    const id = normPracticeKey(item?.id || '')
    const abs = normPracticeKey(item?.path || '')
    if (rel) keys.add(rel)
    if (id) keys.add(id)
    if (abs) keys.add(abs)
    return keys
  }

  const toPracticeEntry = (item) => ({
    id: item.relativePath || item.id || makeId(item.category === 'coding' ? 'c' : 'q'),
    title: item.title || 'Latihan',
    category: item.category || 'questions',
    difficulty: mapPracticeDifficultyLabel(item.difficulty),
    difficultyLevel: Number(item.difficulty) || 2,
    completed: item.status === 'solved',
    status: item.status || 'unanswered',
    score: item.score ?? null,
    filePath: item.path || '',
    relativePath: item.relativePath || '',
    language: item.language || '',
    subtopic: item.subtopic || ''
  })

  const nodeLinkedSets = new Map()
  const nodeUnlinkedSets = new Map()

  for (const rNode of roadmap.nodes) {
    rNode.questions = []
    rNode.coding = []
    nodeLinkedSets.set(
      rNode.id,
      new Set(
        (Array.isArray(rNode.linkedPracticeKeys) ? rNode.linkedPracticeKeys : [])
          .map(normPracticeKey)
          .filter(Boolean)
      )
    )
    nodeUnlinkedSets.set(
      rNode.id,
      new Set(
        (Array.isArray(rNode.unlinkedPracticeKeys) ? rNode.unlinkedPracticeKeys : [])
          .map(normPracticeKey)
          .filter(Boolean)
      )
    )
  }

  const allItems = Array.isArray(practiceItems) ? practiceItems : []
  const explicitlyLinkedKeys = new Set()

  for (const item of allItems) {
    const itemKeys = getItemKeys(item)
    if (itemKeys.size === 0) continue

    for (const rNode of roadmap.nodes) {
      const linkedSet = nodeLinkedSets.get(rNode.id)
      const unlinkedSet = nodeUnlinkedSets.get(rNode.id)
      const isExplicitlyLinked = [...itemKeys].some((k) => linkedSet.has(k))
      const isExplicitlyUnlinked = [...itemKeys].some((k) => unlinkedSet.has(k))
      if (isExplicitlyLinked && !isExplicitlyUnlinked) {
        const entry = toPracticeEntry(item)
        if (item.category === 'coding') {
          rNode.coding.push(entry)
        } else {
          rNode.questions.push(entry)
        }
        itemKeys.forEach((k) => explicitlyLinkedKeys.add(k))
      }
    }
  }

  const targetFieldLower = String(fieldName || '').trim().toLowerCase()
  const fieldItems = allItems.filter(
    (item) => String(item?.field || '').trim().toLowerCase() === targetFieldLower
  )

  for (const item of fieldItems) {
    const itemKeys = getItemKeys(item)
    if ([...itemKeys].some((k) => explicitlyLinkedKeys.has(k))) continue

    const isUnlinkedForNode = (rNode) => {
      if (!rNode) return true
      const unlinkedSet = nodeUnlinkedSets.get(rNode.id)
      return [...itemKeys].some((k) => unlinkedSet.has(k))
    }

    const subNorm = normalizePracticeMatchText(item.subtopic || '')
    const titleNorm = normalizePracticeMatchText(item.title || '')
    const srcNotesNorm = (Array.isArray(item.sourceNotes) ? item.sourceNotes : []).map((s) =>
      String(s || '').replace(/\\/g, '/').toLowerCase()
    )

    let matchedNode = null

    if (subNorm) {
      matchedNode =
        roadmap.nodes.find((r) => !isUnlinkedForNode(r) && normalizePracticeMatchText(r.title) === subNorm) || null
      if (!matchedNode && subNorm.length >= 3) {
        matchedNode =
          roadmap.nodes.find((r) => {
            if (isUnlinkedForNode(r)) return false
            const rNorm = normalizePracticeMatchText(r.title)
            return rNorm && (subNorm.includes(rNorm) || rNorm.includes(subNorm))
          }) || null
      }
    }

    if (!matchedNode && srcNotesNorm.length > 0) {
      matchedNode =
        roadmap.nodes.find((r) => {
          if (isUnlinkedForNode(r)) return false
          return (Array.isArray(r.notes) ? r.notes : []).some((n) => {
            const rel = String(n?.relativePath || '').replace(/\\/g, '/').toLowerCase()
            const nTitle = normalizePracticeMatchText(n?.title || '')
            return (
              (rel && srcNotesNorm.includes(rel)) ||
              (nTitle && srcNotesNorm.some((sn) => sn.includes(nTitle)))
            )
          })
        }) || null
    }

    if (!matchedNode) {
      const searchText = subNorm || titleNorm
      if (searchText) {
        const words = searchText.split(' ').filter((w) => w.length >= 3)
        let bestScore = 0
        for (const r of roadmap.nodes) {
          if (isUnlinkedForNode(r)) continue
          const rNorm = normalizePracticeMatchText(r.title)
          if (!rNorm) continue
          if (searchText.includes(rNorm) || rNorm.includes(searchText)) {
            matchedNode = r
            break
          }
          if (words.length > 0) {
            const hits = words.filter((w) => rNorm.includes(w)).length
            if (hits > bestScore) {
              bestScore = hits
              matchedNode = r
            }
          }
        }
      }
    }

    if (!matchedNode && !isUnlinkedForNode(roadmap.nodes[0])) {
      matchedNode = roadmap.nodes[0]
    }

    if (!matchedNode) continue

    const entry = toPracticeEntry(item)
    if (item.category === 'coding') {
      matchedNode.coding.push(entry)
    } else {
      matchedNode.questions.push(entry)
    }
  }

  for (const rNode of roadmap.nodes) {
    const countableRefs = (Array.isArray(rNode.references) ? rNode.references : []).filter((r) =>
      isReferenceCountedForProgress(r)
    )
    const hasTrackable = rNode.questions.length + rNode.coding.length + countableRefs.length > 0
    if (hasTrackable) {
      rNode.completed = computeNodeProgress(rNode).pct >= 100
    }
  }

  return roadmap
}

export async function importFilesToFieldSources(
  workspacePath,
  fieldName,
  sourceFilePaths = [],
  targetDirPath = null
) {
  if (!workspacePath) {
    throw new Error('Workspace wajib diisi.')
  }
  const targetDir = await resolveSafeWorkspacePath(
    workspacePath,
    targetDirPath || workspacePath,
    { allowRoot: true }
  )
  await fs.mkdir(targetDir, { recursive: true })

  const imported = []
  for (const srcPath of sourceFilePaths) {
    if (!srcPath || !existsSync(srcPath)) continue
    const fileName = basename(srcPath)
    const ext = extname(fileName)
    const base = basename(fileName, ext)
    let candidate = join(targetDir, fileName)
    let counter = 2
    while (existsSync(candidate) && counter < 1000) {
      candidate = join(targetDir, `${base} (${counter})${ext}`)
      counter += 1
    }
    const destPath = await resolveSafeWorkspacePath(workspacePath, candidate, {
      allowRoot: false
    })
    await fs.copyFile(srcPath, destPath)
    imported.push(destPath)
  }

  const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
  return {
    importedCount: imported.length,
    fileSources
  }
}
