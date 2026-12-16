import { listPracticeItems } from './practiceService.js'
import { withFileLock } from './utils/atomicFile.js'
import { ROADMAP_SCHEMA_VERSION } from './roadmap/roadmapTemplates.js'
import {
  sanitizeFolder,
  normalizeHexColor,
  isReferenceCountedForProgress,
  normalizeReferenceItem,
  ensureNodeDescriptionsAndReferences,
  computeNodeProgress,
  computeRoadmapProgress
} from './roadmap/roadmapSchema.js'
import {
  buildLinearEdges,
  sanitizeAndReduceDagEdges,
  layoutRoadmapGraph
} from './roadmap/roadmapGraphOps.js'
import {
  getRoadmapsFilePath,
  readSavedRoadmaps,
  writeSavedRoadmapsUnlocked,
  stripUnlinkedPracticeEntries,
  migrateLegacyRoadmapIfNeeded,
  readFieldSourcesTree,
  syncWorkspaceNotesIntoRoadmap,
  syncWorkspacePracticeIntoRoadmap,
  importFilesToFieldSources
} from './roadmap/roadmapStorage.js'

export {
  isReferenceCountedForProgress,
  layoutRoadmapGraph,
  readFieldSourcesTree,
  computeNodeProgress,
  computeRoadmapProgress,
  syncWorkspacePracticeIntoRoadmap,
  importFilesToFieldSources
}

export async function migrateWorkspaceRoadmapsIfNeeded(workspacePath, fields = [], allNodes = []) {
  if (!workspacePath || !Array.isArray(fields) || fields.length === 0) return { migratedCount: 0 }
  const filePath = getRoadmapsFilePath(workspacePath)
  return await withFileLock(filePath, async () => {
    const savedMap = await readSavedRoadmaps(workspacePath)
    let migratedCount = 0
    for (const f of fields) {
      const fieldName = typeof f === 'string' ? f : f?.name
      if (!fieldName) continue
      const lowerFieldName = String(fieldName).trim().toLowerCase()
      const fieldNodes = allNodes.filter(
        (n) =>
          String(n?.field || '').trim().toLowerCase() === lowerFieldName ||
          (Array.isArray(n?.tags) &&
            n.tags.some((t) => String(t || '').trim().toLowerCase() === lowerFieldName))
      )
      const { roadmap, migrated } = migrateLegacyRoadmapIfNeeded(savedMap[fieldName], fieldName, fieldNodes)
      if (migrated) {
        savedMap[fieldName] = roadmap
        migratedCount += 1
      }
    }
    if (migratedCount > 0) {
      await writeSavedRoadmapsUnlocked(workspacePath, savedMap)
    }
    return { migratedCount }
  })
}

export async function loadAllWorkspaceRoadmaps(
  workspacePath,
  fields = [],
  allNodes = [],
  practiceItemsOverride = null
) {
  const savedMap = await readSavedRoadmaps(workspacePath)
  const practiceItems = Array.isArray(practiceItemsOverride)
    ? practiceItemsOverride
    : await listPracticeItems(workspacePath)
  const fileSources = await readFieldSourcesTree(workspacePath)
  const result = {}

  for (const f of fields) {
    const fieldName = typeof f === 'string' ? f : f?.name
    if (!fieldName) continue

    const lowerFieldName = String(fieldName).trim().toLowerCase()
    const fieldNodes = allNodes.filter(
      (n) =>
        String(n?.field || '').trim().toLowerCase() === lowerFieldName ||
        (Array.isArray(n?.tags) &&
          n.tags.some((t) => String(t || '').trim().toLowerCase() === lowerFieldName))
    )
    const { roadmap: rawRoadmap } = migrateLegacyRoadmapIfNeeded(savedMap[fieldName], fieldName, fieldNodes)
    const roadmap = structuredClone(rawRoadmap)

    syncWorkspaceNotesIntoRoadmap(roadmap, fieldNodes)
    syncWorkspacePracticeIntoRoadmap(roadmap, fieldName, practiceItems)
    const progress = computeRoadmapProgress(roadmap)

    result[fieldName] = {
      ...roadmap,
      fieldName,
      fileSources,
      progress
    }
  }

  return result
}

export async function createEmptyFieldRoadmap(workspacePath, fieldName, description = '') {
  if (!workspacePath || !fieldName) {
    throw new Error('Workspace dan nama bidang wajib diisi.')
  }
  const filePath = getRoadmapsFilePath(workspacePath)
  return await withFileLock(filePath, async () => {
    const savedMap = await readSavedRoadmaps(workspacePath)
    const emptyRoadmap = {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      isManual: true,
      description: String(description || '').trim(),
      webSources: [],
      groups: [],
      nodes: [],
      edges: []
    }
    savedMap[fieldName] = emptyRoadmap
    await writeSavedRoadmapsUnlocked(workspacePath, savedMap)
    return emptyRoadmap
  })
}

export async function saveWorkspaceFieldRoadmap(workspacePath, fieldName, updatedRoadmap) {
  if (!workspacePath || !fieldName || !updatedRoadmap) {
    throw new Error('Data roadmap bidang tidak lengkap.')
  }
  const practiceItems = await listPracticeItems(workspacePath)
  const filePath = getRoadmapsFilePath(workspacePath)
  const toSave = await withFileLock(filePath, async () => {
    const savedMap = await readSavedRoadmaps(workspacePath)
    const prevSaved = savedMap[fieldName] || null
    let nextGroups = Array.isArray(updatedRoadmap.groups) ? updatedRoadmap.groups : []
    let nextNodes = Array.isArray(updatedRoadmap.nodes) ? updatedRoadmap.nodes : []
    let nextEdges = Array.isArray(updatedRoadmap.edges) ? updatedRoadmap.edges : []

    if (updatedRoadmap.autoLayout === true && nextNodes.length > 0) {
      const layouted = layoutRoadmapGraph(nextNodes, nextEdges, {
        fallbackToLinear: false,
        existingGroups: nextGroups
      })
      nextGroups = layouted.groups
      nextNodes = layouted.nodes
      nextEdges = layouted.edges
    }

    const isManual =
      updatedRoadmap.isManual === true
        ? true
        : updatedRoadmap.isManual === false
          ? false
          : Boolean(prevSaved?.isManual)

    const preserveManualDescriptions =
      Boolean(updatedRoadmap.preserveManualDescriptions) || isManual

    const nextGraphColor =
      updatedRoadmap.graphColor !== undefined
        ? normalizeHexColor(updatedRoadmap.graphColor)
        : normalizeHexColor(prevSaved?.graphColor || '')

    const roadmapToPersist = {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      ...(isManual ? { isManual: true } : {}),
      description:
        updatedRoadmap.description !== undefined
          ? String(updatedRoadmap.description || '')
          : String(prevSaved?.description || ''),
      ...(nextGraphColor ? { graphColor: nextGraphColor } : {}),
      webSources: Array.isArray(updatedRoadmap.webSources) ? updatedRoadmap.webSources : [],
      ...(Array.isArray(updatedRoadmap.unlinkedNoteKeys) && updatedRoadmap.unlinkedNoteKeys.length > 0
        ? { unlinkedNoteKeys: updatedRoadmap.unlinkedNoteKeys }
        : {}),
      groups: nextGroups,
      nodes: nextNodes,
      edges: nextEdges
    }
    stripUnlinkedPracticeEntries(roadmapToPersist)
    ensureNodeDescriptionsAndReferences(roadmapToPersist, fieldName, {
      preserveEmptyDescription: preserveManualDescriptions
    })
    syncWorkspacePracticeIntoRoadmap(roadmapToPersist, fieldName, practiceItems)
    savedMap[fieldName] = roadmapToPersist
    await writeSavedRoadmapsUnlocked(workspacePath, savedMap)
    return roadmapToPersist
  })

  const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
  const progress = computeRoadmapProgress(toSave)

  return {
    ...toSave,
    fileSources,
    progress
  }
}

export async function saveFieldRoadmapFromPlan(workspacePath, fieldName, plan = null, options = {}) {
  if (!workspacePath || !fieldName) {
    throw new Error('Workspace dan nama bidang wajib diisi.')
  }

  const savedMap = await readSavedRoadmaps(workspacePath)
  const existing = savedMap[fieldName]
  const slug = sanitizeFolder(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'field'
  const modules = Array.isArray(plan?.modules)
    ? plan.modules.filter((m) => m && String(m.title || '').trim())
    : []
  const requireMinimumNodes = Math.max(0, Number(options?.requireMinimumNodes) || 0)
  if (requireMinimumNodes > 0 && modules.length < requireMinimumNodes) {
    throw new Error(
      `Rancangan roadmap untuk "${fieldName}" belum lengkap (${modules.length} dari minimal ${requireMinimumNodes} node materi spesifik). Lengkapi daftar modul hingga minimal ${requireMinimumNodes} node terlebih dahulu.`
    )
  }

  let roadmapObj = null

  if (modules.length > 0) {
    const shouldMergeExisting =
      options?.mergeExisting !== false &&
      existing &&
      Array.isArray(existing.nodes) &&
      existing.nodes.length > 0

    const existingNodes = shouldMergeExisting
      ? existing.nodes.map((n) => ({
          ...n,
          references: Array.isArray(n.references) ? n.references.map((r, rIdx) => normalizeReferenceItem(r, rIdx)).filter(Boolean) : [],
          notes: Array.isArray(n.notes) ? [...n.notes] : [],
          questions: Array.isArray(n.questions) ? [...n.questions] : [],
          coding: Array.isArray(n.coding) ? [...n.coding] : []
        }))
      : []
    const existingGroupTitleById = new Map(
      (Array.isArray(existing?.groups) ? existing.groups : []).map((g) => [g.id, String(g.title || '').trim()])
    )
    for (const n of existingNodes) {
      if (!n.group && n.groupId && existingGroupTitleById.has(n.groupId)) {
        n.group = existingGroupTitleById.get(n.groupId)
      }
    }

    const normalizeLookupKey = (val) =>
      String(val || '')
        .trim()
        .replace(/^\d+[.)\s-]+/, '')
        .toLowerCase()

    const nodeByTitle = new Map()
    const rawItems = []
    for (const n of existingNodes) {
      rawItems.push(n)
      const exactKey = String(n.title || '').trim().toLowerCase()
      const cleanKey = normalizeLookupKey(n.title)
      if (exactKey) nodeByTitle.set(exactKey, n)
      if (cleanKey && !nodeByTitle.has(cleanKey)) nodeByTitle.set(cleanKey, n)
    }

    let nextNodeSeq = existingNodes.length
    const incomingNodeRefs = []

    for (const m of modules) {
      const cleanTitle = String(m.title).trim()
      const exactKey = cleanTitle.toLowerCase()
      const cleanKey = normalizeLookupKey(cleanTitle)
      const rawRefs = Array.isArray(m.references) ? m.references : []
      const normalizedRefs = rawRefs
        .map((r, rIdx) => normalizeReferenceItem(r, rIdx))
        .filter(Boolean)

      const matchedExisting = nodeByTitle.get(exactKey) || nodeByTitle.get(cleanKey) || null
      if (matchedExisting) {
        if (!matchedExisting.group && (m.group || m.category || m.cluster)) {
          matchedExisting.group = String(m.group || m.category || m.cluster || '').trim()
        }
        if (!matchedExisting.description && m.description) {
          matchedExisting.description = String(m.description).trim()
        }
        if (normalizedRefs.length > 0) {
          const existingRefKeys = new Set(
            matchedExisting.references.map((r) =>
              String(r.sourceKind === 'workspace' ? r.workspacePath : r.url || r.title).toLowerCase()
            )
          )
          for (const ref of normalizedRefs) {
            const rk = String(ref.sourceKind === 'workspace' ? ref.workspacePath : ref.url || ref.title).toLowerCase()
            if (rk && !existingRefKeys.has(rk)) {
              matchedExisting.references.push(ref)
              existingRefKeys.add(rk)
            }
          }
        }
        incomingNodeRefs.push({ mod: m, node: matchedExisting })
      } else {
        const createdNode = {
          id: `${slug}_node_${nextNodeSeq++}_${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle,
          group: String(m.group || m.category || m.cluster || '').trim(),
          level: String(m.level || 'Inti').trim(),
          description: String(m.description || '').trim(),
          completed: false,
          references: normalizedRefs,
          notes: [],
          questions: [],
          coding: []
        }
        rawItems.push(createdNode)
        if (exactKey) nodeByTitle.set(exactKey, createdNode)
        if (cleanKey && !nodeByTitle.has(cleanKey)) nodeByTitle.set(cleanKey, createdNode)
        incomingNodeRefs.push({ mod: m, node: createdNode })
      }
    }

    const resolveNodeRef = (refTitle) => {
      const exact = String(refTitle || '').trim().toLowerCase()
      if (!exact) return null
      return nodeByTitle.get(exact) || nodeByTitle.get(normalizeLookupKey(refTitle)) || null
    }
    const explicitEdges = shouldMergeExisting && Array.isArray(existing?.edges)
      ? existing.edges
          .filter((e) => e && e.source && e.target && e.source !== e.target)
          .map((e) => ({ id: e.id || `e_${e.source}_${e.target}`, source: e.source, target: e.target }))
      : []

    incomingNodeRefs.forEach(({ mod: m, node: currentNode }) => {
      if (!currentNode) return

      if (Array.isArray(m.links)) {
        for (const targetTitle of m.links) {
          const targetNode = resolveNodeRef(targetTitle)
          if (targetNode && targetNode.id !== currentNode.id) {
            explicitEdges.push({
              id: `e_${currentNode.id}_${targetNode.id}`,
              source: currentNode.id,
              target: targetNode.id
            })
          }
        }
      }

      if (Array.isArray(m.prerequisites)) {
        for (const prereqTitle of m.prerequisites) {
          const prereqNode = resolveNodeRef(prereqTitle)
          if (prereqNode && prereqNode.id !== currentNode.id) {
            explicitEdges.push({
              id: `e_${prereqNode.id}_${currentNode.id}`,
              source: prereqNode.id,
              target: currentNode.id
            })
          }
        }
      }
    })

    let candidateEdges = explicitEdges.length > 0 ? sanitizeAndReduceDagEdges(rawItems, explicitEdges) : buildLinearEdges(rawItems)

    if (rawItems.length > 1 && explicitEdges.length > 0) {
      const inDeg = new Map(rawItems.map((n) => [n.id, 0]))
      const outDeg = new Map(rawItems.map((n) => [n.id, 0]))
      for (const e of candidateEdges) {
        outDeg.set(e.source, (outDeg.get(e.source) || 0) + 1)
        inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1)
      }
      for (let i = 0; i < rawItems.length; i++) {
        const cur = rawItems[i]
        if ((inDeg.get(cur.id) || 0) === 0 && (outDeg.get(cur.id) || 0) === 0) {
          if (i > 0) {
            const prev = rawItems[i - 1]
            candidateEdges.push({ id: `e_${prev.id}_${cur.id}`, source: prev.id, target: cur.id })
            outDeg.set(prev.id, (outDeg.get(prev.id) || 0) + 1)
            inDeg.set(cur.id, (inDeg.get(cur.id) || 0) + 1)
          } else {
            const next = rawItems[1]
            candidateEdges.push({ id: `e_${cur.id}_${next.id}`, source: cur.id, target: next.id })
            outDeg.set(cur.id, (outDeg.get(cur.id) || 0) + 1)
            inDeg.set(next.id, (inDeg.get(next.id) || 0) + 1)
          }
        }
      }
    }

    const { groups, nodes, edges } = layoutRoadmapGraph(rawItems, candidateEdges, { fallbackToLinear: true })

    roadmapObj = {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      description:
        String(plan?.seConnection || plan?.description || '').trim() ||
        `Peta pembelajaran terstruktur untuk menguasai ${fieldName} beserta penerapannya dalam rekayasa perangkat lunak.`,
      webSources:
        Array.isArray(existing?.webSources) && existing.webSources.length > 0
          ? existing.webSources
          : [],
      groups,
      nodes,
      edges
    }
  } else if (existing && existing.schemaVersion >= 2 && Array.isArray(existing.nodes) && existing.nodes.length > 0) {
    const { roadmap } = migrateLegacyRoadmapIfNeeded(existing, fieldName, [])
    roadmapObj = roadmap
  } else {
    throw new Error(
      `Rencana roadmap untuk bidang "${fieldName}" belum memiliki modul atau node topik. Susun draf roadmap bersama AI terlebih dahulu sebelum menyimpan.`
    )
  }

  const existingGraphColor = normalizeHexColor(existing?.graphColor || '')
  if (existingGraphColor && !roadmapObj.graphColor) {
    roadmapObj.graphColor = existingGraphColor
  }
  ensureNodeDescriptionsAndReferences(roadmapObj, fieldName)
  const practiceItems = await listPracticeItems(workspacePath)
  syncWorkspacePracticeIntoRoadmap(roadmapObj, fieldName, practiceItems)
  const filePath = getRoadmapsFilePath(workspacePath)
  await withFileLock(filePath, async () => {
    const latestMap = await readSavedRoadmaps(workspacePath)
    latestMap[fieldName] = roadmapObj
    await writeSavedRoadmapsUnlocked(workspacePath, latestMap)
  })
  return roadmapObj
}
