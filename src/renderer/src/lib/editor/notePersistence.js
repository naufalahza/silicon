import { parseNoteDocument, serializeNoteDocument, editorDomToMarkdown } from '$lib/markdown/noteSerializer.js'
import { parseSkillDocumentClient } from '$lib/markdown/sourceHighlight.js'
import { buildSkillSnapshotJson, buildSerializedDocumentMarkdown } from './editorCommands.js'

export function parseDocumentIntoEditorState({ targetNote, isSkillDoc }) {
  if (isSkillDoc) {
    const sData = targetNote.skillData || {}
    const sId = sData.id || targetNote.skillId || ''
    const parsedSkill = parseSkillDocumentClient(sId, targetNote.content || '')
    const useParsed = Boolean(targetNote.isDirty || !targetNote.skillData)
    const resolvedInstructions = useParsed
      ? parsedSkill.instructions || ''
      : typeof sData.instructions === 'string'
        ? sData.instructions
        : parsedSkill.instructions || ''
    const rawTools = useParsed ? parsedSkill.tools : sData.tools
    const skillMeta = {
      id: sId,
      description: (useParsed ? parsedSkill.description : sData.description) || '',
      enabled: (useParsed ? parsedSkill.enabled : sData.enabled) !== false,
      tools: Array.isArray(rawTools) && rawTools.length > 0 ? [...rawTools] : ['read_file'],
      isBuiltIn: Boolean(sData.isBuiltIn)
    }
    const frontmatter = {
      title: (useParsed ? parsedSkill.name : sData.name) || sId || 'Skill',
      tags: [],
      links: [],
      properties: [],
      extraLines: []
    }
    const markdownBody = resolvedInstructions
    const rawFileText = targetNote.content
      ? String(targetNote.content).replace(/\r\n/g, '\n')
      : buildSerializedDocumentMarkdown({ isSkillDoc: true, frontmatter, skillMeta, markdownBody })
    const lastSavedContent = buildSkillSnapshotJson(frontmatter, skillMeta, markdownBody)
    return { skillMeta, frontmatter, markdownBody, rawFileText, lastSavedContent }
  }

  const parsed = parseNoteDocument(
    targetNote.content || '',
    (targetNote.fileName || 'Tanpa Judul').replace(/\.md$/i, '')
  )
  const frontmatter = parsed.frontmatter
  const markdownBody = parsed.body
  const rawFileText = targetNote.content
    ? String(targetNote.content).replace(/\r\n/g, '\n')
    : buildSerializedDocumentMarkdown({ isSkillDoc: false, frontmatter, skillMeta: null, markdownBody })
  const lastSavedContent = targetNote.lastSavedContent ?? (targetNote.content || '')
  return { skillMeta: null, frontmatter, markdownBody, rawFileText, lastSavedContent }
}

export async function saveSkillDocumentToApi({
  workspacePath,
  targetNote,
  frontmatter,
  skillMeta,
  markdownBody,
  renameFile
}) {
  const plainTools = (Array.isArray(skillMeta.tools) ? skillMeta.tools : ['read_file'])
    .map((t) => String(t || '').trim())
    .filter(Boolean)
  return window.api?.settings?.saveSkillFile({
    workspacePath: String(workspacePath || ''),
    skillId: String(skillMeta.id || targetNote.skillId || ''),
    name: String((frontmatter.title || skillMeta.id || '').trim() || skillMeta.id || ''),
    description: String(skillMeta.description || ''),
    enabled: skillMeta.enabled !== false,
    tools: plainTools.length > 0 ? plainTools : ['read_file'],
    instructions: String(markdownBody || ''),
    renameSlug: Boolean(renameFile)
  })
}

export async function saveNoteDocumentToApi({
  workspacePath,
  filePath,
  content,
  newTitle,
  renameFile
}) {
  return window.api?.workspace?.saveNote({
    workspacePath: String(workspacePath || ''),
    filePath: String(filePath || ''),
    content: String(content || ''),
    newTitle: String(newTitle || ''),
    renameFile: Boolean(renameFile)
  })
}

export async function deleteDocumentFromDisk({ isSkillDoc, workspacePath, notePath, skillId }) {
  if (isSkillDoc) {
    const skills = await window.api?.settings?.deleteSkill({ workspacePath, skillId })
    return { deletedPath: notePath, skills }
  }
  const res = await window.api?.workspace?.deleteNote({ workspacePath, filePath: notePath })
  return res ? { deletedPath: notePath, workspaceData: res } : null
}

export function parseRawMarkdownIntoFields({ rawTextValue, isSkillDoc, skillMeta, frontmatter, note }) {
  const normalized = String(rawTextValue ?? '').replace(/\r\n/g, '\n')
  if (isSkillDoc) {
    const parsedSkill = parseSkillDocumentClient(skillMeta.id || note?.skillId || '', normalized)
    return {
      skillMeta: {
        ...skillMeta,
        description: parsedSkill.description || '',
        enabled: parsedSkill.enabled !== false,
        tools:
          Array.isArray(parsedSkill.tools) && parsedSkill.tools.length > 0
            ? parsedSkill.tools
            : ['read_file']
      },
      frontmatter: { ...frontmatter, title: parsedSkill.name || skillMeta.id || 'Skill' },
      markdownBody: parsedSkill.instructions || ''
    }
  }
  const parsed = parseNoteDocument(normalized, (note?.fileName || 'Tanpa Judul').replace(/\.md$/i, ''))
  return {
    skillMeta: null,
    frontmatter: parsed.frontmatter,
    markdownBody: parsed.body
  }
}

export function filterSlashCommands(commands, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return commands
  return commands.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(q) ||
      cmd.desc.toLowerCase().includes(q) ||
      cmd.keywords.includes(q)
  )
}

export function filterWikiCandidates(allNotes, currentPath, query) {
  const q = String(query || '').trim().toLowerCase()
  const candidates = (allNotes || []).filter((n) => n.path !== currentPath)
  if (!q) return candidates.slice(0, 8)
  return candidates
    .filter(
      (n) =>
        (n.title || '').toLowerCase().includes(q) ||
        (n.field || '').toLowerCase().includes(q) ||
        (Array.isArray(n.aliases) && n.aliases.some((a) => String(a || '').toLowerCase().includes(q)))
    )
    .slice(0, 8)
}

export function buildSavedSkillPayload(targetNote, res) {
  const nextTabPath = `skill:${res.skill.id}`
  return {
    nextTabPath,
    notePayload: {
      ...targetNote,
      id: nextTabPath,
      path: nextTabPath,
      skillId: res.skill.id,
      fileName: `/${res.skill.id}`,
      title: res.skill.name || res.skill.id,
      skillData: res.skill,
      content: res.content
    },
    nextSkillMeta: {
      id: res.skill.id,
      description: res.skill.description || '',
      enabled: res.skill.enabled !== false,
      tools: [...(res.skill.tools || ['read_file'])],
      isBuiltIn: Boolean(res.skill.isBuiltIn)
    }
  }
}

export async function executeDocumentPersist({
  renameFile,
  isSkillDoc,
  targetNote,
  targetPath,
  targetWs,
  mySaveSeq,
  getSaveSeq,
  getActiveState,
  onStateChange,
  onSaved,
  onDirtyChange,
  onNotify
}) {
  const state = getActiveState()
  if (isSkillDoc) {
    const savedSnap = buildSkillSnapshotJson(state.frontmatter, state.skillMeta, state.markdownBody)
    if (!renameFile && savedSnap === state.lastSavedContent && !state.isDirty) {
      onStateChange({ saveState: 'saved' })
      return
    }
    onStateChange({ saveState: 'saving' })
    try {
      const res = await saveSkillDocumentToApi({
        workspacePath: targetWs,
        targetNote,
        frontmatter: state.frontmatter,
        skillMeta: state.skillMeta,
        markdownBody: state.markdownBody,
        renameFile
      })
      if (res?.skill) {
        const { nextTabPath, notePayload, nextSkillMeta } = buildSavedSkillPayload(targetNote, res)
        const latest = getActiveState()
        const stillActive = latest.notePath === targetPath && latest.workspacePath === targetWs
        const hasUnflushedEdits =
          stillActive &&
          buildSkillSnapshotJson(latest.frontmatter, latest.skillMeta, latest.markdownBody) !== savedSnap
        if (stillActive && mySaveSeq === getSaveSeq()) {
          if (!hasUnflushedEdits) {
            const nextFrontmatter = { ...latest.frontmatter, title: res.skill.name || res.skill.id }
            onStateChange({
              loadedNotePath: nextTabPath,
              skillMeta: nextSkillMeta,
              frontmatter: nextFrontmatter,
              lastSavedContent: buildSkillSnapshotJson(nextFrontmatter, nextSkillMeta, latest.markdownBody),
              isDirty: false,
              saveState: 'saved'
            })
            onDirtyChange(nextTabPath, false)
          } else {
            onStateChange({
              loadedNotePath: nextTabPath,
              lastSavedContent: savedSnap,
              isDirty: true,
              saveState: 'dirty'
            })
          }
        }
        onSaved({ previousPath: targetPath, note: notePayload, skills: res.skills })
        if (renameFile && res.skill.id !== res.previousSkillId) {
          onNotify('Perintah skill diperbarui', `/${res.skill.id}`)
        }
      }
    } catch (err) {
      if (getActiveState().notePath === targetPath && mySaveSeq === getSaveSeq()) {
        onStateChange({ saveState: 'error' })
      }
      onNotify('Gagal menyimpan skill', err?.message || 'Tidak dapat menulis perubahan skill.')
    }
    return
  }

  const savedSnap = state.buildFullMarkdown()
  const savedTitle = String(state.frontmatter.title || '')
  if (!renameFile && savedSnap === state.lastSavedContent && !state.isDirty) {
    onStateChange({ saveState: 'saved' })
    return
  }
  onStateChange({ saveState: 'saving' })
  try {
    const res = await saveNoteDocumentToApi({
      workspacePath: targetWs,
      filePath: targetPath,
      content: savedSnap,
      newTitle: savedTitle,
      renameFile
    })
    if (res?.note) {
      const latest = getActiveState()
      const stillActive = latest.notePath === targetPath && latest.workspacePath === targetWs
      const currentSnap = stillActive
        ? latest.editorMode === 'visual' && latest.editorEl
          ? serializeNoteDocument(latest.frontmatter, editorDomToMarkdown(latest.editorEl))
          : latest.buildFullMarkdown()
        : savedSnap
      const hasUnflushedEdits = stillActive && currentSnap !== savedSnap
      if (stillActive && mySaveSeq === getSaveSeq()) {
        onStateChange({
          lastSavedContent: savedSnap,
          loadedNotePath: res.note.path,
          isDirty: hasUnflushedEdits,
          saveState: hasUnflushedEdits ? 'dirty' : 'saved'
        })
        if (!hasUnflushedEdits) onDirtyChange(res.note.path, false)
      }
      onSaved({ previousPath: targetPath, note: { ...res.note, title: savedTitle }, workspaceData: res })
      if (renameFile && res.note.path !== targetPath) {
        onNotify('Nama file disinkronkan', res.note.fileName)
      }
    }
  } catch (err) {
    if (getActiveState().notePath === targetPath && mySaveSeq === getSaveSeq()) {
      onStateChange({ saveState: 'error' })
    }
    onNotify('Gagal menyimpan catatan', err?.message || 'Tidak dapat menulis perubahan ke disk.')
  }
}
