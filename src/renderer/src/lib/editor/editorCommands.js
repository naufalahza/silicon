import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  FileCode2,
  Sigma,
  Link2,
  Table,
  Minus,
  FileText,
  Code2,
  Cpu
} from 'lucide-svelte'
import { serializeNoteDocument } from '$lib/markdown/noteSerializer.js'

export const VIEW_MODE_OPTIONS = [
  { id: 'visual', label: 'Visual', icon: FileText },
  { id: 'markdown', label: 'Markdown', icon: Code2 },
  { id: 'raw', label: 'Mentah', icon: FileCode2 }
]

export const SKILL_TOOL_OPTIONS = [
  { id: 'read_file', label: 'Baca File' },
  { id: 'write_file', label: 'Tulis File' },
  { id: 'web_search', label: 'Pencarian Web' },
  { id: 'execute_terminal_script', label: 'Eksekusi Terminal' },
  { id: 'create_streamlit_app', label: 'Simulasi Streamlit' }
]

export const SLASH_COMMANDS = [
  { id: 'h1', label: 'Heading 1', desc: 'Judul bagian utama', keywords: 'h1 heading judul besar', icon: Heading1 },
  { id: 'h2', label: 'Heading 2', desc: 'Subjudul bagian', keywords: 'h2 heading subjudul', icon: Heading2 },
  { id: 'h3', label: 'Heading 3', desc: 'Subjudul kecil', keywords: 'h3 heading kecil', icon: Heading3 },
  { id: 'bullet', label: 'Daftar Poin', desc: 'Daftar tidak berurutan', keywords: 'bullet list daftar poin ul', icon: List },
  { id: 'ordered', label: 'Daftar Bernomor', desc: 'Daftar berurutan 1, 2, 3', keywords: 'numbered ordered list angka ol', icon: ListOrdered },
  { id: 'task', label: 'Daftar Periksa', desc: 'Checklist tugas interaktif', keywords: 'todo task checklist centang', icon: ListTodo },
  { id: 'quote', label: 'Kutipan', desc: 'Blok kutipan atau catatan penting', keywords: 'quote blockquote kutipan callout', icon: Quote },
  { id: 'code', label: 'Blok Kode', desc: 'Kode dengan pilihan bahasa', keywords: 'code kode snippet program', icon: FileCode2 },
  { id: 'mermaid', label: 'Diagram Mermaid', desc: 'Flowchart, sequence, ERD, state diagram', keywords: 'mermaid diagram flowchart chart grafik alur sequence', icon: Cpu },
  { id: 'math-block', label: 'Rumus Matematika (Blok)', desc: 'Persamaan LaTeX terpusat', keywords: 'math latex rumus persamaan katex', icon: Sigma },
  { id: 'math-inline', label: 'Rumus Inline', desc: 'Persamaan LaTeX di dalam baris', keywords: 'inline math rumus kecil', icon: Sigma },
  { id: 'wikilink', label: 'Tautan Catatan [[...]]', desc: 'Hubungkan ke catatan lain di graf', keywords: 'wikilink link catatan koneksi graf', icon: Link2 },
  { id: 'table', label: 'Tabel', desc: 'Sisipkan tabel 3 kolom', keywords: 'table tabel grid', icon: Table },
  { id: 'divider', label: 'Garis Pemisah', desc: 'Pembatas horizontal antar bagian', keywords: 'divider hr garis pemisah', icon: Minus }
]

export function buildSkillSnapshotJson(frontmatter, skillMeta, markdownBody) {
  return JSON.stringify({
    name: (frontmatter.title || skillMeta.id || '').trim(),
    description: String(skillMeta.description || ''),
    enabled: skillMeta.enabled !== false,
    tools: [...(skillMeta.tools || ['read_file'])],
    instructions: String(markdownBody || '').trim()
  })
}

export function buildSerializedDocumentMarkdown({ isSkillDoc, frontmatter, skillMeta, markdownBody }) {
  if (isSkillDoc) {
    const toolsYaml = (skillMeta.tools?.length ? skillMeta.tools : ['read_file'])
      .map((t) => `  - ${t}`)
      .join('\n')
    const cleanDesc = String(skillMeta.description || '').replace(/\r?\n/g, ' ').trim()
    const descLine = cleanDesc ? `description: ${cleanDesc}` : 'description:'
    return `---\nname: ${(frontmatter.title || skillMeta.id || '').trim()}\n${descLine}\nenabled: ${skillMeta.enabled !== false}\ntools:\n${toolsYaml}\n---\n\n${(markdownBody || '').trim()}\n`
  }
  return serializeNoteDocument(frontmatter, markdownBody)
}

export function isDefaultUntitledDocument(note, isSkillDoc, skillMeta) {
  if (isSkillDoc) {
    return !skillMeta.isBuiltIn && /^skill-baru(?:-\d+)?$/i.test(skillMeta.id || '')
  }
  const baseName = (note?.fileName || '').replace(/\.md$/i, '')
  return /^Catatan Baru(\s+\d+)?$/i.test(baseName)
}

export const EMPTY_BUBBLE_MENU = { visible: false, top: 0, left: 0 }
export const EMPTY_SLASH_MENU = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }
export const EMPTY_WIKI_MENU = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0, fromToolbar: false }
export const EMPTY_MATH_POPOVER = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
export const EMPTY_LINK_POPOVER = { visible: false, top: 0, left: 0, text: '', url: '' }
export const EMPTY_CONTEXT_MENU = {
  visible: false,
  x: 0,
  y: 0,
  clientX: 0,
  clientY: 0,
  flipSubmenuLeft: false,
  flipSubmenuUp: false,
  activeSubmenu: null,
  hasSelection: false,
  inCodeBlock: false
}
