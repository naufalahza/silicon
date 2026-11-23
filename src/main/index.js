import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join, basename, relative, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import {
  getSystemFontList,
  readAppSettings,
  loadAllSettings,
  saveAllSettings,
  setActiveAcpAgentId,
  saveProviderCredential,
  testLocalProviderConnection,
  saveWorkspaceSkill,
  toggleWorkspaceSkill,
  deleteWorkspaceSkill
} from './settingsService.js'
import {
  createTopicCreationThread,
  getOrCreateTopicThread,
  readThread,
  sendChatMessage,
  answerPendingQuestion,
  confirmAndLinkTopicFromThread,
  detectAvailableModels
} from './aiChatService.js'
import {
  fetchAcpRegistry,
  listInstalledAcpAgents,
  installAcpAgent,
  cancelAcpInstall,
  uninstallAcpAgent,
  setAcpAgentEnabled,
  saveAcpAgentEnv,
  testAcpAgentConnection,
  authenticateAcpAgent,
  cancelAcpAuthentication,
  logoutAcpAgent,
  resolveAcpPermission,
  cancelActiveAcpTurn,
  disposeAllAcpClients
} from './acpService.js'
import {
  loadAllWorkspaceRoadmaps,
  saveWorkspaceFieldRoadmap,
  importFilesToFieldSources
} from './roadmapService.js'

let mainWindow = null
let settingsWindow = null
let activeWorkspaceContext = { path: null, name: null }

const CAREER_TEMPLATES = {
  'backend-engineer': {
    id: 'backend-engineer',
    name: 'Backend Engineer',
    fields: [
      'Arsitektur & Desain Perangkat Lunak',
      'Sistem Basis Data',
      'Jaringan Komputer',
      'Keamanan Web',
      'Bahasa Pemrograman Go'
    ]
  },
  devops: {
    id: 'devops',
    name: 'DevOps',
    fields: [
      'Sistem Operasi',
      'Jaringan Komputer',
      'Arsitektur & Desain Perangkat Lunak',
      'Keamanan Web'
    ]
  },
  'quantitative-developer': {
    id: 'quantitative-developer',
    name: 'Quantitative Developer',
    fields: [
      'Kalkulus Variabel Tunggal',
      'Matematika Diskrit',
      'Struktur Data dan Algoritma',
      'Desain dan Analisis Algoritma',
      'Bahasa Pemrograman C++'
    ]
  },
  'ai-engineer': {
    id: 'ai-engineer',
    name: 'AI Engineer',
    fields: [
      'Kecerdasan Buatan dalam Pengembangan Perangkat Lunak',
      'Kalkulus Variabel Tunggal',
      'Matematika Diskrit',
      'Bahasa Pemrograman Python'
    ]
  },
  'game-developer': {
    id: 'game-developer',
    name: 'Game Developer',
    fields: [
      'Pemrograman Berorientasi Objek',
      'Struktur Data dan Algoritma',
      'Organisasi dan Arsitektur Komputer',
      'Bahasa Pemrograman C++'
    ]
  }
}

/**
 * Definisi node catatan awal per Field agar setiap Field memiliki klaster graf
 * yang terhubung secara bermakna di dalam direktori notes/<Field>/.
 */
const FIELD_STARTER_GRAPH = {
  'Organisasi dan Arsitektur Komputer': [
    {
      title: 'MIPS',
      mastery: 'MAHIR',
      links: ['ISA & Assembly', 'Mikroarsitektur & Datapath', 'Pipelining 5-Tahap'],
      summary:
        'Arsitektur set instruksi RISC klasik dengan format instruksi R-type, I-type, dan J-type serta 32 register serbaguna.'
    },
    {
      title: 'ISA & Assembly',
      mastery: 'MAHIR',
      links: ['MIPS'],
      summary:
        'Jembatan antara perangkat lunak dan perangkat keras: perbandingan CISC vs RISC, addressing modes, dan calling convention.'
    },
    {
      title: 'Pipelining 5-Tahap',
      mastery: 'MENENGAH',
      links: ['MIPS'],
      summary:
        'Tahapan Fetch, Decode, Execute, Memory, dan Write-Back beserta penanganan data hazard dan branch prediction.'
    },
    {
      title: 'Mikroarsitektur & Datapath',
      mastery: 'MAHIR',
      links: ['MIPS', 'ALU & Logika Digital'],
      summary:
        'Perancangan jalur data single-cycle dan multi-cycle yang menghubungkan Register File, ALU, dan Control Unit.'
    },
    {
      title: 'ALU & Logika Digital',
      mastery: 'MAHIR',
      links: ['Mikroarsitektur & Datapath'],
      summary:
        'Rangkaian kombinasional dan sekuensial, gerbang logika dasar, multiplexer, dan unit aritmetika-logika.'
    }
  ],
  'Arsitektur & Desain Perangkat Lunak': [
    {
      title: 'Clean Architecture',
      mastery: 'MAHIR',
      links: ['Prinsip SOLID', 'Domain-Driven Design', 'Microservices & Event-Driven'],
      summary:
        'Pemisahan lapisan domain bisnis dari detail infrastruktur dan framework agar sistem mudah diuji.'
    },
    {
      title: 'Prinsip SOLID',
      mastery: 'MAHIR',
      links: ['Clean Architecture'],
      summary:
        'Lima prinsip perancangan berorientasi objek untuk menjaga kohesi tinggi dan kopling rendah.'
    },
    {
      title: 'Domain-Driven Design',
      mastery: 'MENENGAH',
      links: ['Clean Architecture'],
      summary:
        'Pemodelan perangkat lunak berbasis Bounded Context, Aggregate Root, Entity, dan Value Object.'
    },
    {
      title: 'Microservices & Event-Driven',
      mastery: 'PEMULA',
      links: ['Clean Architecture'],
      summary:
        'Komunikasi asinkron antar-layanan menggunakan message broker, pola Saga, dan eventual consistency.'
    }
  ],
  'Sistem Basis Data': [
    {
      title: 'Indeks B-Tree & LSM-Tree',
      mastery: 'MAHIR',
      links: ['Transaksi ACID & MVCC', 'Optimasi Query & Execution Plan'],
      summary:
        'Struktur data penyimpanan internal mesin basis data untuk mempercepat pencarian dan penulisan disk.'
    },
    {
      title: 'Transaksi ACID & MVCC',
      mastery: 'MAHIR',
      links: ['Indeks B-Tree & LSM-Tree', 'Replikasi & Sharding'],
      summary:
        'Isolasi konkurensi menggunakan Multi-Version Concurrency Control dan Write-Ahead Logging (WAL).'
    },
    {
      title: 'Optimasi Query & Execution Plan',
      mastery: 'MENENGAH',
      links: ['Indeks B-Tree & LSM-Tree'],
      summary:
        'Analisis cost-based optimizer, pembacaan EXPLAIN ANALYZE, dan pemilihan strategi join.'
    },
    {
      title: 'Replikasi & Sharding',
      mastery: 'PEMULA',
      links: ['Transaksi ACID & MVCC'],
      summary:
        'Distribusi data horizontal, konsistensi leader-follower, dan teorema CAP pada basis data terdistribusi.'
    }
  ],
  'Jaringan Komputer': [
    {
      title: 'TCP/IP & Congestion Control',
      mastery: 'MAHIR',
      links: ['HTTP/2, HTTP/3 & QUIC', 'DNS & Routing BGP'],
      summary:
        'Three-way handshake, sliding window, flow control, dan algoritma pengendalian kemacetan jaringan.'
    },
    {
      title: 'HTTP/2, HTTP/3 & QUIC',
      mastery: 'MENENGAH',
      links: ['TCP/IP & Congestion Control', 'TLS 1.3 & Kriptografi Transpor'],
      summary:
        'Multiplexing stream di atas protokol TCP dan evolusi transpor berbasis UDP dengan latensi rendah.'
    },
    {
      title: 'DNS & Routing BGP',
      mastery: 'MAHIR',
      links: ['TCP/IP & Congestion Control'],
      summary:
        'Resolusi nama domain hierarkis, caching TTL, serta pertukaran rute antar Autonomous System.'
    },
    {
      title: 'TLS 1.3 & Kriptografi Transpor',
      mastery: 'MENENGAH',
      links: ['HTTP/2, HTTP/3 & QUIC'],
      summary:
        'Pertukaran kunci Diffie-Hellman kurva eliptik, verifikasi sertifikat X.509, dan enkripsi simetris AEAD.'
    }
  ],
  'Keamanan Web': [
    {
      title: 'OAuth 2.1, OIDC & JWT',
      mastery: 'MAHIR',
      links: ['Mitigasi XSS & CSRF', 'SQL Injection & Parameterized Query'],
      summary:
        'Arsitektur autentikasi dan otorisasi modern menggunakan alur PKCE, token sesi, dan tanda tangan kriptografis.'
    },
    {
      title: 'Mitigasi XSS & CSRF',
      mastery: 'MAHIR',
      links: ['OAuth 2.1, OIDC & JWT'],
      summary:
        'Perlindungan sisi klien melalui Content Security Policy (CSP), sanitasi DOM, dan atribut cookie SameSite.'
    },
    {
      title: 'SQL Injection & Parameterized Query',
      mastery: 'MAHIR',
      links: ['OAuth 2.1, OIDC & JWT'],
      summary:
        'Pemisahan struktur perintah query dari payload data input pengguna menggunakan prepared statements.'
    }
  ],
  'Bahasa Pemrograman Go': [
    {
      title: 'Goroutine & GMP Scheduler',
      mastery: 'MAHIR',
      links: ['Channel & Pola Konkurensi', 'Manajemen Memori & Escape Analysis'],
      summary:
        'Penjadwalan kooperatif M:N runtime Go yang memetakan ribuan goroutine ringan ke thread OS.'
    },
    {
      title: 'Channel & Pola Konkurensi',
      mastery: 'MAHIR',
      links: ['Goroutine & GMP Scheduler'],
      summary:
        'Sinkronisasi komunikasi antar-goroutine menggunakan buffered/unbuffered channel, select, dan context cancellation.'
    },
    {
      title: 'Manajemen Memori & Escape Analysis',
      mastery: 'MENENGAH',
      links: ['Goroutine & GMP Scheduler'],
      summary:
        'Alokasi stack vs heap oleh compiler Go serta cara kerja concurrent tri-color mark-and-sweep GC.'
    }
  ],
  'Sistem Operasi': [
    {
      title: 'Penjadwalan Proses & Thread',
      mastery: 'MAHIR',
      links: ['Virtual Memory & Page Table', 'Sinkronisasi Mutex & Semaphore'],
      summary:
        'Context switching, Completely Fair Scheduler (CFS), dan isolasi ruang alamat proses di kernel.'
    },
    {
      title: 'Virtual Memory & Page Table',
      mastery: 'MENENGAH',
      links: ['Penjadwalan Proses & Thread', 'Sistem File & I/O Asinkron (epoll/io_uring)'],
      summary:
        'Translasi alamat virtual ke fisik, penanganan page fault, copy-on-write, dan pemetaan memori mmap.'
    },
    {
      title: 'Sinkronisasi Mutex & Semaphore',
      mastery: 'MAHIR',
      links: ['Penjadwalan Proses & Thread'],
      summary:
        'Pencegahan race condition dan deadlock menggunakan futex, spinlock, dan operasi atomik perangkat keras.'
    },
    {
      title: 'Sistem File & I/O Asinkron (epoll/io_uring)',
      mastery: 'PEMULA',
      links: ['Virtual Memory & Page Table'],
      summary:
        'Arsitektur VFS, inode, page cache, dan antarmuka I/O non-blocking berkinerja tinggi di Linux.'
    }
  ],
  'Kalkulus Variabel Tunggal': [
    {
      title: 'Limit & Kontinuitas Fungsi',
      mastery: 'MAHIR',
      links: ['Turunan & Optimasi Gradien', 'Integral & Teorema Dasar Kalkulus'],
      summary:
        'Definisi formal epsilon-delta, analisis perilaku asimtotik, dan kekontinuitas fungsi bernilai riil.'
    },
    {
      title: 'Turunan & Optimasi Gradien',
      mastery: 'MAHIR',
      links: ['Limit & Kontinuitas Fungsi', 'Deret Taylor & Aproksimasi Numerik'],
      summary:
        'Laju perubahan sesaat, aturan rantai (chain rule), dan pencarian titik ekstrem pada fungsi objektif.'
    },
    {
      title: 'Integral & Teorema Dasar Kalkulus',
      mastery: 'MENENGAH',
      links: ['Limit & Kontinuitas Fungsi'],
      summary:
        'Jumlah Riemann, hubungan balik antara diferensiasi dan integrasi, serta metode integrasi numerik.'
    },
    {
      title: 'Deret Taylor & Aproksimasi Numerik',
      mastery: 'MENENGAH',
      links: ['Turunan & Optimasi Gradien'],
      summary:
        'Representasi fungsi analitik sebagai polinomial pangkat dan estimasi galat pemotongan (truncation error).'
    }
  ],
  'Matematika Diskrit': [
    {
      title: 'Teori Graf & Lintasan',
      mastery: 'MAHIR',
      links: ['Logika Proposisional & Pembuktian', 'Kombinatorika & Rekurensi'],
      summary:
        'Representasi matriks/daftar ketetanggaan, graf berarah/tak berarah, pohon rentang, dan pewarnaan graf.'
    },
    {
      title: 'Logika Proposisional & Pembuktian',
      mastery: 'MAHIR',
      links: ['Teori Graf & Lintasan'],
      summary:
        'Aljabar Boole, kuantor predikat, induksi matematika kuat, dan pembuktian melalui kontradiksi.'
    },
    {
      title: 'Kombinatorika & Rekurensi',
      mastery: 'MENENGAH',
      links: ['Teori Graf & Lintasan'],
      summary:
        'Prinsip inklusi-eksklusi, fungsi pembangkit, dan penyelesaian relasi rekurensi algoritma.'
    }
  ],
  'Struktur Data dan Algoritma': [
    {
      title: 'Hash Table & Resolusi Kolisi',
      mastery: 'MAHIR',
      links: ['Pohon Seimbang (AVL & Red-Black)', 'Graf: BFS, DFS & Dijkstra'],
      summary:
        'Fungsi hash universal, open addressing (Robin Hood hashing), separate chaining, dan faktor muat.'
    },
    {
      title: 'Pohon Seimbang (AVL & Red-Black)',
      mastery: 'MENENGAH',
      links: ['Hash Table & Resolusi Kolisi', 'Priority Queue & Binary Heap'],
      summary:
        'Rotasi pohon pencarian biner untuk menjamin kompleksitas waktu O(log n) pada operasi baca dan tulis.'
    },
    {
      title: 'Graf: BFS, DFS & Dijkstra',
      mastery: 'MAHIR',
      links: ['Hash Table & Resolusi Kolisi'],
      summary:
        'Penelusuran graf sistematis, pengurutan topologis (topological sort), dan pencarian jalur terpendek.'
    },
    {
      title: 'Priority Queue & Binary Heap',
      mastery: 'MAHIR',
      links: ['Pohon Seimbang (AVL & Red-Black)'],
      summary:
        'Representasi array pohon biner lengkap untuk penjadwalan tugas dan algoritma graf rakus.'
    }
  ],
  'Desain dan Analisis Algoritma': [
    {
      title: 'Dynamic Programming & Memoization',
      mastery: 'MAHIR',
      links: ['Divide and Conquer & Master Theorem', 'Algoritma Greedy & Matroid'],
      summary:
        'Substruktur optimal dan submasalah tumpang tindih untuk optimasi kombinatorial berkinerja tinggi.'
    },
    {
      title: 'Divide and Conquer & Master Theorem',
      mastery: 'MAHIR',
      links: ['Dynamic Programming & Memoization'],
      summary:
        'Pemecahan masalah rekursif dan analisis batas asimtotik ketat T(n) = aT(n/b) + f(n).'
    },
    {
      title: 'Algoritma Greedy & Matroid',
      mastery: 'MENENGAH',
      links: ['Dynamic Programming & Memoization'],
      summary:
        'Pembuktian sifat pilihan rakus (greedy choice property) pada pengkodean Huffman dan Minimum Spanning Tree.'
    }
  ],
  'Bahasa Pemrograman C++': [
    {
      title: 'RAII & Smart Pointers',
      mastery: 'MAHIR',
      links: ['Move Semantics & Rvalue Reference', 'Template Metaprogramming & Constexpr'],
      summary:
        'Manajemen siklus hidup sumber daya deterministik menggunakan std::unique_ptr dan std::shared_ptr.'
    },
    {
      title: 'Move Semantics & Rvalue Reference',
      mastery: 'MENENGAH',
      links: ['RAII & Smart Pointers'],
      summary:
        'Transfer kepemilikan memori tanpa penyalinan mahal (zero-copy) menggunakan std::move dan perfect forwarding.'
    },
    {
      title: 'Template Metaprogramming & Constexpr',
      mastery: 'PEMULA',
      links: ['RAII & Smart Pointers'],
      summary:
        'Komputasi saat kompilasi (compile-time evaluation), Concepts C++20, dan polimorfisme statis Zero-Overhead.'
    }
  ],
  'Kecerdasan Buatan dalam Pengembangan Perangkat Lunak': [
    {
      title: 'Arsitektur Transformer & Attention',
      mastery: 'MAHIR',
      links: ['RAG & Vector Embeddings', 'Orkestrasi AI Agent & Tool Calling'],
      summary:
        'Mekanisme Scaled Dot-Product Self-Attention, positional encoding, dan inferensi autoregresif token.'
    },
    {
      title: 'RAG & Vector Embeddings',
      mastery: 'MAHIR',
      links: ['Arsitektur Transformer & Attention'],
      summary:
        'Pencarian kemiripan semantik di ruang vektor berdimensi tinggi untuk memperkaya konteks model bahasa.'
    },
    {
      title: 'Orkestrasi AI Agent & Tool Calling',
      mastery: 'MENENGAH',
      links: ['Arsitektur Transformer & Attention'],
      summary:
        'Siklus penalaran ReAct, eksekusi fungsi terstruktur, dan evaluasi keandalan agen otonom.'
    }
  ],
  'Bahasa Pemrograman Python': [
    {
      title: 'Model Data Python & Dunder Methods',
      mastery: 'MAHIR',
      links: ['Asyncio & Event Loop', 'Manajemen Memori, GIL & C Extensions'],
      summary:
        'Protokol objek internal Python, iterator, generator, descriptor, dan context manager.'
    },
    {
      title: 'Asyncio & Event Loop',
      mastery: 'MENENGAH',
      links: ['Model Data Python & Dunder Methods'],
      summary:
        'Konkurensi kooperatif berbasis coroutine async/await untuk layanan I/O-bound berkapasitas tinggi.'
    },
    {
      title: 'Manajemen Memori, GIL & C Extensions',
      mastery: 'MENENGAH',
      links: ['Model Data Python & Dunder Methods'],
      summary:
        'Reference counting, pendeteksi siklus sampah, Global Interpreter Lock, dan vektorisasi NumPy/Cython.'
    }
  ],
  'Pemrograman Berorientasi Objek': [
    {
      title: 'Polimorfisme & Virtual Method Table (vtable)',
      mastery: 'MAHIR',
      links: ['Enkapsulasi & Invarian Kelas', 'Komposisi vs Pewarisan (Composition over Inheritance)'],
      summary:
        'Mekanisme dynamic dispatch tingkat memori saat memanggil metode virtual pada hierarki kelas.'
    },
    {
      title: 'Enkapsulasi & Invarian Kelas',
      mastery: 'MAHIR',
      links: ['Polimorfisme & Virtual Method Table (vtable)'],
      summary:
        'Penyembunyian representasi state internal untuk menjaga konsistensi objek sepanjang siklus hidupnya.'
    },
    {
      title: 'Komposisi vs Pewarisan (Composition over Inheritance)',
      mastery: 'MAHIR',
      links: ['Polimorfisme & Virtual Method Table (vtable)'],
      summary:
        'Perancangan sistem modular berbasis antarmuka (interface) dan delegasi komponen untuk mencegah fragile base class.'
    }
  ]
}

function getRecentWorkspacesFilePath() {
  return join(app.getPath('userData'), 'recent-workspaces.json')
}

async function readRecentWorkspaces() {
  const filePath = getRecentWorkspacesFilePath()
  try {
    if (!existsSync(filePath)) {
      return []
    }
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item) => !item.isSample && item.path && !item.path.toLowerCase().includes('path\\to\\workspace')
      )
    }
    return []
  } catch {
    return []
  }
}

async function saveRecentWorkspace(workspaceEntry) {
  const list = await readRecentWorkspaces()
  const filtered = list.filter(
    (item) => item.path.toLowerCase() !== workspaceEntry.path.toLowerCase()
  )
  const updated = [
    {
      ...workspaceEntry,
      lastOpened: new Date().toISOString()
    },
    ...filtered
  ]
  const filePath = getRecentWorkspacesFilePath()
  await fs.writeFile(filePath, JSON.stringify(updated, null, 2), 'utf-8')
  return updated
}

function sanitizeFileName(rawName) {
  return rawName.replace(/[<>:"/\\|?*]/g, '-').trim()
}

function buildStarterNodesForField(fieldName) {
  if (FIELD_STARTER_GRAPH[fieldName]) {
    return FIELD_STARTER_GRAPH[fieldName]
  }
  return [
    {
      title: `Konsep Inti ${fieldName}`,
      mastery: 'MAHIR',
      links: [`Arsitektur & Pola ${fieldName}`, `Implementasi ${fieldName} di SE`],
      summary: `Fondasi teoretis dan prinsip utama dalam bidang ${fieldName} serta keterkaitannya dengan rekayasa perangkat lunak.`
    },
    {
      title: `Arsitektur & Pola ${fieldName}`,
      mastery: 'MENENGAH',
      links: [`Konsep Inti ${fieldName}`],
      summary: `Struktur sistem, abstraksi utama, dan pola desain yang digunakan pada ${fieldName}.`
    },
    {
      title: `Implementasi ${fieldName} di SE`,
      mastery: 'PEMULA',
      links: [`Konsep Inti ${fieldName}`, `Optimasi & Evaluasi ${fieldName}`],
      summary: `Penerapan praktis ${fieldName} dalam pengembangan sistem perangkat lunak skala produksi.`
    },
    {
      title: `Optimasi & Evaluasi ${fieldName}`,
      mastery: 'BELUM DIUJI',
      links: [`Implementasi ${fieldName} di SE`],
      summary: `Pengukuran performa, analisis bottleneck, dan pengujian keandalan pada ${fieldName}.`
    }
  ]
}

function serializeNoteMarkdown({ title, field, mastery = 'MAHIR', links = [], summary = '' }) {
  const tagsYaml = field ? `  - ${field}\n` : '  - Umum\n'
  const linksYaml =
    Array.isArray(links) && links.length > 0
      ? `links:\n${links.map((l) => `  - "${l}"`).join('\n')}\n`
      : ''
  const wikilinksLine =
    Array.isArray(links) && links.length > 0
      ? `\n**Koneksi Konsep:** ${links.map((l) => `[[${l}]]`).join(' · ')}\n`
      : ''

  return `---\ntitle: "${title}"\ntags:\n${tagsYaml}mastery: ${mastery}\n${linksYaml}---\n\n# ${title}\n\n${summary || 'Catatan ringkasan pembelajaran dan eksplorasi konsep.'}\n${wikilinksLine}`
}

async function seedFieldStarterNotes(workspacePath, fieldName) {
  const fieldDir = join(workspacePath, 'notes', fieldName)
  await fs.mkdir(fieldDir, { recursive: true })

  let existingEntries = []
  try {
    existingEntries = await fs.readdir(fieldDir)
  } catch {
    existingEntries = []
  }

  const hasMdFiles = existingEntries.some((entry) => entry.toLowerCase().endsWith('.md'))
  if (hasMdFiles) {
    return
  }

  const starterNodes = buildStarterNodesForField(fieldName)
  for (const node of starterNodes) {
    const fileName = `${sanitizeFileName(node.title)}.md`
    const filePath = join(fieldDir, fileName)
    if (!existsSync(filePath)) {
      const content = serializeNoteMarkdown({
        title: node.title,
        field: fieldName,
        mastery: node.mastery,
        links: node.links,
        summary: node.summary
      })
      await fs.writeFile(filePath, content, 'utf-8')
    }
  }
}

async function countMarkdownFilesRecursive(dirPath) {
  if (!existsSync(dirPath)) return 0
  let count = 0
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      count += await countMarkdownFilesRecursive(full)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      count += 1
    }
  }
  return count
}

/**
 * Menginisialisasi struktur direktori standar Workspace sesuai notebook-app/syntax.md (FR-02-01)
 */
async function scaffoldWorkspaceStructure(workspacePath, options = {}) {
  const { name = basename(workspacePath), templateId = null, description = '' } = options
  const templateInfo = templateId ? CAREER_TEMPLATES[templateId] || null : null

  // Workspace baru cukup diinisialisasi dengan direktori .app saja (data kosong)
  const directories = [
    join(workspacePath, '.app'),
    join(workspacePath, '.app', 'ai', 'skills', 'pseudocode'),
    join(workspacePath, '.app', 'ai', 'skills', 'interactive-design'),
    join(workspacePath, '.app', 'ai', 'agents')
  ]

  for (const dir of directories) {
    await fs.mkdir(dir, { recursive: true })
  }

  // .app/settings.json
  const settingsPath = join(workspacePath, '.app', 'settings.json')
  let settings = null
  if (existsSync(settingsPath)) {
    try {
      const raw = await fs.readFile(settingsPath, 'utf-8')
      settings = JSON.parse(raw)
    } catch {
      settings = null
    }
  }

  if (!settings) {
    const initialFields = templateInfo ? templateInfo.fields : []

    settings = {
      workspaceName: name,
      description: description || '',
      careerTemplate: templateInfo ? templateInfo.id : null,
      careerTemplateName: templateInfo ? templateInfo.name : null,
      createdAt: new Date().toISOString(),
      appearance: {
        theme: 'atom-one-dark',
        fontSans: 'Roboto',
        fontMono: 'Cascadia Code'
      },
      aiDefaults: {
        model: 'Gemini 3.8 Flash',
        thinkingLevel: 'Medium'
      },
      fields: initialFields
    }
    await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf-8')
  }

  // .app/ai/skills/
  const pseudocodeSkillPath = join(workspacePath, '.app', 'ai', 'skills', 'pseudocode', 'SKILL.md')
  if (!existsSync(pseudocodeSkillPath)) {
    await fs.writeFile(
      pseudocodeSkillPath,
      `---\nname: pseudocode\ndescription: Menyusun pseudocode terstruktur untuk melatih logika algoritma pelajar tanpa membocorkan kode solusi akhir.\n---\n\n# Pseudocode Skill\nGunakan notasi algoritmik standar saat membantu pelajar merancang solusi.\n`,
      'utf-8'
    )
  }

  const interactiveDesignSkillPath = join(
    workspacePath,
    '.app',
    'ai',
    'skills',
    'interactive-design',
    'SKILL.md'
  )
  if (!existsSync(interactiveDesignSkillPath)) {
    await fs.writeFile(
      interactiveDesignSkillPath,
      `---\nname: interactive-design\ndescription: Merancang simulasi interaktif, grafik Plotly, dan visualisasi konsep teknik.\n---\n\n# Interactive Design Skill\nBantu pelajar memahami konsep abstrak melalui visualisasi data dan persamaan.\n`,
      'utf-8'
    )
  }

  // .app/ai/agents/
  const agents = [
    {
      file: 'TEACHING_AGENT.md',
      content: `# Teaching Agent\nBertugas menyusun kurikulum/silabus setara pendidikan perguruan tinggi, mengaitkan bidang ilmu dengan Software Engineering, melakukan probing awal (5-10 soal dasar), serta memandu discovery learning dan project-based learning.\n`
    },
    {
      file: 'RESEARCH_AGENT.md',
      content: `# Research Agent\nBertugas meneliti setiap topik/materi secara mendalam, mencari referensi eksternal yang kredibel, serta memastikan kebenaran konten.\n`
    },
    {
      file: 'CODING_AGENT.md',
      content: `# Coding Agent\nBertugas merancang soal latihan coding beserta test case, mengeksekusi script terminal secara terisolasi, membuat simulasi Streamlit, serta memberikan code review pada Project.\n`
    },
    {
      file: 'EVALUATION_AGENT.md',
      content: `# Evaluation Agent\nBertugas membuat soal latihan berformat ~~~question dari catatan, memeriksa jawaban secara akurat, menilai sesi Blurting, dan memperbarui performa pelajar.\n`
    }
  ]

  for (const agent of agents) {
    const agentPath = join(workspacePath, '.app', 'ai', 'agents', agent.file)
    if (!existsSync(agentPath)) {
      await fs.writeFile(agentPath, agent.content, 'utf-8')
    }
  }



  return {
    name: settings.workspaceName || name,
    path: workspacePath,
    description: settings.description || description || '',
    template: settings.careerTemplate || (templateInfo ? templateInfo.id : null),
    templateName: settings.careerTemplateName || (templateInfo ? templateInfo.name : null)
  }
}

/**
 * Membaca pohon direktori Workspace dengan menyembunyikan folder .app/ (FR-02-02 & Rule 01)
 */
async function readWorkspaceFileTree(workspacePath, currentDir = workspacePath) {
  if (!existsSync(currentDir)) return []
  const entries = await fs.readdir(currentDir, { withFileTypes: true })

  // Sembunyikan .app dan file tersembunyi sistem
  const visibleEntries = entries.filter(
    (entry) => entry.name !== '.app' && !entry.name.startsWith('.DS_Store')
  )

  visibleEntries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1
    if (!a.isDirectory() && b.isDirectory()) return 1
    return a.name.localeCompare(b.name, 'id')
  })

  const nodes = []
  for (const entry of visibleEntries) {
    const fullPath = join(currentDir, entry.name)
    const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
    if (entry.isDirectory()) {
      const children = await readWorkspaceFileTree(workspacePath, fullPath)
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        type: 'directory',
        children
      })
    } else {
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        extension: extname(entry.name).toLowerCase(),
        type: 'file'
      })
    }
  }
  return nodes
}

/**
 * Mem-parsing frontmatter YAML sederhana dan wikilinks [[...]] dari file Markdown catatan
 */
function parseMarkdownNoteMetadata(rawContent, fallbackTitle, fallbackField) {
  let title = fallbackTitle
  let mastery = 'MAHIR'
  const tags = []
  const links = []
  let body = rawContent

  const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = rawContent.slice(fmMatch[0].length).trim()

    const titleMatch = fmBlock.match(/^title:\s*["']?(.+?)["']?\s*$/m)
    if (titleMatch && titleMatch[1]) {
      title = titleMatch[1].trim()
    }

    const masteryMatch = fmBlock.match(/^(?:mastery|penguasaan):\s*["']?(.+?)["']?\s*$/im)
    if (masteryMatch && masteryMatch[1]) {
      mastery = masteryMatch[1].trim().toUpperCase()
    }

    const lines = fmBlock.split(/\r?\n/)
    let activeListKey = null
    for (const line of lines) {
      const keyMatch = line.match(/^([a-zA-Z0-9_-]+):\s*$/)
      if (keyMatch) {
        activeListKey = keyMatch[1].toLowerCase()
        continue
      }
      const itemMatch = line.match(/^\s*-\s*["']?(.+?)["']?\s*$/)
      if (itemMatch && activeListKey) {
        const val = itemMatch[1].trim()
        if (activeListKey === 'tags' || activeListKey === 'bidang') {
          tags.push(val)
        } else if (activeListKey === 'links' || activeListKey === 'connections') {
          links.push(val)
        }
      } else if (!line.match(/^\s/)) {
        activeListKey = null
      }
    }
  }

  // Ekstrak wikilinks [[Target]] dari body markdown
  const wikiRegex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g
  let match
  while ((match = wikiRegex.exec(body)) !== null) {
    const targetName = match[1].trim()
    if (targetName && !links.includes(targetName)) {
      links.push(targetName)
    }
  }

  const resolvedField = fallbackField || (tags.length > 0 && tags[0] !== 'Umum' ? tags[0] : null)

  return {
    title,
    mastery,
    tags: tags.length > 0 ? tags : resolvedField ? [resolvedField] : [],
    field: resolvedField,
    links,
    excerpt: body
      .replace(/^#+\s+.*$/gm, '')
      .replace(/\*\*Koneksi Konsep:\*\*.*$/gm, '')
      .trim()
      .slice(0, 220)
  }
}

/**
 * Mengindeks seluruh Field dan Node catatan di dalam notes/ untuk dirender pada Graph View (FR-02-03)
 */
async function buildWorkspaceGraphData(workspacePath) {
  const settingsPath = join(workspacePath, '.app', 'settings.json')
  let settings = {}
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
    } catch {
      settings = {}
    }
  }

  const notesDir = join(workspacePath, 'notes')
  const fieldSet = new Set(Array.isArray(settings.fields) ? settings.fields : [])
  const nodes = []

  async function scanNotesDirectory(currentDir, currentField = null) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name)
      if (entry.isDirectory()) {
        const fieldName = currentField || entry.name
        fieldSet.add(fieldName)
        await scanNotesDirectory(fullPath, fieldName)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        const raw = await fs.readFile(fullPath, 'utf-8')
        const fallbackTitle = entry.name.replace(/\.md$/i, '')
        const parsed = parseMarkdownNoteMetadata(raw, fallbackTitle, currentField)
        const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
        nodes.push({
          id: relPath,
          title: parsed.title,
          fileName: entry.name,
          path: fullPath,
          relativePath: relPath,
          field: parsed.field,
          tags: parsed.tags,
          mastery: parsed.mastery,
          rawLinks: parsed.links,
          excerpt: parsed.excerpt
        })
      }
    }
  }

  if (existsSync(notesDir)) {
    await scanNotesDirectory(notesDir, null)
  }

  const fields = Array.from(fieldSet).map((fieldName) => {
    const fieldNodes = nodes.filter((n) => n.field === fieldName)
    return {
      id: fieldName,
      name: fieldName,
      nodeCount: fieldNodes.length
    }
  })

  // Bangun graf koneksi (links) antar-node berdasarkan rawLinks dan kohesi Field
  const nodeByTitle = new Map()
  for (const n of nodes) {
    nodeByTitle.set(n.title.toLowerCase(), n)
    nodeByTitle.set(n.fileName.replace(/\.md$/i, '').toLowerCase(), n)
  }

  const edgeSet = new Set()
  const links = []

  function addLink(sourceId, targetId, field = null) {
    if (!sourceId || !targetId || sourceId === targetId) return
    const key = [sourceId, targetId].sort().join('::')
    if (edgeSet.has(key)) return
    edgeSet.add(key)
    links.push({
      id: key,
      source: sourceId,
      target: targetId,
      field
    })
  }

  for (const node of nodes) {
    for (const targetTitle of node.rawLinks || []) {
      const targetNode = nodeByTitle.get(targetTitle.toLowerCase())
      if (targetNode) {
        addLink(
          node.id,
          targetNode.id,
          node.field && node.field === targetNode.field ? node.field : null
        )
      }
    }
  }

  // Pastikan di dalam setiap Field yang memiliki >1 node, semua node terhubung ke dalam klaster Field-nya
  for (const field of fields) {
    const memberNodes = nodes.filter((n) => n.field === field.name)
    if (memberNodes.length > 1) {
      const hubNode = memberNodes[0]
      for (let i = 1; i < memberNodes.length; i++) {
        const candidate = memberNodes[i]
        const hasAnyEdgeInField = links.some(
          (l) =>
            (l.source === candidate.id && memberNodes.some((m) => m.id === l.target)) ||
            (l.target === candidate.id && memberNodes.some((m) => m.id === l.source))
        )
        if (!hasAnyEdgeInField) {
          addLink(hubNode.id, candidate.id, field.name)
        }
      }
    }
  }

  const roadmaps = await loadAllWorkspaceRoadmaps(workspacePath, fields, nodes)

  return {
    settings,
    fields,
    nodes,
    links,
    roadmaps
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#282C34',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true)
  })

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false)
  })

  mainWindow.on('closed', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close()
    }
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

async function openSettingsWindow(options = {}) {
  const workspacePath =
    options.workspacePath !== undefined ? options.workspacePath : activeWorkspaceContext.path
  const workspaceName =
    options.workspaceName !== undefined ? options.workspaceName : activeWorkspaceContext.name
  const tab = options.tab || 'general'

  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) {
      settingsWindow.restore()
    }
    settingsWindow.focus()
    settingsWindow.webContents.send('settings:context-changed', {
      workspacePath: workspacePath || null,
      workspaceName: workspaceName || null,
      tab
    })
    return { opened: true, reused: true }
  }

  let isLight = false
  try {
    const currentAppSettings = await readAppSettings()
    isLight = currentAppSettings?.appearance?.theme === 'atom-one-light'
  } catch {
    isLight = false
  }

  settingsWindow = new BrowserWindow({
    width: 920,
    height: 650,
    minWidth: 760,
    minHeight: 520,
    frame: false,
    show: false,
    title: 'Setelan',
    backgroundColor: isLight ? '#FAFAFA' : '#282C34',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  settingsWindow.on('ready-to-show', () => {
    settingsWindow?.show()
  })

  settingsWindow.on('maximize', () => {
    settingsWindow?.webContents.send('window:maximized-changed', true)
  })

  settingsWindow.on('unmaximize', () => {
    settingsWindow?.webContents.send('window:maximized-changed', false)
  })

  settingsWindow.on('closed', () => {
    settingsWindow = null
  })

  settingsWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  const queryParams = {
    window: 'settings',
    tab,
    workspace: workspacePath || '',
    workspaceName: workspaceName || ''
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    const url = new URL(process.env['ELECTRON_RENDERER_URL'])
    for (const [k, v] of Object.entries(queryParams)) {
      url.searchParams.set(k, v)
    }
    settingsWindow.loadURL(url.toString())
  } else {
    settingsWindow.loadFile(join(__dirname, '../renderer/index.html'), {
      query: queryParams
    })
  }

  return { opened: true, reused: false }
}

app.whenReady().then(() => {
  // Window Controls IPC (berlaku untuk Main Window maupun Settings Window)
  ipcMain.handle('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    win?.minimize()
  })

  ipcMain.handle('window:maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    } else {
      win.maximize()
      return true
    }
  })

  ipcMain.handle('window:is-maximized', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    return win ? win.isMaximized() : false
  })

  ipcMain.handle('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
    win?.close()
  })

  // System Fonts Detection via font-list
  ipcMain.handle('system:get-fonts', async () => {
    return await getSystemFontList()
  })

  // Application & Workspace Settings IPC
  ipcMain.handle('settings:open-window', async (_event, options = {}) => {
    return await openSettingsWindow(options)
  })

  ipcMain.handle('app:set-active-workspace', (_event, payload = null) => {
    activeWorkspaceContext = {
      path: payload?.path || null,
      name: payload?.name || null
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('settings:context-changed', {
        workspacePath: activeWorkspaceContext.path,
        workspaceName: activeWorkspaceContext.name
      })
    }
    return activeWorkspaceContext
  })

  ipcMain.handle('settings:load', async (_event, workspacePath = null) => {
    return await loadAllSettings(workspacePath)
  })

  ipcMain.handle('settings:save', async (_event, payload) => {
    const result = await saveAllSettings(payload || {})
    if (payload?.workspacePath && result.workspaceSettings?.workspaceName) {
      activeWorkspaceContext = {
        path: payload.workspacePath,
        name: result.workspaceSettings.workspaceName
      }
      const recent = await readRecentWorkspaces()
      const targetIdx = recent.findIndex(
        (item) => item.path.toLowerCase() === payload.workspacePath.toLowerCase()
      )
      if (targetIdx !== -1) {
        recent[targetIdx] = {
          ...recent[targetIdx],
          name: result.workspaceSettings.workspaceName,
          description: result.workspaceSettings.description ?? recent[targetIdx].description
        }
        await fs.writeFile(getRecentWorkspacesFilePath(), JSON.stringify(recent, null, 2), 'utf-8')
        result.recent = recent
      }
    }
    const themeBg = result.appSettings?.appearance?.theme === 'atom-one-light' ? '#FAFAFA' : '#282C34'
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(themeBg)
      mainWindow.webContents.send('settings:applied', result)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.setBackgroundColor(themeBg)
    }
    return result
  })

  ipcMain.handle('settings:save-provider-key', async (_event, payload) => {
    const { providerId, apiKey = '' } = payload || {}
    return await saveProviderCredential(providerId, apiKey)
  })

  ipcMain.handle('settings:test-local-provider', async (_event, payload) => {
    const { providerId, baseUrl } = payload || {}
    return await testLocalProviderConnection(providerId, baseUrl)
  })

  ipcMain.handle('settings:save-skill', async (_event, payload) => {
    const { workspacePath, skill } = payload || {}
    return await saveWorkspaceSkill(workspacePath, skill)
  })

  ipcMain.handle('settings:toggle-skill', async (_event, payload) => {
    const { workspacePath, skillId, enabled } = payload || {}
    return await toggleWorkspaceSkill(workspacePath, skillId, enabled)
  })

  ipcMain.handle('settings:delete-skill', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    return await deleteWorkspaceSkill(workspacePath, skillId)
  })

  // Workspace Management IPC (FR-02-01, FR-02-02, FR-02-03, FR-02-04)
  ipcMain.handle('workspace:list-recent', async () => {
    return await readRecentWorkspaces()
  })

  ipcMain.handle('workspace:get-default-dir', () => {
    return app.getPath('documents') || app.getPath('home') || ''
  })

  ipcMain.handle('workspace:pick-directory', async (_event, title = 'Pilih Lokasi Folder Workspace') => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title,
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths.length) {
      return null
    }
    return result.filePaths[0]
  })

  ipcMain.handle('workspace:create', async (_event, payload) => {
    const { parentDir, name, description = '', templateId = null } = payload || {}
    if (!parentDir || !name || !name.trim()) {
      throw new Error('Nama workspace dan lokasi direktori wajib diisi.')
    }
    const cleanName = name.trim()
    const targetPath = join(parentDir, cleanName)
    const created = await scaffoldWorkspaceStructure(targetPath, {
      name: cleanName,
      description: description.trim(),
      templateId
    })
    const recent = await saveRecentWorkspace(created)
    return {
      workspace: created,
      recent
    }
  })

  ipcMain.handle('workspace:open-dialog', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Buka Folder Workspace',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths.length) {
      return null
    }
    const folderPath = result.filePaths[0]
    const workspaceName = basename(folderPath)
    const initialized = await scaffoldWorkspaceStructure(folderPath, {
      name: workspaceName
    })
    const recent = await saveRecentWorkspace(initialized)
    return {
      workspace: initialized,
      recent
    }
  })

  ipcMain.handle('workspace:open-path', async (_event, folderPath) => {
    if (!folderPath) {
      throw new Error('Path workspace tidak valid.')
    }
    const workspaceName = basename(folderPath)
    const initialized = await scaffoldWorkspaceStructure(folderPath, {
      name: workspaceName
    })
    const recent = await saveRecentWorkspace(initialized)
    return {
      workspace: initialized,
      recent
    }
  })

  ipcMain.handle('workspace:remove-recent', async (_event, targetPath) => {
    const list = await readRecentWorkspaces()
    const updated = list.filter((item) => item.path.toLowerCase() !== targetPath.toLowerCase())
    await fs.writeFile(getRecentWorkspacesFilePath(), JSON.stringify(updated, null, 2), 'utf-8')
    return updated
  })

  // Memuat data lengkap Workspace untuk halaman Graph View (File Tree tanpa .app + Graph Nodes/Links + Roadmaps)
  ipcMain.handle('workspace:load-data', async (_event, workspacePath) => {
    if (!workspacePath) {
      throw new Error('Path workspace wajib disertakan.')
    }
    await scaffoldWorkspaceStructure(workspacePath, {
      name: basename(workspacePath)
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(workspacePath),
      buildWorkspaceGraphData(workspacePath)
    ])
    return {
      fileTree,
      ...graphData
    }
  })

  async function createFieldWithNotesInWorkspace({
    workspacePath,
    fieldName,
    model = 'Gemini 3.8 Flash',
    thinkingLevel = 'Medium',
    notes = []
  }) {
    if (!workspacePath || !fieldName || !fieldName.trim()) {
      throw new Error('Nama bidang yang ingin dipelajari wajib diisi.')
    }
    const cleanField = sanitizeFileName(fieldName.trim())
    const settingsPath = join(workspacePath, '.app', 'settings.json')
    let settings = {}
    if (existsSync(settingsPath)) {
      try {
        settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
      } catch {
        settings = {}
      }
    }
    const existingFields = Array.isArray(settings.fields) ? settings.fields : []
    if (!existingFields.includes(cleanField)) {
      existingFields.push(cleanField)
    }
    settings.fields = existingFields
    settings.aiDefaults = {
      model,
      thinkingLevel
    }
    await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf-8')

    const fieldDir = join(workspacePath, 'notes', cleanField)
    await fs.mkdir(fieldDir, { recursive: true })

    let createdNotesCount = 0
    const validNotes = Array.isArray(notes) ? notes.filter((n) => n && n.title && String(n.title).trim()) : []
    if (validNotes.length > 0) {
      for (const note of validNotes) {
        const cleanTitle = String(note.title).trim()
        const fileName = `${sanitizeFileName(cleanTitle)}.md`
        const filePath = join(fieldDir, fileName)
        const content = serializeNoteMarkdown({
          title: cleanTitle,
          field: cleanField,
          mastery: note.mastery || 'PEMULA',
          links: Array.isArray(note.links) ? note.links : [],
          summary:
            note.summary ||
            `Panduan eksplorasi mandiri untuk konsep **${cleanTitle}** pada bidang *${cleanField}*.`
        })
        await fs.writeFile(filePath, content, 'utf-8')
        createdNotesCount += 1
      }
    } else {
      await seedFieldStarterNotes(workspacePath, cleanField)
      createdNotesCount = await countMarkdownFilesRecursive(fieldDir)
    }

    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(workspacePath),
      buildWorkspaceGraphData(workspacePath)
    ])
    return {
      createdField: cleanField,
      createdNotesCount,
      fileTree,
      ...graphData
    }
  }

  async function createNoteInWorkspace({
    workspacePath,
    title,
    field = null,
    mastery = 'PEMULA',
    links = [],
    summary = ''
  }) {
    if (!workspacePath || !title || !title.trim()) {
      throw new Error('Judul catatan wajib diisi.')
    }
    const cleanTitle = title.trim()
    const cleanFileName = `${sanitizeFileName(cleanTitle)}.md`
    const targetDir = field
      ? join(workspacePath, 'notes', sanitizeFileName(field))
      : join(workspacePath, 'notes')
    await fs.mkdir(targetDir, { recursive: true })

    const targetFilePath = join(targetDir, cleanFileName)
    const content = serializeNoteMarkdown({
      title: cleanTitle,
      field: field || null,
      mastery,
      links,
      summary:
        summary ||
        `Catatan pembelajaran untuk topik **${cleanTitle}**${field ? ` pada bidang *${field}*` : ''}.`
    })
    await fs.writeFile(targetFilePath, content, 'utf-8')

    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(workspacePath),
      buildWorkspaceGraphData(workspacePath)
    ])
    return {
      createdNotePath: targetFilePath,
      fileTree,
      ...graphData
    }
  }

  const aiWorkspaceCallbacks = {
    createFieldWithNotes: createFieldWithNotesInWorkspace,
    createNote: createNoteInWorkspace,
    reloadWorkspaceData: async (workspacePath) => {
      const [fileTree, graphData] = await Promise.all([
        readWorkspaceFileTree(workspacePath),
        buildWorkspaceGraphData(workspacePath)
      ])
      return {
        fileTree,
        ...graphData
      }
    }
  }

  // Membuat Field (Bidang Ilmu) baru beserta klaster node awalnya (FR-02-04)
  ipcMain.handle('workspace:create-field', async (_event, payload) => {
    return await createFieldWithNotesInWorkspace(payload || {})
  })

  // Membuat Node Catatan Markdown baru di dalam Workspace
  ipcMain.handle('workspace:create-note', async (_event, payload) => {
    return await createNoteInWorkspace(payload || {})
  })

  // Menyimpan pembaruan Roadmap untuk sebuah Bidang (progres, catatan subtopik, latihan soal/coding, sumber web)
  ipcMain.handle('workspace:save-roadmap', async (_event, payload) => {
    const { workspacePath, fieldName, roadmap } = payload || {}
    return await saveWorkspaceFieldRoadmap(workspacePath, fieldName, roadmap)
  })

  // Mengimpor file referensi eksternal ke dalam folder sources/<Field>/
  ipcMain.handle('workspace:import-source-files', async (_event, payload) => {
    const { workspacePath, fieldName } = payload || {}
    if (!mainWindow || !workspacePath || !fieldName) return null
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: `Impor File Sumber untuk ${fieldName}`,
      properties: ['openFile', 'multiSelections']
    })
    if (picked.canceled || !picked.filePaths.length) {
      return null
    }
    const importRes = await importFilesToFieldSources(workspacePath, fieldName, picked.filePaths)
    const fileTree = await readWorkspaceFileTree(workspacePath)
    return {
      ...importRes,
      fileTree
    }
  })

  // Membuka URL referensi web eksternal di browser default
  ipcMain.handle('workspace:open-external-url', async (_event, rawUrl) => {
    const url = String(rawUrl || '').trim()
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return { ok: false }
    }
    await shell.openExternal(url)
    return { ok: true }
  })

  // AI Topic Creation & Topic-Linked Chat IPC
  ipcMain.handle('ai:list-models', async () => {
    return await detectAvailableModels()
  })

  ipcMain.handle('ai:create-thread', async (_event, payload) => {
    const { workspacePath, model, thinkingLevel, initialTitle, externalAgentId } = payload || {}
    return await createTopicCreationThread(workspacePath, {
      model,
      thinkingLevel,
      initialTitle,
      externalAgentId
    })
  })

  ipcMain.handle('ai:get-topic-thread', async (_event, payload) => {
    const { workspacePath, topicName, model, thinkingLevel, fieldNodes, externalAgentId } =
      payload || {}
    return await getOrCreateTopicThread(workspacePath, topicName, {
      model,
      thinkingLevel,
      fieldNodes,
      externalAgentId
    })
  })

  ipcMain.handle('ai:get-thread', async (_event, payload) => {
    const { workspacePath, threadId } = payload || {}
    return await readThread(workspacePath, threadId)
  })

  ipcMain.handle('ai:send-message', async (event, payload) => {
    const {
      workspacePath,
      threadId,
      topicName,
      messageText,
      model,
      thinkingLevel,
      externalAgentId
    } = payload || {}
    return await sendChatMessage({
      workspacePath,
      threadId,
      topicName,
      messageText,
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks: aiWorkspaceCallbacks,
      onProgress: (progressPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:chat-progress', progressPayload)
        }
      },
      onPermissionRequest: (permPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:acp-permission-request', permPayload)
        }
      },
      onAuthProgress: (authPayload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('acp:auth-progress', authPayload)
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
          settingsWindow.webContents.send('acp:auth-progress', authPayload)
        }
      }
    })
  })

  ipcMain.handle('ai:answer-question', async (event, payload) => {
    const {
      workspacePath,
      threadId,
      toolCallId,
      answerText,
      answerKey,
      model,
      thinkingLevel,
      externalAgentId
    } = payload || {}
    return await answerPendingQuestion({
      workspacePath,
      threadId,
      toolCallId,
      answerText,
      answerKey,
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks: aiWorkspaceCallbacks,
      onProgress: (progressPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:chat-progress', progressPayload)
        }
      },
      onPermissionRequest: (permPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:acp-permission-request', permPayload)
        }
      },
      onAuthProgress: (authPayload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('acp:auth-progress', authPayload)
        }
        if (settingsWindow && !settingsWindow.isDestroyed()) {
          settingsWindow.webContents.send('acp:auth-progress', authPayload)
        }
      }
    })
  })

  ipcMain.handle('ai:confirm-topic-plan', async (_event, payload) => {
    const { workspacePath, threadId, fieldNameOverride, model, thinkingLevel } = payload || {}
    return await confirmAndLinkTopicFromThread({
      workspacePath,
      threadId,
      fieldNameOverride,
      model,
      thinkingLevel,
      workspaceCallbacks: aiWorkspaceCallbacks
    })
  })

  // Agent Client Protocol (ACP) Registry & External Agent IPC
  ipcMain.handle('acp:fetch-registry', async (_event, payload) => {
    const { registryUrlOverride = '', forceRefresh = false } = payload || {}
    return await fetchAcpRegistry({ registryUrlOverride, forceRefresh })
  })

  ipcMain.handle('acp:list-installed', async () => {
    return await listInstalledAcpAgents()
  })

  const broadcastAcpInstallProgress = (progressPayload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:install-progress', progressPayload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:install-progress', progressPayload)
    }
  }

  ipcMain.handle('acp:install', async (_event, agentManifest) => {
    const res = await installAcpAgent(agentManifest, {
      onProgress: broadcastAcpInstallProgress
    })
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:agents-updated', res.installed)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:agents-updated', res.installed)
    }
    return res
  })

  ipcMain.handle('acp:cancel-install', (_event, agentId) => {
    return cancelAcpInstall(agentId)
  })

  const broadcastActiveSettings = (appSettings) => {
    const payload = { appSettings }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:applied', payload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('settings:applied', payload)
    }
  }

  ipcMain.handle('acp:set-active-agent', async (_event, agentId = null) => {
    const appSettings = await setActiveAcpAgentId(agentId || null)
    broadcastActiveSettings(appSettings)
    return {
      ok: true,
      activeAgentId: appSettings?.ai?.acp?.activeAgentId || null,
      appSettings
    }
  })

  ipcMain.handle('acp:uninstall', async (_event, agentId) => {
    const res = await uninstallAcpAgent(agentId)
    const currentSettings = await readAppSettings()
    if (currentSettings?.ai?.acp?.activeAgentId === agentId) {
      const nextSettings = await setActiveAcpAgentId(null)
      broadcastActiveSettings(nextSettings)
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:agents-updated', res.installed)
    }
    return res
  })

  ipcMain.handle('acp:set-enabled', async (_event, payload) => {
    const { agentId, enabled } = payload || {}
    const res = await setAcpAgentEnabled(agentId, enabled)
    if (!enabled) {
      const currentSettings = await readAppSettings()
      if (currentSettings?.ai?.acp?.activeAgentId === agentId) {
        const nextSettings = await setActiveAcpAgentId(null)
        broadcastActiveSettings(nextSettings)
      }
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:agents-updated', res.installed)
    }
    return res
  })

  ipcMain.handle('acp:save-env', async (_event, payload) => {
    const { agentId, customEnv } = payload || {}
    return await saveAcpAgentEnv(agentId, customEnv)
  })

  const broadcastAcpAgentsUpdated = (installed) => {
    if (!Array.isArray(installed)) return
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:agents-updated', installed)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:agents-updated', installed)
    }
  }

  const broadcastAcpAuthProgress = (authPayload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:auth-progress', authPayload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('acp:auth-progress', authPayload)
    }
  }

  ipcMain.handle('acp:test-agent', async (_event, payload) => {
    const { agentId, workspacePath = null } = payload || {}
    const res = await testAcpAgentConnection(agentId, workspacePath || activeWorkspaceContext.path)
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:authenticate', async (_event, payload) => {
    const {
      agentId,
      methodId = 'oauth-personal',
      workspacePath = null,
      forceRelogin = false
    } = payload || {}
    const res = await authenticateAcpAgent({
      agentId,
      methodId,
      workspacePath: workspacePath || activeWorkspaceContext.path,
      forceRelogin,
      onAuthProgress: broadcastAcpAuthProgress
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:cancel-auth', (_event, agentId) => {
    return cancelAcpAuthentication(agentId)
  })

  ipcMain.handle('acp:logout', async (_event, payload) => {
    const { agentId, workspacePath = null } = payload || {}
    const res = await logoutAcpAgent({
      agentId,
      workspacePath: workspacePath || activeWorkspaceContext.path
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:open-auth-url', async (_event, rawUrl) => {
    const url = String(rawUrl || '').trim()
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return { ok: false, message: 'URL autentikasi tidak valid.' }
    }
    await shell.openExternal(url)
    return { ok: true }
  })

  ipcMain.handle('acp:respond-permission', (_event, payload) => {
    const { requestId, outcome, optionId } = payload || {}
    return resolveAcpPermission(requestId, { outcome, optionId })
  })

  ipcMain.handle('acp:cancel-turn', async (_event, payload) => {
    const { agentId, workspacePath, threadId } = payload || {}
    return await cancelActiveAcpTurn(agentId, workspacePath, threadId)
  })

  // Membaca isi file catatan Markdown
  ipcMain.handle('workspace:read-note', async (_event, filePath) => {
    if (!filePath || !existsSync(filePath)) {
      throw new Error('File catatan tidak ditemukan.')
    }
    const content = await fs.readFile(filePath, 'utf-8')
    return {
      path: filePath,
      content
    }
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  disposeAllAcpClients()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
