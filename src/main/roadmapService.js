import { join, basename, relative, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'

function makeId(prefix = 'rm') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`
}

function sanitizeFolder(rawName) {
  return String(rawName || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim()
}

/**
 * Katalog kurikulum roadmap berbasis DAG (nodes + edges) untuk Svelte Flow
 */
const FIELD_ROADMAP_TEMPLATES = {
  'Struktur Data dan Algoritma': {
    schemaVersion: 2,
    description:
      'Fondasi penyimpanan data efisien, analisis kompleksitas asimtotik, pohon pencarian seimbang, dan algoritma graf.',
    webSources: [
      {
        id: 'web_dsa_1',
        title: 'MIT 6.006 OpenCourseWare - Introduction to Algorithms',
        url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/',
        domain: 'ocw.mit.edu/courses/6-006'
      },
      {
        id: 'web_dsa_2',
        title: 'CP-Algorithms - Data Structures & Graph Algorithms',
        url: 'https://cp-algorithms.com/',
        domain: 'cp-algorithms.com'
      }
    ],
    nodes: [
      {
        id: 'dsa_arrays_hashing',
        title: 'Arrays & Hashing',
        position: { x: 250, y: 20 },
        completed: true,
        notes: [{ id: 'n_dsa_hash', title: 'Hash Table & Resolusi Kolisi' }],
        questions: [
          { id: 'q_dsa_ah1', title: 'Amortized Analysis Dynamic Array', difficulty: 'Mudah', completed: true },
          { id: 'q_dsa_ah2', title: 'Open Addressing vs Separate Chaining', difficulty: 'Sedang', completed: true }
        ],
        coding: [
          { id: 'c_dsa_ah1', title: 'Two Sum & Frequency Counter', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'dsa_two_pointers',
        title: 'Two Pointers',
        position: { x: 110, y: 155 },
        completed: true,
        notes: [{ id: 'n_dsa_tp', title: 'Teknik Two Pointers & Invarian Array' }],
        questions: [
          { id: 'q_dsa_tp1', title: 'Kompleksitas Waktu O(n) pada Array Terurut', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_dsa_tp1', title: 'Valid Palindrome & 3Sum', difficulty: 'Sedang', completed: true }
        ]
      },
      {
        id: 'dsa_stack',
        title: 'Stack',
        position: { x: 375, y: 155 },
        completed: false,
        notes: [{ id: 'n_dsa_stack', title: 'Monotonic Stack & Call Stack' }],
        questions: [
          { id: 'q_dsa_st1', title: 'Evaluasi Ekspresi Postfix (RPN)', difficulty: 'Mudah', completed: true },
          { id: 'q_dsa_st2', title: 'Pola Monotonic Stack untuk Next Greater Element', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_st1', title: 'Valid Parentheses', difficulty: 'Mudah', completed: true },
          { id: 'c_dsa_st2', title: 'Largest Rectangle in Histogram', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'dsa_binary_search',
        title: 'Binary Search',
        position: { x: -30, y: 295 },
        completed: false,
        notes: [],
        questions: [
          { id: 'q_dsa_bs1', title: 'Invarian Loop & Pencegahan Integer Overflow Midpoint', difficulty: 'Sedang', completed: true },
          { id: 'q_dsa_bs2', title: 'Binary Search on Answer Space', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_bs1', title: 'Search in Rotated Sorted Array', difficulty: 'Sedang', completed: false },
          { id: 'c_dsa_bs2', title: 'Median of Two Sorted Arrays', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'dsa_sliding_window',
        title: 'Sliding Window',
        position: { x: 215, y: 295 },
        completed: false,
        notes: [],
        questions: [
          { id: 'q_dsa_sw1', title: 'Fixed vs Variable Size Sliding Window', difficulty: 'Mudah', completed: false }
        ],
        coding: [
          { id: 'c_dsa_sw1', title: 'Longest Substring Without Repeating Characters', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'dsa_linked_list',
        title: 'Linked List',
        position: { x: 460, y: 295 },
        completed: false,
        notes: [],
        questions: [
          { id: 'q_dsa_ll1', title: 'Floyd Tortoise & Hare Cycle Detection', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_ll1', title: 'Implementasi LRU Cache dengan Doubly Linked List', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'dsa_trees',
        title: 'Trees',
        position: { x: 215, y: 435 },
        completed: false,
        notes: [{ id: 'n_dsa_tree', title: 'Pohon Seimbang (AVL & Red-Black)' }],
        questions: [
          { id: 'q_dsa_tr1', title: 'Invarian Rotasi AVL & Red-Black Tree', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_tr1', title: 'Binary Tree Level Order Traversal', difficulty: 'Mudah', completed: false }
        ]
      },
      {
        id: 'dsa_heap',
        title: 'Heap / Priority Queue',
        position: { x: 80, y: 570 },
        completed: false,
        notes: [{ id: 'n_dsa_heap', title: 'Priority Queue & Binary Heap' }],
        questions: [
          { id: 'q_dsa_hp1', title: 'Kompleksitas Build-Heap O(n)', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_hp1', title: 'Merge K Sorted Streams dengan Min-Heap', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'dsa_graphs',
        title: 'Graphs',
        position: { x: 350, y: 570 },
        completed: false,
        notes: [{ id: 'n_dsa_graph', title: 'Graf: BFS, DFS & Dijkstra' }],
        questions: [
          { id: 'q_dsa_gr1', title: 'Relaksasi Sisi & Bobot Non-Negatif pada Dijkstra', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_gr1', title: 'Topological Sort & Deteksi Siklus Berarah', difficulty: 'Sedang', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_ah_tp', source: 'dsa_arrays_hashing', target: 'dsa_two_pointers' },
      { id: 'e_ah_st', source: 'dsa_arrays_hashing', target: 'dsa_stack' },
      { id: 'e_tp_bs', source: 'dsa_two_pointers', target: 'dsa_binary_search' },
      { id: 'e_tp_sw', source: 'dsa_two_pointers', target: 'dsa_sliding_window' },
      { id: 'e_tp_ll', source: 'dsa_two_pointers', target: 'dsa_linked_list' },
      { id: 'e_bs_tr', source: 'dsa_binary_search', target: 'dsa_trees' },
      { id: 'e_ll_tr', source: 'dsa_linked_list', target: 'dsa_trees' },
      { id: 'e_tr_hp', source: 'dsa_trees', target: 'dsa_heap' },
      { id: 'e_tr_gr', source: 'dsa_trees', target: 'dsa_graphs' }
    ]
  },

  'Bahasa Pemrograman C++': {
    schemaVersion: 2,
    description:
      'Pemrograman sistem berkinerja tinggi, manajemen memori deterministik (RAII & Smart Pointers), serta metaprogramming modern.',
    webSources: [
      {
        id: 'web_cpp_1',
        title: 'Preprocessor - cppreference',
        url: 'https://en.cppreference.com/w/cpp/preprocessor',
        domain: 'cppreference.com/cpp/preprocessor'
      },
      {
        id: 'web_cpp_2',
        title: 'Smart Pointers (std::unique_ptr) - cppreference',
        url: 'https://en.cppreference.com/w/cpp/memory/unique_ptr',
        domain: 'cppreference.com/w/cpp/memory/unique_ptr'
      },
      {
        id: 'web_cpp_3',
        title: 'C++ Core Guidelines - Stroustrup & Sutter',
        url: 'https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines',
        domain: 'isocpp.github.io/CppCoreGuidelines'
      }
    ],
    nodes: [
      {
        id: 'cpp_intro',
        title: 'Introduction & Toolchain',
        position: { x: 250, y: 20 },
        completed: true,
        notes: [{ id: 'n_cpp_intro', title: 'Konfigurasi GCC, Clang, dan CMake' }],
        questions: [
          { id: 'q_cpp_1', title: 'Tahapan Preprocessing, Kompilasi & Linking', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_cpp_1', title: 'Program Pertama & Compiler Flags (-Wall -O2)', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'cpp_types_ops',
        title: 'Types & Control Flow',
        position: { x: 110, y: 155 },
        completed: true,
        notes: [{ id: 'n_cpp_types', title: 'Static Typing, Operator & Bitwise' }],
        questions: [
          { id: 'q_cpp_to1', title: 'Integer Overflow & Promosi Tipe', difficulty: 'Sedang', completed: true }
        ],
        coding: [
          { id: 'c_cpp_to1', title: 'Bitmask Permission Flags', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'cpp_memory',
        title: 'Pointers & References',
        position: { x: 375, y: 155 },
        completed: false,
        notes: [{ id: 'n_cpp_ref', title: 'Stack vs Heap & Lvalue References' }],
        questions: [
          { id: 'q_cpp_m1', title: 'Pass-by-Reference vs Pointer', difficulty: 'Sedang', completed: true },
          { id: 'q_cpp_m2', title: 'Dangling Pointer & Memory Leak', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_cpp_m1', title: 'In-Place Swap dengan Reference', difficulty: 'Mudah', completed: true },
          { id: 'c_cpp_m2', title: 'Arena Allocator Sederhana', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'cpp_unique_ptr',
        title: 'std::unique_ptr',
        position: { x: -30, y: 295 },
        completed: false,
        notes: [{ id: 'n_cpp_uptr', title: 'RAII & Smart Pointers' }],
        questions: [
          { id: 'q_cpp_u1', title: 'Kepemilikan Eksklusif pada std::unique_ptr', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_cpp_u1', title: 'Custom Deleter pada std::unique_ptr', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'cpp_move',
        title: 'Move Semantics',
        position: { x: 215, y: 295 },
        completed: false,
        notes: [{ id: 'n_cpp_move', title: 'Move Semantics & Rvalue Reference' }],
        questions: [
          { id: 'q_cpp_mv1', title: 'Rule of Five & std::move', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_cpp_mv1', title: 'Zero-Copy Dynamic Array', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'cpp_stl',
        title: 'STL & Algorithms',
        position: { x: 460, y: 295 },
        completed: false,
        notes: [],
        questions: [
          { id: 'q_cpp_stl1', title: 'Kompleksitas std::vector vs std::deque', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_cpp_stl1', title: 'Custom Iterator & Ranges Pipeline', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'cpp_templates',
        title: 'Templates & Constexpr',
        position: { x: 215, y: 435 },
        completed: false,
        notes: [{ id: 'n_cpp_tmp', title: 'Template Metaprogramming & Constexpr' }],
        questions: [
          { id: 'q_cpp_t1', title: 'Compile-Time Evaluation & Concepts C++20', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_cpp_t1', title: 'Generic Ring Buffer dengan Concepts', difficulty: 'Sulit', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_cpp_1', source: 'cpp_intro', target: 'cpp_types_ops' },
      { id: 'e_cpp_2', source: 'cpp_intro', target: 'cpp_memory' },
      { id: 'e_cpp_3', source: 'cpp_memory', target: 'cpp_unique_ptr' },
      { id: 'e_cpp_4', source: 'cpp_memory', target: 'cpp_move' },
      { id: 'e_cpp_5', source: 'cpp_types_ops', target: 'cpp_stl' },
      { id: 'e_cpp_6', source: 'cpp_unique_ptr', target: 'cpp_templates' },
      { id: 'e_cpp_7', source: 'cpp_move', target: 'cpp_templates' },
      { id: 'e_cpp_8', source: 'cpp_stl', target: 'cpp_templates' }
    ]
  },

  'Bahasa Pemrograman Python': {
    schemaVersion: 2,
    description:
      'Pengembangan perangkat lunak modern, model data objek Python, konkurensi asinkron (asyncio), serta optimasi runtime.',
    webSources: [
      {
        id: 'web_py_1',
        title: 'Data Model - Python 3 Documentation',
        url: 'https://docs.python.org/3/reference/datamodel.html',
        domain: 'docs.python.org/3/reference/datamodel'
      },
      {
        id: 'web_py_2',
        title: 'asyncio — Asynchronous I/O',
        url: 'https://docs.python.org/3/library/asyncio.html',
        domain: 'docs.python.org/3/library/asyncio'
      }
    ],
    nodes: [
      {
        id: 'py_core',
        title: 'Sintaks & Tipe Data',
        position: { x: 230, y: 20 },
        completed: true,
        notes: [],
        questions: [
          { id: 'q_py_1', title: 'Mutability vs Immutability Objek Python', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_py_1', title: 'Transformasi Struktur Data List & Dict', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'py_datamodel',
        title: 'Object & Data Model',
        position: { x: 95, y: 155 },
        completed: false,
        notes: [{ id: 'n_py_dunder', title: 'Model Data Python & Dunder Methods' }],
        questions: [
          { id: 'q_py_dm1', title: 'Protokol __iter__, __getitem__, dan __enter__', difficulty: 'Sedang', completed: true },
          { id: 'q_py_dm2', title: 'Descriptor Protocol & __slots__', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_py_dm1', title: 'Custom Context Manager & Descriptor', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'py_decorators',
        title: 'Decorators & Closures',
        position: { x: 365, y: 155 },
        completed: false,
        notes: [],
        questions: [
          { id: 'q_py_dc1', title: 'Lexical Scoping & Higher-Order Functions', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_py_dc1', title: 'Decorator Retry & Rate Limiter', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'py_asyncio',
        title: 'Asyncio & Event Loop',
        position: { x: 95, y: 295 },
        completed: false,
        notes: [{ id: 'n_py_async', title: 'Asyncio & Event Loop' }],
        questions: [
          { id: 'q_py_as1', title: 'Cooperative Multitasking vs Preemptive Threading', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_py_as1', title: 'Concurrent Task Queue dengan asyncio.gather', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'py_gil',
        title: 'CPython, Memory & GIL',
        position: { x: 365, y: 295 },
        completed: false,
        notes: [{ id: 'n_py_gil', title: 'Manajemen Memori, GIL & C Extensions' }],
        questions: [
          { id: 'q_py_gil1', title: 'Reference Counting & Cyclic Garbage Collector', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_py_gil1', title: 'Optimasi CPU-Bound dengan Multiprocessing', difficulty: 'Sulit', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_py_1', source: 'py_core', target: 'py_datamodel' },
      { id: 'e_py_2', source: 'py_core', target: 'py_decorators' },
      { id: 'e_py_3', source: 'py_datamodel', target: 'py_asyncio' },
      { id: 'e_py_4', source: 'py_decorators', target: 'py_asyncio' },
      { id: 'e_py_5', source: 'py_datamodel', target: 'py_gil' }
    ]
  },

  'Organisasi dan Arsitektur Komputer': {
    schemaVersion: 2,
    description:
      'Perancangan prosesor dari tingkat gerbang logika, set instruksi (ISA), mikroarsitektur datapath, hingga pipelining dan hierarki memori.',
    webSources: [
      {
        id: 'web_oak_1',
        title: 'UC Berkeley CS61C - Great Ideas in Computer Architecture',
        url: 'https://cs61c.org/',
        domain: 'cs61c.org'
      },
      {
        id: 'web_oak_2',
        title: 'MIPS Green Sheet & Instruction Reference',
        url: 'https://inst.eecs.berkeley.edu/~cs61c/resources/MIPS_Green_Sheet.pdf',
        domain: 'inst.eecs.berkeley.edu/~cs61c'
      }
    ],
    nodes: [
      {
        id: 'oak_alu',
        title: 'ALU & Logika Digital',
        position: { x: 230, y: 20 },
        completed: true,
        notes: [{ id: 'n_oak_alu', title: 'ALU & Logika Digital' }],
        questions: [
          { id: 'q_oak_1', title: 'Rangkaian Kombinasional vs Sekuensial', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_oak_1', title: 'Simulasi Ripple-Carry Adder 32-bit', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'oak_isa',
        title: 'ISA & Assembly',
        position: { x: 95, y: 155 },
        completed: true,
        notes: [{ id: 'n_oak_asm', title: 'ISA & Assembly' }],
        questions: [
          { id: 'q_oak_2', title: 'Calling Convention & Stack Frame', difficulty: 'Sedang', completed: true }
        ],
        coding: []
      },
      {
        id: 'oak_mips',
        title: 'MIPS Architecture',
        position: { x: 365, y: 155 },
        completed: false,
        notes: [{ id: 'n_oak_mips', title: 'MIPS' }],
        questions: [
          { id: 'q_oak_3', title: 'Decoding Format Instruksi R/I/J-Type', difficulty: 'Sedang', completed: true }
        ],
        coding: [
          { id: 'c_oak_3', title: 'Disassembler Instruksi Biner MIPS', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'oak_datapath',
        title: 'Mikroarsitektur & Datapath',
        position: { x: 95, y: 295 },
        completed: false,
        notes: [{ id: 'n_oak_dp', title: 'Mikroarsitektur & Datapath' }],
        questions: [
          { id: 'q_oak_4', title: 'Sinyal Control Unit Single-Cycle vs Multi-Cycle', difficulty: 'Sedang', completed: false }
        ],
        coding: []
      },
      {
        id: 'oak_pipeline',
        title: 'Pipelining 5-Tahap',
        position: { x: 365, y: 295 },
        completed: false,
        notes: [{ id: 'n_oak_pipe', title: 'Pipelining 5-Tahap' }],
        questions: [
          { id: 'q_oak_5', title: 'Data Forwarding & Load-Use Hazard Stall', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_oak_5', title: 'Simulator Deteksi Hazard Pipeline 5-Tahap', difficulty: 'Sulit', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_oak_1', source: 'oak_alu', target: 'oak_isa' },
      { id: 'e_oak_2', source: 'oak_alu', target: 'oak_mips' },
      { id: 'e_oak_3', source: 'oak_isa', target: 'oak_datapath' },
      { id: 'e_oak_4', source: 'oak_mips', target: 'oak_datapath' },
      { id: 'e_oak_5', source: 'oak_mips', target: 'oak_pipeline' }
    ]
  }
}

function getRoadmapsFilePath(workspacePath) {
  return join(workspacePath, '.app', 'roadmaps.json')
}

async function readSavedRoadmaps(workspacePath) {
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

async function writeSavedRoadmaps(workspacePath, roadmapsMap) {
  const appDir = join(workspacePath, '.app')
  await fs.mkdir(appDir, { recursive: true })
  await fs.writeFile(getRoadmapsFilePath(workspacePath), JSON.stringify(roadmapsMap, null, 2), 'utf-8')
}

/**
 * Menyusun tata letak DAG hierarkis otomatis (baris demi baris) untuk daftar node
 */
function layoutNodesAsDag(rawItems = []) {
  const count = rawItems.length
  if (count === 0) return { nodes: [], edges: [] }

  // Distribusikan node ke dalam lapisan top-down: 1 -> 2 -> 3 -> 2 -> ...
  const layerPattern = [1, 2, 3, 2, 3]
  const layers = []
  let idx = 0
  let pIdx = 0
  while (idx < count) {
    const cap = layerPattern[pIdx % layerPattern.length]
    layers.push(rawItems.slice(idx, idx + cap))
    idx += cap
    pIdx += 1
  }

  const NODE_W = 200
  const H_GAP = 54
  const V_GAP = 138
  const CENTER_X = 320

  const nodes = []
  const edges = []

  layers.forEach((layer, rowIdx) => {
    const totalW = layer.length * NODE_W + (layer.length - 1) * H_GAP
    const startX = Math.round(CENTER_X - totalW / 2)
    const y = 20 + rowIdx * V_GAP

    layer.forEach((item, colIdx) => {
      const x = startX + colIdx * (NODE_W + H_GAP)
      nodes.push({
        ...item,
        position: { x, y }
      })
    })
  })

  // Hubungkan setiap lapisan ke lapisan berikutnya dengan edge DAG yang rapi
  for (let r = 0; r < layers.length - 1; r++) {
    const parents = layers[r]
    const children = layers[r + 1]
    children.forEach((child, cIdx) => {
      const parentIdx = Math.min(
        parents.length - 1,
        Math.floor((cIdx / Math.max(children.length, 1)) * parents.length)
      )
      const parent = parents[parentIdx]
      if (parent && child) {
        edges.push({
          id: `e_${parent.id}_${child.id}`,
          source: parent.id,
          target: child.id
        })
      }
    })
  }

  return { nodes, edges }
}

/**
 * Membangun DAG roadmap dinamis untuk bidang yang belum ada di katalog statis
 */
function buildDynamicRoadmapForField(fieldName, fieldNodes = []) {
  const wsNodes = Array.isArray(fieldNodes) ? fieldNodes : []
  const slug = sanitizeFolder(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '_')

  const rawItems =
    wsNodes.length > 0
      ? wsNodes.map((n, idx) => {
          const m = String(n.mastery || '').toUpperCase()
          const isMahir = m === 'MAHIR'
          const isMenengah = m === 'MENENGAH'
          return {
            id: `${slug}_node_${idx}`,
            title: n.title,
            completed: isMahir,
            notes: [
              {
                id: n.id || `note_${idx}`,
                title: n.title,
                relativePath: n.relativePath || null
              }
            ],
            questions: [
              {
                id: `q_${slug}_${idx}_1`,
                title: `Evaluasi Konsep ${n.title}`,
                difficulty: idx === 0 ? 'Mudah' : idx === 1 ? 'Sedang' : 'Sulit',
                completed: isMahir || isMenengah
              }
            ],
            coding: [
              {
                id: `c_${slug}_${idx}_1`,
                title: `Implementasi Teknis ${n.title}`,
                difficulty: idx === 0 ? 'Mudah' : 'Sedang',
                completed: isMahir
              }
            ]
          }
        })
      : [
          {
            id: `${slug}_node_0`,
            title: `Fondasi ${fieldName}`,
            completed: false,
            notes: [],
            questions: [
              { id: `q_${slug}_0`, title: `Konsep Inti ${fieldName}`, difficulty: 'Mudah', completed: false }
            ],
            coding: [
              { id: `c_${slug}_0`, title: `Latihan Dasar ${fieldName}`, difficulty: 'Mudah', completed: false }
            ]
          },
          {
            id: `${slug}_node_1`,
            title: `Arsitektur & Pola`,
            completed: false,
            notes: [],
            questions: [
              { id: `q_${slug}_1`, title: `Desain Modular ${fieldName}`, difficulty: 'Sedang', completed: false }
            ],
            coding: [
              { id: `c_${slug}_1`, title: `Implementasi Modul Utama`, difficulty: 'Sedang', completed: false }
            ]
          },
          {
            id: `${slug}_node_2`,
            title: `Implementasi Produksi`,
            completed: false,
            notes: [],
            questions: [
              { id: `q_${slug}_2`, title: `Studi Kasus Integrasi Sistem`, difficulty: 'Sedang', completed: false }
            ],
            coding: []
          },
          {
            id: `${slug}_node_3`,
            title: `Optimasi & Pengujian`,
            completed: false,
            notes: [],
            questions: [
              { id: `q_${slug}_3`, title: `Analisis Kinerja & Bottleneck`, difficulty: 'Sulit', completed: false }
            ],
            coding: [
              { id: `c_${slug}_3`, title: `Benchmarking & Profiling`, difficulty: 'Sulit', completed: false }
            ]
          }
        ]

  const { nodes, edges } = layoutNodesAsDag(rawItems)

  return {
    schemaVersion: 2,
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
    nodes,
    edges
  }
}

/**
 * Migrasi otomatis format roadmap lama (stages) ke format DAG Svelte Flow (nodes + edges)
 */
function migrateLegacyRoadmapIfNeeded(roadmap, fieldName, fieldNodes = []) {
  if (roadmap && roadmap.schemaVersion === 2 && Array.isArray(roadmap.nodes) && roadmap.nodes.length > 0) {
    return { roadmap, migrated: false }
  }

  // Jika bidang ada pada katalog template DAG baru, gunakan template DAG baru (pertahankan webSources custom jika ada)
  const tpl = FIELD_ROADMAP_TEMPLATES[fieldName]
  if (tpl) {
    const fresh = JSON.parse(JSON.stringify({ fieldName, ...tpl }))
    if (Array.isArray(roadmap?.webSources) && roadmap.webSources.length > 0) {
      fresh.webSources = roadmap.webSources
    }
    return { roadmap: fresh, migrated: true }
  }

  // Jika punya stages lama, konversi subtopik-subtopiknya menjadi node DAG
  if (roadmap && Array.isArray(roadmap.stages) && roadmap.stages.length > 0) {
    const flatSubs = []
    for (const st of roadmap.stages) {
      for (const sub of st.subtopics || []) {
        flatSubs.push({
          id: sub.id || makeId('node'),
          title: sub.title,
          completed: Boolean(sub.completed),
          notes: Array.isArray(sub.notes) ? sub.notes : [],
          questions: Array.isArray(sub.questions) ? sub.questions : [],
          coding: Array.isArray(sub.coding) ? sub.coding : []
        })
      }
    }
    if (flatSubs.length > 0) {
      const { nodes, edges } = layoutNodesAsDag(flatSubs)
      return {
        roadmap: {
          schemaVersion: 2,
          fieldName,
          description: roadmap.description || '',
          webSources: Array.isArray(roadmap.webSources) ? roadmap.webSources : [],
          nodes,
          edges
        },
        migrated: true
      }
    }
  }

  return {
    roadmap: buildDynamicRoadmapForField(fieldName, fieldNodes),
    migrated: true
  }
}

/**
 * Membaca pohon file khusus direktori sources/ untuk panel Sumber -> File di halaman Roadmap
 */
export async function readFieldSourcesTree(workspacePath, fieldName = null) {
  const sourcesRoot = join(workspacePath, 'sources')
  if (!existsSync(sourcesRoot)) {
    return []
  }

  async function scanDir(currentDir) {
    if (!existsSync(currentDir)) return []
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    const visible = entries.filter((e) => !e.name.startsWith('.'))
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

  if (fieldName) {
    const fieldSourceDir = join(sourcesRoot, sanitizeFolder(fieldName))
    if (existsSync(fieldSourceDir)) {
      const fieldItems = await scanDir(fieldSourceDir)
      if (fieldItems.length > 0) {
        return fieldItems
      }
    }
  }

  return await scanDir(sourcesRoot)
}

/**
 * Menghitung progres penyelesaian sebuah node tunggal maupun keseluruhan roadmap
 */
export function computeNodeProgress(node) {
  const qs = Array.isArray(node?.questions) ? node.questions : []
  const cs = Array.isArray(node?.coding) ? node.coding : []
  const totalExercises = qs.length + cs.length

  if (totalExercises === 0) {
    return {
      completed: node?.completed ? 1 : 0,
      total: 1,
      pct: node?.completed ? 100 : 0
    }
  }

  let done = 0
  for (const q of qs) {
    if (q.completed) done += 1
  }
  for (const c of cs) {
    if (c.completed) done += 1
  }

  const pct = Math.round((done / totalExercises) * 100)
  return {
    completed: done,
    total: totalExercises,
    pct
  }
}

export function computeRoadmapProgress(roadmap) {
  const nodes = Array.isArray(roadmap?.nodes) ? roadmap.nodes : []
  if (nodes.length === 0) {
    return { completed: 0, total: 1 }
  }

  let completed = 0
  let total = 0
  for (const node of nodes) {
    const p = computeNodeProgress(node)
    completed += p.completed
    total += p.total
  }

  return {
    completed,
    total: Math.max(total, 1)
  }
}

/**
 * Menyinkronkan catatan nyata di workspace (notes/<Field>/) ke dalam node roadmap
 */
function syncWorkspaceNotesIntoRoadmap(roadmap, fieldNodes = []) {
  if (!roadmap || !Array.isArray(roadmap.nodes) || roadmap.nodes.length === 0 || !Array.isArray(fieldNodes)) {
    return roadmap
  }

  for (const wsNode of fieldNodes) {
    const cleanTitle = String(wsNode.title || '').trim()
    if (!cleanTitle) continue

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

/**
 * Memuat seluruh data roadmap DAG untuk setiap Field di Workspace
 */
export async function loadAllWorkspaceRoadmaps(workspacePath, fields = [], allNodes = []) {
  const savedMap = await readSavedRoadmaps(workspacePath)
  const result = {}
  let modified = false

  for (const f of fields) {
    const fieldName = typeof f === 'string' ? f : f?.name
    if (!fieldName) continue

    const fieldNodes = allNodes.filter((n) => n.field === fieldName)
    const { roadmap, migrated } = migrateLegacyRoadmapIfNeeded(savedMap[fieldName], fieldName, fieldNodes)

    if (migrated) {
      savedMap[fieldName] = roadmap
      modified = true
    }

    syncWorkspaceNotesIntoRoadmap(roadmap, fieldNodes)
    const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
    const progress = computeRoadmapProgress(roadmap)

    result[fieldName] = {
      ...roadmap,
      fieldName,
      fileSources,
      progress
    }
  }

  if (modified) {
    await writeSavedRoadmaps(workspacePath, savedMap)
  }

  return result
}

/**
 * Menyimpan pembaruan roadmap DAG untuk satu Field
 */
export async function saveWorkspaceFieldRoadmap(workspacePath, fieldName, updatedRoadmap) {
  if (!workspacePath || !fieldName || !updatedRoadmap) {
    throw new Error('Data roadmap bidang tidak lengkap.')
  }
  const savedMap = await readSavedRoadmaps(workspacePath)
  const toSave = {
    schemaVersion: 2,
    fieldName,
    description: updatedRoadmap.description || '',
    webSources: Array.isArray(updatedRoadmap.webSources) ? updatedRoadmap.webSources : [],
    nodes: Array.isArray(updatedRoadmap.nodes) ? updatedRoadmap.nodes : [],
    edges: Array.isArray(updatedRoadmap.edges) ? updatedRoadmap.edges : []
  }
  savedMap[fieldName] = toSave
  await writeSavedRoadmaps(workspacePath, savedMap)

  const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
  const progress = computeRoadmapProgress(toSave)

  return {
    ...toSave,
    fileSources,
    progress
  }
}

/**
 * Menyimpan struktur roadmap awal dari rencana pembelajaran AI (tanpa membuat file catatan otomatis)
 */
export async function saveFieldRoadmapFromPlan(workspacePath, fieldName, plan = null) {
  if (!workspacePath || !fieldName) {
    throw new Error('Workspace dan nama bidang wajib diisi.')
  }

  const savedMap = await readSavedRoadmaps(workspacePath)
  const existing = savedMap[fieldName]
  const slug = sanitizeFolder(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'field'
  const modules = Array.isArray(plan?.modules)
    ? plan.modules.filter((m) => m && String(m.title || '').trim())
    : []

  let roadmapObj = null

  if (modules.length > 0) {
    const rawItems = modules.map((m, idx) => {
      const cleanTitle = String(m.title).trim()
      const levelLower = String(m.level || '').toLowerCase()
      const difficulty =
        levelLower.includes('fondasi') || levelLower.includes('dasar') || idx === 0
          ? 'Mudah'
          : levelLower.includes('lanjutan') || idx === modules.length - 1
            ? 'Sulit'
            : 'Sedang'

      return {
        id: `${slug}_node_${idx}`,
        title: cleanTitle,
        level: String(m.level || 'Inti').trim(),
        description: String(m.description || '').trim(),
        completed: false,
        notes: [],
        questions: [
          {
            id: `q_${slug}_${idx}_1`,
            title: `Evaluasi Konsep ${cleanTitle}`,
            difficulty,
            completed: false
          }
        ],
        coding: []
      }
    })

    const { nodes, edges } = layoutNodesAsDag(rawItems)

    const nodeByTitle = new Map(nodes.map((n) => [String(n.title || '').toLowerCase(), n]))
    const edgeSet = new Set(edges.map((e) => `${e.source}->${e.target}`))
    modules.forEach((m, idx) => {
      const sourceNode = nodes[idx]
      if (!sourceNode || !Array.isArray(m.links)) return
      for (const targetTitle of m.links) {
        const targetNode = nodeByTitle.get(String(targetTitle || '').trim().toLowerCase())
        if (!targetNode || targetNode.id === sourceNode.id) continue
        const forwardKey = `${sourceNode.id}->${targetNode.id}`
        const reverseKey = `${targetNode.id}->${sourceNode.id}`
        if (!edgeSet.has(forwardKey) && !edgeSet.has(reverseKey)) {
          edgeSet.add(forwardKey)
          edges.push({
            id: `e_${sourceNode.id}_${targetNode.id}`,
            source: sourceNode.id,
            target: targetNode.id
          })
        }
      }
    })

    roadmapObj = {
      schemaVersion: 2,
      fieldName,
      description:
        String(plan?.seConnection || plan?.description || '').trim() ||
        `Peta pembelajaran terstruktur untuk menguasai ${fieldName} beserta penerapannya dalam rekayasa perangkat lunak.`,
      webSources:
        Array.isArray(existing?.webSources) && existing.webSources.length > 0
          ? existing.webSources
          : [
              {
                id: `web_${slug}_1`,
                title: `${fieldName} - Referensi Dokumentasi Teknis`,
                url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(fieldName)}`,
                domain: 'wikipedia.org/wiki/Special:Search'
              }
            ],
      nodes,
      edges
    }
  } else if (existing && existing.schemaVersion === 2 && Array.isArray(existing.nodes) && existing.nodes.length > 0) {
    roadmapObj = existing
  } else if (FIELD_ROADMAP_TEMPLATES[fieldName]) {
    const fresh = JSON.parse(JSON.stringify({ fieldName, ...FIELD_ROADMAP_TEMPLATES[fieldName] }))
    fresh.nodes = (fresh.nodes || []).map((n) => ({
      ...n,
      completed: false,
      notes: []
    }))
    if (plan?.seConnection) {
      fresh.description = String(plan.seConnection).trim()
    }
    roadmapObj = fresh
  } else {
    roadmapObj = buildDynamicRoadmapForField(fieldName, [])
    if (plan?.seConnection) {
      roadmapObj.description = String(plan.seConnection).trim()
    }
  }

  savedMap[fieldName] = roadmapObj
  await writeSavedRoadmaps(workspacePath, savedMap)
  return roadmapObj
}

/**
 * Mengimpor file eksternal ke dalam folder sources/<Field>/ di Workspace
 */
export async function importFilesToFieldSources(workspacePath, fieldName, sourceFilePaths = []) {
  if (!workspacePath || !fieldName) {
    throw new Error('Workspace dan nama bidang wajib diisi.')
  }
  const targetDir = join(workspacePath, 'sources', sanitizeFolder(fieldName))
  await fs.mkdir(targetDir, { recursive: true })

  const imported = []
  for (const srcPath of sourceFilePaths) {
    if (!srcPath || !existsSync(srcPath)) continue
    const fileName = basename(srcPath)
    const destPath = join(targetDir, fileName)
    await fs.copyFile(srcPath, destPath)
    imported.push(destPath)
  }

  const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
  return {
    importedCount: imported.length,
    fileSources
  }
}
