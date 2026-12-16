import { createDefaultGraphFilter } from './graphFilter.js'
import { normalizeSlashes, renameFieldInGraphFilter } from './workspaceLayoutHelpers.js'

export function filterTabsAfterTreeDelete({
  workspaceTabs,
  activeNotePath,
  activePracticePath,
  delNorm,
  isDir
}) {
  const remainingTabs = workspaceTabs.filter((t) => {
    if (t.kind !== 'note' && t.kind !== 'practice-item') return true
    const tNorm = normalizeSlashes(t.path)
    return isDir ? tNorm !== delNorm && !tNorm.startsWith(`${delNorm}/`) : tNorm !== delNorm
  })
  const changed = remainingTabs.length !== workspaceTabs.length
  const activeNoteWasRemoved =
    changed &&
    Boolean(activeNotePath) &&
    !remainingTabs.some((t) => t.kind === 'note' && t.path === activeNotePath)
  const activePracticeWasRemoved =
    changed &&
    Boolean(activePracticePath) &&
    !remainingTabs.some((t) => t.kind === 'practice-item' && t.path === activePracticePath)
  return { remainingTabs, changed, activeNoteWasRemoved, activePracticeWasRemoved }
}

export function remapRoadmapTabsAfterFieldRename(workspaceTabs, lowerOld, resolvedNew) {
  let tabsChanged = false
  const nextTabs = workspaceTabs.map((tab) => {
    if (tab.kind === 'roadmap' && String(tab.fieldName || '').trim().toLowerCase() === lowerOld) {
      tabsChanged = true
      return { ...tab, id: `roadmap:${resolvedNew}`, fieldName: resolvedNew }
    }
    return tab
  })
  return { nextTabs, tabsChanged }
}

export function filterTabsAfterFieldDelete(workspaceTabs, lowerField) {
  const remainingTabs = workspaceTabs.filter(
    (tab) => !(tab.kind === 'roadmap' && String(tab.fieldName || '').trim().toLowerCase() === lowerField)
  )
  return { remainingTabs, changed: remainingTabs.length !== workspaceTabs.length }
}

export async function performCreateEmptyField({ workspacePath, fieldName, description = '', syncWorkspaceDataSnapshot, onNotify }) {
  const clean = String(fieldName || '').trim()
  if (!workspacePath || !clean) throw new Error('Nama bidang wajib diisi.')
  const res = await window.api?.workspace?.createField({
    workspacePath,
    fieldName: clean,
    isEmpty: true,
    description: String(description || '').trim()
  })
  if (res) {
    syncWorkspaceDataSnapshot(res)
    onNotify(`Bidang "${res.createdField || clean}" dibuat`, 'Bidang kosong siap disusun di Editor Roadmap.')
    return res.createdField || clean
  }
  return clean
}

export async function performRenameField({
  workspacePath,
  oldFieldName,
  newFieldName,
  tabs,
  graph,
  aiChatRef,
  syncWorkspaceDataSnapshot,
  onNotify
}) {
  const cleanOld = String(oldFieldName || '').trim()
  const cleanNew = String(newFieldName || '').trim()
  if (!workspacePath || !cleanOld || !cleanNew) return null
  const res = await window.api?.workspace?.renameField({
    workspacePath,
    oldFieldName: cleanOld,
    newFieldName: cleanNew
  })
  if (!res) return null
  const resolvedNew = String(res.newFieldName || cleanNew).trim()
  const lowerOld = cleanOld.toLowerCase()
  const { nextTabs, tabsChanged } = remapRoadmapTabsAfterFieldRename(tabs.workspaceTabs, lowerOld, resolvedNew)
  if (tabsChanged) tabs.workspaceTabs = nextTabs
  if (tabs.activeRoadmapField && tabs.activeRoadmapField.trim().toLowerCase() === lowerOld) {
    tabs.activeRoadmapField = resolvedNew
  }
  const updatedFilter = renameFieldInGraphFilter(graph.graphFilter, lowerOld, resolvedNew)
  if (updatedFilter !== graph.graphFilter) graph.graphFilter = updatedFilter
  syncWorkspaceDataSnapshot(res)
  aiChatRef?.handleFieldRenamed?.(cleanOld, resolvedNew)
  if (!res.unchanged) {
    onNotify('Judul bidang diperbarui', `Bidang "${cleanOld}" diganti menjadi "${resolvedNew}".`)
  }
  return res
}

export async function performDeleteField({
  workspacePath,
  fieldName,
  tabs,
  graph,
  aiChatRef,
  syncWorkspaceDataSnapshot,
  onNotify
}) {
  const cleanField = String(fieldName || '').trim()
  if (!workspacePath || !cleanField) return
  const res = await window.api?.workspace?.deleteField({ workspacePath, fieldName: cleanField })
  const lowerField = cleanField.toLowerCase()
  const { remainingTabs, changed } = filterTabsAfterFieldDelete(tabs.workspaceTabs, lowerField)
  if (changed) tabs.workspaceTabs = remainingTabs
  if (graph.singleSelectedField && graph.singleSelectedField.trim().toLowerCase() === lowerField) {
    graph.graphFilter = createDefaultGraphFilter()
  }
  if (tabs.activeRoadmapField && tabs.activeRoadmapField.trim().toLowerCase() === lowerField) {
    tabs.activeRoadmapField = remainingTabs.find((t) => t.kind === 'roadmap')?.fieldName || null
    if (tabs.activeMainPane === 'roadmap') tabs.activeMainPane = 'field-menu'
  }
  if (res) syncWorkspaceDataSnapshot(res)
  aiChatRef?.handleFieldDeleted?.(cleanField)
  onNotify(
    `Bidang "${cleanField}" dihapus`,
    'Bidang dan data roadmap telah dihapus. Catatan serta berkas di workspace tetap dipertahankan.'
  )
}
