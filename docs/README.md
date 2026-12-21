# Dokumentasi Teknis — Silicon

> [!NOTE]
> Dokumentasi ini dirancang agar **mudah dibaca oleh pengguna** yang ingin memahami cara kerja setiap fitur Silicon sekaligus **presisi secara rekayasa** bagi pengembang yang menelusuri `src/main/`, `src/preload/`, dan `src/renderer/`.
> Seluruh diagram, skema data, kontrak IPC, dan invarian keamanan diselaraskan langsung dengan source code aktual serta spesifikasi domain di [`../notebook-app/app-spec.md`](../notebook-app/app-spec.md), [`../notebook-app/syntax.md`](../notebook-app/syntax.md), dan [`../notebook-app/ui.md`](../notebook-app/ui.md).

---

## Panduan Membaca Dokumentasi

Mengadopsi pendekatan dokumentasi teknis modern ala **JetBrains**, **Zed**, **VS Code**, dan **Obsidian**, Anda dapat memilih jalur baca sesuai kebutuhan:

| Tujuan Anda | Mulai dari Dokumen Ini |
| :--- | :--- |
| **Ingin memahami cara kerja aplikasi & mulai belajar** | [`../README.md`](../README.md) → [`02-workspace-and-knowledge-graph.md`](./02-workspace-and-knowledge-graph.md) → [`04-fields-and-roadmap.md`](./04-fields-and-roadmap.md) |
| **Ingin menguasai editor catatan & sintaks Markdown/LaTeX** | [`03-notes-and-markdown-pipeline.md`](./03-notes-and-markdown-pipeline.md) |
| **Ingin menggunakan Latihan Soal, Latihan Coding, & Compiler Lokal** | [`05-practice-hub.md`](./05-practice-hub.md) |
| **Ingin memasang Agen AI Eksternal (ACP) & membuat Custom Skills** | [`06-ai-system-and-acp-mcp.md`](./06-ai-system-and-acp-mcp.md) |
| **Ingin berkontribusi pada arsitektur Electron, IPC, & Keamanan** | [`01-architecture-and-shell.md`](./01-architecture-and-shell.md) → [`../AGENTS.md`](../AGENTS.md) |

---

## Peta Dokumen Teknis

| # | Dokumen | Ringkasan Fitur & Konsep | Modul Sumber Utama |
| :-: | :--- | :--- | :--- |
| **01** | [**Arsitektur Electron, Multi-Window, IPC, & Keamanan**](./01-architecture-and-shell.md) | Pemisahan Main/Preload/Renderer, state machine Settings Window, 7 namespace `window.api`, otorisasi workspace, `pathGuard`, `atomicFile`, Hotkeys, & Electron Fuses | `src/main/index.js`, `src/main/ipc/*`, `src/preload/index.js`, `src/main/utils/pathGuard.js`, `src/main/utils/atomicFile.js`, `App.svelte`, `SettingsWindow.svelte` |
| **02** | [**Workspace, File Tree, & Graf Pemahaman (`d3-force`)**](./02-workspace-and-knowledge-graph.md) | Struktur workspace bebas, CRUD File Tree aman symlink, Unified Tabs & Responsive Dock, **Graf Pemahaman** berbasis node Roadmap, pertumbuhan progres, filter rekursif, & klaster PCA | `src/main/fileService.js`, `WorkspaceGraphView.svelte`, `src/renderer/src/lib/graph/*`, `UnderstandingGraphNodeCard.svelte`, `GraphFilterPopover.svelte` |
| **03** | [**Catatan Markdown, Editor Multi-Mode, & Pipeline Rendering**](./03-notes-and-markdown-pipeline.md) | CRUD catatan aman LaTeX, Editor Visual/Source/Raw/Read, Properti Frontmatter, Wikilinks 6-tingkat, Embeds lokal, Footnotes, KaTeX, & Mermaid (`pele`) | `src/main/noteService.js`, `src/main/utils/noteLinkResolver.js`, `src/main/utils/assetService.js`, `NoteWysiwygEditor.svelte`, `src/renderer/src/lib/markdown/*` |
| **04** | [**Field, Perpustakaan, & Roadmap Kurikulum DAG**](./04-fields-and-roadmap.md) | Alur Sumber Belajar → Probing → Roadmap, validasi ≥ 50 node, skema DAG v4, layout Sugiyama dua tingkat, kalkulasi progres, & kanvas Svelte Flow | `src/main/fieldService.js`, `src/main/roadmapService.js`, `src/main/roadmap/*`, `src/main/ai/roadmapPlanUtils.js`, `FieldRoadmapView.svelte`, `RoadmapEditorInspector.svelte` |
| **05** | [**Practice Hub: Latihan Soal & Latihan Coding**](./05-practice-hub.md) | Skala kesulitan 1–10 (AI cap 1–5), skema JSON v1, `sub_questions` rekursif, evaluator matematika AST, Monaco Editor, Debugging 2-tahap, & sandbox runner 8 bahasa | `src/main/practiceService.js`, `src/main/practice/*`, `src/main/utils/mathEvaluator.js`, `MonacoEditor.svelte`, `src/renderer/src/lib/components/practice/*` |
| **06** | [**Sistem AI: External ACP Agents, MCP Bridge, Skills, & CLI Tools**](./06-ai-system-and-acp-mcp.md) | External ACP Agents over stdio JSON-RPC, Localhost Streamable HTTP MCP Bridge, `SKILL.md` (`pseudocode`, `learn`, `create-soal`), 7 AI Tools, Jurnal Rollback, & deteksi CLI Tools | `src/main/aiChatService.js`, `src/main/ai/*`, `src/main/acpService.js`, `src/main/acp/*`, `src/main/acpMcpBridge.js`, `src/main/cliToolService.js`, `AiFieldCreationChat.svelte` |

---

## Arsitektur Sistem Menyeluruh

Diagram berikut memetakan aliran data dan batas kepercayaan (*trust boundary*) antar proses di Silicon:

```mermaid
flowchart TB
  subgraph Renderer["Renderer Process (Svelte 5 Runes + Tailwind | sandbox: true, nodeIntegration: false)"]
    MainWin["Main Window (App.svelte -> WorkspaceGraphView.svelte)"]
    SettingsWin["Settings Window (SettingsWindow.svelte?window=settings)"]
  end

  subgraph Preload["Preload Bridge (src/preload/index.js | contextIsolation: true)"]
    Bridge["window.api: window | system | settings | workspace | practice | ai | acp"]
  end

  subgraph Main["Electron Main Process (src/main/)"]
    subgraph Routers["IPC Routers (src/main/ipc/)"]
      WinMgr["windowManager + workspaceState (Otoritas workspacePath)"]
      IpcHandlers["workspaceIpc | settingsIpc | practiceIpc | aiAcpIpc"]
    end
    subgraph Services["Domain Services"]
      CoreSvc["fileService | noteService | settingsService | cliToolService"]
      LearnSvc["fieldService | roadmapService | practiceService"]
      AiSvc["aiChatService | acpService | acpMcpBridge"]
    end
    subgraph Guards["Security & Persistence Utilities (src/main/utils/)"]
      PathAtomic["pathGuard + atomicFile + turnRollbackJournal"]
      CryptoSec["safeStorage + acpSecurity + mathEvaluator + codingSandbox"]
    end
  end

  subgraph LocalDisk["Penyimpanan Lokal"]
    UserData["userData (app-settings.json, window-state.json, acp/)"]
    Workspace["Workspace Dir (Catatan .md & Aset + hidden .silicon/)"]
  end

  subgraph External["Proses Anak Eksternal"]
    AcpAgent["External ACP Agents (stdio JSON-RPC 2.0)"]
    Toolchains["Local Compilers & Runtimes (Python, Node, C/C++, Go, Java, Rust)"]
  end

  MainWin --> Bridge
  SettingsWin --> Bridge
  Bridge --> WinMgr
  WinMgr --> IpcHandlers
  IpcHandlers --> CoreSvc
  IpcHandlers --> LearnSvc
  IpcHandlers --> AiSvc
  CoreSvc --> PathAtomic
  LearnSvc --> PathAtomic
  LearnSvc --> CryptoSec
  AiSvc --> PathAtomic
  AiSvc --> CryptoSec
  PathAtomic --> UserData
  PathAtomic --> Workspace
  AiSvc <-->|"JSON-RPC stdio + HTTP MCP 127.0.0.1"| AcpAgent
  LearnSvc -->|"shell: false + allowlist env"| Toolchains
  CoreSvc -->|"probe versi (timeout 3s)"| Toolchains
```

---

## Status Cakupan Fitur vs Ekspansi Inkremental

### Fitur Aktif (Terdokumentasi di `01`–`06`)
- **Desktop Shell & Keamanan:** Multi-window frameless, otorisasi workspace tunggal di Main Process, path guard NTFS/Windows, atomic write + per-file mutex, serta Electron Fuses.
- **Workspace & Graf Pemahaman:** Workspace lokal bebas-struktur, File Tree aman symlink, Unified Tabs, persistensi sesi, dan Graf Pemahaman (`d3-force`) berbasis node Roadmap dengan pertumbuhan radius progres, filter rekursif, serta elips klaster PCA.
- **Pencatatan Markdown:** Editor 4-mode (**Visual / Source / Raw / Read**), Properti Frontmatter kolapsibel, Wikilinks 6-tingkat, Embeds lokal/eksternal, Footnotes, KaTeX, dan Mermaid (`pele`).
- **Kurikulum & Progres:** Field, Perpustakaan, Probing awal, dan Roadmap DAG (`@xyflow/svelte`) ≥ 50 node dengan Mode Baca & Edit.
- **Practice Hub:** Latihan Soal JSON v1 (`sub_questions` rekursif, 4 tipe jawaban, AST math evaluator) dan Latihan Coding (Implementasi + Debugging 2-tahap, Monaco Editor, runner 8 bahasa terisolasi).
- **AI Berbasis ACP & MCP:** External ACP Agents dari Registry, Localhost Streamable HTTP MCP Bridge, sistem `SKILL.md` (`pseudocode`, `learn`, `create-soal` + kustom), Jurnal Rollback Transaksional, serta deteksi CLI Tools lokal.

### Dokumen Ekspansi Berikutnya (Mengacu `app-spec.md`)
Saat fitur pada Roadmap Pengembangan diimplementasikan, dokumentasi akan diperluas secara bernomor mulai dari `07`:
- `07-document-extraction.md` — Ekstraksi dokumen referensi (PDF/slide/buku) menjadi kumpulan berkas Markdown.
- `08-unix-cli-and-git-tree.md` — Latihan Unix CLI (lokal / WSL / SSH) dan visualisasi *Git Commit Tree*.
- `09-project-based-learning.md` — Rekomendasi & bimbingan proyek perangkat lunak, tautan direktori luar, dan sinkronisasi progres ke node Roadmap.
- `10-workspace-templates.md` — Template Workspace berbasis jalur karir *Software Engineering*.
- `11-architecture-design-system.md` — Simulasi arsitektur sistem & monitoring untuk studi kasus.
- `12-custom-themes-and-visualizations.md` — Tema kustom (CSS/JSON) dan integrasi `plotly.js`.

---

## Konvensi Pemeliharaan Dokumentasi

1. **Docs-as-Code:** Setiap perubahan besar pada skema JSON, channel IPC, alur keamanan, atau arsitektur modul wajib disertai pembaruan pada dokumen terkait di folder ini.
2. **Dapat Diverifikasi:** Cantumkan path file sumber aktual, versi skema, kontrak IPC, dan diagram alur yang mencerminkan perilaku kode saat ini.
3. **Ramah Pengguna & Transparan:** Jelaskan *apa manfaatnya bagi pengguna* terlebih dahulu sebelum masuk ke detail implementasi, serta jaga konsistensi dengan [`../AGENTS.md`](../AGENTS.md) dan [`.rules/`](../.rules/).
