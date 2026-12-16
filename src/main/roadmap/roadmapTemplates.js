export const ROADMAP_SCHEMA_VERSION = 4

export const KNOWN_REFERENCE_CATALOG = [
  {
    patterns: ['mit 18.01', '18.01'],
    title: 'MIT 18.01 Single Variable Calculus (OCW)',
    url: 'https://ocw.mit.edu/courses/18-01sc-single-variable-calculus-fall-2010/',
    type: 'Course'
  },
  {
    patterns: ['mit 18.02', '18.02'],
    title: 'MIT 18.02 Multivariable Calculus (OCW)',
    url: 'https://ocw.mit.edu/courses/18-02sc-multivariable-calculus-fall-2010/',
    type: 'Course'
  },
  {
    patterns: ['mit 18.06', '18.06'],
    title: 'MIT 18.06 Linear Algebra (Gilbert Strang)',
    url: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
    type: 'Course'
  },
  {
    patterns: ['mit 6.006', '6.006'],
    title: 'MIT 6.006 Introduction to Algorithms',
    url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/',
    type: 'Course'
  },
  {
    patterns: ['mit 6.042', '6.042'],
    title: 'MIT 6.042J Mathematics for Computer Science',
    url: 'https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/',
    type: 'Course'
  },
  {
    patterns: ['essence of calculus', '3blue1brown calculus'],
    title: '3Blue1Brown: Essence of Calculus',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDMsr9K-rj53DwVRMYO3t5Yr',
    type: 'Video'
  },
  {
    patterns: ['essence of linear algebra', '3blue1brown linear algebra'],
    title: '3Blue1Brown: Essence of Linear Algebra',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab',
    type: 'Video'
  },
  {
    patterns: ['3blue1brown neural', 'neural networks 3blue1brown'],
    title: '3Blue1Brown: Neural Networks & Backpropagation',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi',
    type: 'Video'
  },
  {
    patterns: ['stewart calculus', 'james stewart'],
    title: 'James Stewart — Calculus: Early Transcendentals',
    url: 'https://openlibrary.org/search?q=Stewart+Calculus',
    type: 'Book'
  },
  {
    patterns: ["paul's online math", 'pauls online math', 'lamar calculus'],
    title: "Paul's Online Math Notes",
    url: 'https://tutorial.math.lamar.edu/',
    type: 'Article'
  },
  {
    patterns: ['khan academy'],
    title: 'Khan Academy — Calculus & Mathematics',
    url: 'https://www.khanacademy.org/math',
    type: 'Course'
  },
  {
    patterns: ['cp-algorithms', 'cp algorithms'],
    title: 'CP-Algorithms — Algorithms & Data Structures',
    url: 'https://cp-algorithms.com/',
    type: 'Article'
  },
  {
    patterns: ['cppreference'],
    title: 'cppreference.com — C++ Standard Reference',
    url: 'https://en.cppreference.com/w/cpp',
    type: 'Docs'
  },
  {
    patterns: ['learncpp'],
    title: 'LearnCpp.com — Modern C++ Guide',
    url: 'https://www.learncpp.com/',
    type: 'Article'
  },
  {
    patterns: ['core guidelines', 'cppcoreguidelines'],
    title: 'C++ Core Guidelines (Stroustrup & Sutter)',
    url: 'https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines',
    type: 'Docs'
  },
  {
    patterns: ['python docs', 'docs.python.org'],
    title: 'Python 3 Official Documentation',
    url: 'https://docs.python.org/3/',
    type: 'Docs'
  },
  {
    patterns: ['real python'],
    title: 'Real Python — Tutorials & Deep Dives',
    url: 'https://realpython.com/',
    type: 'Article'
  },
  {
    patterns: ['cs61c', 'uc berkeley cs61c'],
    title: 'UC Berkeley CS61C — Computer Architecture',
    url: 'https://cs61c.org/',
    type: 'Course'
  },
  {
    patterns: ['patterson', 'hennessy'],
    title: 'Patterson & Hennessy — Computer Organization and Design',
    url: 'https://openlibrary.org/search?q=Computer+Organization+and+Design+Patterson+Hennessy',
    type: 'Book'
  },
  {
    patterns: ['clrs', 'introduction to algorithms'],
    title: 'CLRS — Introduction to Algorithms',
    url: 'https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/',
    type: 'Book'
  },
  {
    patterns: ['visualgo'],
    title: 'VisuAlgo — Visualisasi Struktur Data & Algoritma',
    url: 'https://visualgo.net/',
    type: 'Article'
  },
  {
    patterns: ['mdn web docs', 'developer.mozilla'],
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/',
    type: 'Docs'
  },
  {
    patterns: ['ostep', 'three easy pieces'],
    title: 'Operating Systems: Three Easy Pieces (OSTEP)',
    url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/',
    type: 'Book'
  },
  {
    patterns: ['postgresql docs', 'postgres docs'],
    title: 'PostgreSQL Official Documentation',
    url: 'https://www.postgresql.org/docs/current/',
    type: 'Docs'
  },
  {
    patterns: ['mit 6.824', '6.824'],
    title: 'MIT 6.824 Distributed Systems',
    url: 'https://pdos.csail.mit.edu/6.824/',
    type: 'Course'
  }
]

export const FIELD_ROADMAP_TEMPLATES = {
  'Struktur Data dan Algoritma': {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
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
        group: 'Arrays & Sliding Window',
        description: 'Memahami penyimpanan elemen kontigu pada array dinamis, fungsi hash, dan resolusi kolisi untuk pencarian O(1).',
        position: { x: 250, y: 20 },
        completed: true,
        references: [{"id":"ref_dsa_ah_1","title":"CP-Algorithms: Hash Tables & Polynomial Hashing","url":"https://cp-algorithms.com/string/string-hashing.html","type":"Article","completed":true},{"id":"ref_dsa_ah_2","title":"MIT 6.006 Lecture 4: Hashing","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":true}],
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
        group: 'Arrays & Sliding Window',
        description: 'Teknik optimasi iterasi menggunakan dua indeks bergerak pada array atau string terurut untuk menekan kompleksitas waktu.',
        position: { x: 110, y: 155 },
        completed: true,
        references: [{"id":"ref_dsa_tp_1","title":"CP-Algorithms: Two Pointers Method","url":"https://cp-algorithms.com/","type":"Article","completed":true}],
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
        group: 'Stack & Linked List',
        description: 'Struktur data LIFO untuk pelacakan state, evaluasi ekspresi aritmatika, serta pola monotonic stack pada masalah rentang.',
        position: { x: 375, y: 155 },
        completed: false,
        references: [{"id":"ref_dsa_st_1","title":"CP-Algorithms: Minimum Stack / Queue","url":"https://cp-algorithms.com/data_structures/stack_queue_modification.html","type":"Article","completed":false},{"id":"ref_dsa_st_2","title":"VisuAlgo: Linked List, Stack & Queue","url":"https://visualgo.net/en/list","type":"Article","optional":true,"completed":false}],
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
        group: 'Arrays & Sliding Window',
        description: 'Algoritma pencarian logaritmik pada data terurut beserta teknik binary search pada ruang jawaban (answer space).',
        position: { x: -30, y: 295 },
        completed: false,
        references: [{"id":"ref_dsa_bs_1","title":"CP-Algorithms: Binary Search","url":"https://cp-algorithms.com/num_methods/binary_search.html","type":"Article","completed":false},{"id":"ref_dsa_bs_2","title":"MIT 6.006: Sorting & Binary Search","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":false}],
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
        group: 'Arrays & Sliding Window',
        description: 'Pola pemrosesan subarray atau substring berkelanjutan ukuran tetap maupun dinamis dalam satu kali lintasan.',
        position: { x: 215, y: 295 },
        completed: false,
        references: [{"id":"ref_dsa_sw_1","title":"VisuAlgo: Array & Sliding Window Patterns","url":"https://visualgo.net/en","type":"Article","completed":false}],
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
        group: 'Stack & Linked List',
        description: 'Struktur data berbasis node dan pointer untuk manipulasi memori dinamis, deteksi siklus, dan implementasi LRU Cache.',
        position: { x: 460, y: 295 },
        completed: false,
        references: [{"id":"ref_dsa_ll_1","title":"Stanford CS106B: Linked Lists & Pointers","url":"https://web.stanford.edu/class/cs106b/","type":"Course","completed":false}],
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
        group: 'Pohon & Graf',
        description: 'Representasi data hierarkis, traversal pohon biner (DFS/BFS), serta penyeimbangan tinggi pada AVL dan Red-Black Tree.',
        position: { x: 215, y: 435 },
        completed: false,
        references: [{"id":"ref_dsa_tr_1","title":"MIT 6.006: Binary Trees & AVL Trees","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":false},{"id":"ref_dsa_tr_2","title":"VisuAlgo: Binary Search Tree & AVL","url":"https://visualgo.net/en/bst","type":"Article","optional":true,"completed":false}],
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
        group: 'Pohon & Graf',
        description: 'Struktur priority queue berbasis binary heap untuk pengambilan elemen ekstrem dan penggabungan aliran data terurut.',
        position: { x: 80, y: 570 },
        completed: false,
        references: [{"id":"ref_dsa_hp_1","title":"VisuAlgo: Binary Heap & Priority Queue","url":"https://visualgo.net/en/heap","type":"Article","completed":false}],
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
        group: 'Pohon & Graf',
        description: 'Pemodelan relasi jaringan, penelusuran BFS/DFS, pengurutan topologis DAG, serta pencarian lintasan terpendek.',
        position: { x: 350, y: 570 },
        completed: false,
        references: [{"id":"ref_dsa_gr_1","title":"CP-Algorithms: BFS, DFS & Dijkstra","url":"https://cp-algorithms.com/graph/breadth-first-search.html","type":"Article","completed":false},{"id":"ref_dsa_gr_2","title":"MIT 6.006: Graph Traversal & Shortest Paths","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":false}],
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
    schemaVersion: ROADMAP_SCHEMA_VERSION,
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
        group: 'Fondasi & Kontrol',
        description: 'Memahami tahapan preprocessing, kompilasi, linking, serta konfigurasi compiler GCC/Clang dan sistem build CMake.',
        position: { x: 250, y: 20 },
        completed: true,
        references: [{"id":"ref_cpp_in_1","title":"cppreference: Preprocessor Directives","url":"https://en.cppreference.com/w/cpp/preprocessor","type":"Docs","completed":true},{"id":"ref_cpp_in_2","title":"LearnCpp: Compiler, Linker & Build Basics","url":"https://www.learncpp.com/cpp-tutorial/introduction-to-the-compiler-linker-and-libraries/","type":"Article","completed":true}],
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
        group: 'Fondasi & Kontrol',
        description: 'Menguasai sistem tipe statis C++, aturan promosi tipe, integer overflow, kontrol alur, dan manipulasi bitwise.',
        position: { x: 110, y: 155 },
        completed: true,
        references: [{"id":"ref_cpp_to_1","title":"LearnCpp: Fundamental Data Types & Bit Manipulation","url":"https://www.learncpp.com/cpp-tutorial/bit-manipulation-with-bitwise-operators-and-bit-masks/","type":"Article","completed":true}],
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
        group: 'Memori & Kepemilikan',
        description: 'Memahami tata letak memori stack vs heap, penggunaan pointer dan reference, serta pencegahan dangling pointer.',
        position: { x: 375, y: 155 },
        completed: false,
        references: [{"id":"ref_cpp_mem_1","title":"LearnCpp: Pointers, References & Dynamic Memory","url":"https://www.learncpp.com/cpp-tutorial/introduction-to-pointers/","type":"Article","completed":false},{"id":"ref_cpp_mem_2","title":"C++ Core Guidelines: Resource Management","url":"https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines#S-resource","type":"Docs","completed":false}],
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
        group: 'Memori & Kepemilikan',
        description: 'Menerapkan idiom RAII dan kepemilikan memori eksklusif otomatis dengan std::unique_ptr beserta custom deleter.',
        position: { x: -30, y: 295 },
        completed: false,
        references: [{"id":"ref_cpp_up_1","title":"cppreference: std::unique_ptr","url":"https://en.cppreference.com/w/cpp/memory/unique_ptr","type":"Docs","completed":false}],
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
        group: 'Memori & Kepemilikan',
        description: 'Mengoptimalkan transfer sumber daya tanpa penyalinan (zero-copy) melalui rvalue reference, std::move, dan Rule of Five.',
        position: { x: 215, y: 295 },
        completed: false,
        references: [{"id":"ref_cpp_mv_1","title":"cppreference: Move Constructors & std::move","url":"https://en.cppreference.com/w/cpp/utility/move","type":"Docs","completed":false},{"id":"ref_cpp_mv_2","title":"CppCon: Understanding Move Semantics","url":"https://www.youtube.com/results?search_query=CppCon+move+semantics+value+categories","type":"Video","optional":true,"completed":false}],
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
        group: 'STL & Metaprogramming',
        description: 'Memanfaatkan container standar (vector, deque, map), iterator, dan algoritma STL untuk pemrosesan data efisien.',
        position: { x: 460, y: 295 },
        completed: false,
        references: [{"id":"ref_cpp_stl_1","title":"Microsoft DevBlogs: Inside STL Vector","url":"https://devblogs.microsoft.com/oldnewthing/","type":"Blog","completed":false},{"id":"ref_cpp_stl_2","title":"cppreference: Containers & Algorithms Library","url":"https://en.cppreference.com/w/cpp/container","type":"Docs","completed":false}],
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
        group: 'STL & Metaprogramming',
        description: 'Menulis kode generik type-safe dengan template, evaluasi waktu kompilasi (constexpr), dan constraint C++20 Concepts.',
        position: { x: 215, y: 435 },
        completed: false,
        references: [{"id":"ref_cpp_tp_1","title":"cppreference: Constraints & Concepts (C++20)","url":"https://en.cppreference.com/w/cpp/language/constraints","type":"Docs","completed":false}],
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
    schemaVersion: ROADMAP_SCHEMA_VERSION,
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
        group: 'Inti & Model Data',
        description: 'Menguasai sintaks inti Python, perbedaan objek mutable vs immutable, serta manipulasi struktur data built-in.',
        position: { x: 230, y: 20 },
        completed: true,
        references: [{"id":"ref_py_co_1","title":"Python Docs: Built-in Types & Data Structures","url":"https://docs.python.org/3/library/stdtypes.html","type":"Docs","completed":true}],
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
        group: 'Inti & Model Data',
        description: 'Memahami protokol objek Python melalui dunder methods (__iter__, __enter__), descriptor, dan optimasi __slots__.',
        position: { x: 95, y: 155 },
        completed: false,
        references: [{"id":"ref_py_dm_1","title":"Python Docs: Data Model & Special Methods","url":"https://docs.python.org/3/reference/datamodel.html","type":"Docs","completed":false},{"id":"ref_py_dm_2","title":"Fluent Python (Luciano Ramalho)","url":"https://openlibrary.org/search?q=Fluent+Python+Luciano+Ramalho","type":"Book","optional":true,"paid":true,"completed":false}],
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
        group: 'Inti & Model Data',
        description: 'Menerapkan higher-order functions, lexical closure, dan pola decorator untuk membungkus serta memodifikasi perilaku fungsi.',
        position: { x: 365, y: 155 },
        completed: false,
        references: [{"id":"ref_py_dc_1","title":"Real Python: Primer on Python Decorators","url":"https://realpython.com/primer-on-python-decorators/","type":"Article","completed":false}],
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
        group: 'Konkurensi & Runtime',
        description: 'Mengelola konkurensi I/O non-blocking berbasis event loop, coroutine async/await, dan penjadwalan task asinkron.',
        position: { x: 95, y: 295 },
        completed: false,
        references: [{"id":"ref_py_as_1","title":"Python Docs: asyncio — Asynchronous I/O","url":"https://docs.python.org/3/library/asyncio.html","type":"Docs","completed":false},{"id":"ref_py_as_2","title":"Real Python: Async IO in Python Walkthrough","url":"https://realpython.com/async-io-python/","type":"Article","completed":false}],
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
        group: 'Konkurensi & Runtime',
        description: 'Memahami manajemen memori CPython (reference counting & GC), dampak Global Interpreter Lock, dan multiprocessing.',
        position: { x: 365, y: 295 },
        completed: false,
        references: [{"id":"ref_py_gl_1","title":"Real Python: What is the Python GIL?","url":"https://realpython.com/python-gil/","type":"Article","completed":false}],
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
    schemaVersion: ROADMAP_SCHEMA_VERSION,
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
        group: 'Logika & Set Instruksi',
        description: 'Memahami gerbang logika, rangkaian kombinasional dan sekuensial, serta perancangan Arithmetic Logic Unit (ALU).',
        position: { x: 230, y: 20 },
        completed: true,
        references: [{"id":"ref_oak_al_1","title":"UC Berkeley CS61C: Number Representation & Combinational Logic","url":"https://cs61c.org/","type":"Course","completed":true}],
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
        group: 'Logika & Set Instruksi',
        description: 'Mempelajari antarmuka perangkat keras-perangkat lunak melalui Instruction Set Architecture, register, dan calling convention.',
        position: { x: 95, y: 155 },
        completed: true,
        references: [{"id":"ref_oak_is_1","title":"Patterson & Hennessy: Instructions — Language of the Computer","url":"https://openlibrary.org/search?q=Computer+Organization+and+Design+Patterson+Hennessy","type":"Book","completed":true}],
        notes: [{ id: 'n_oak_asm', title: 'ISA & Assembly' }],
        questions: [
          { id: 'q_oak_2', title: 'Calling Convention & Stack Frame', difficulty: 'Sedang', completed: true }
        ],
        coding: []
      },
      {
        id: 'oak_mips',
        title: 'MIPS Architecture',
        group: 'Logika & Set Instruksi',
        description: 'Menguasai format pengkodean instruksi biner R-Type, I-Type, dan J-Type serta mode pengalamatan arsitektur MIPS.',
        position: { x: 365, y: 155 },
        completed: false,
        references: [{"id":"ref_oak_mp_1","title":"UC Berkeley CS61C: MIPS Green Sheet Reference","url":"https://inst.eecs.berkeley.edu/~cs61c/resources/MIPS_Green_Sheet.pdf","type":"Docs","completed":false}],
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
        group: 'Mikroarsitektur & Pipeline',
        description: 'Merancang jalur aliran data prosesor (datapath) beserta sinyal kontrol untuk eksekusi single-cycle dan multi-cycle.',
        position: { x: 95, y: 295 },
        completed: false,
        references: [{"id":"ref_oak_dp_1","title":"UC Berkeley CS61C: Single-Cycle CPU & Datapath","url":"https://cs61c.org/","type":"Course","completed":false}],
        notes: [{ id: 'n_oak_dp', title: 'Mikroarsitektur & Datapath' }],
        questions: [
          { id: 'q_oak_4', title: 'Sinyal Control Unit Single-Cycle vs Multi-Cycle', difficulty: 'Sedang', completed: false }
        ],
        coding: []
      },
      {
        id: 'oak_pipeline',
        title: 'Pipelining 5-Tahap',
        group: 'Mikroarsitektur & Pipeline',
        description: 'Meningkatkan throughput instruksi melalui pipelining 5-tahap, data forwarding, dan penanganan pipeline hazard.',
        position: { x: 365, y: 295 },
        completed: false,
        references: [{"id":"ref_oak_pp_1","title":"UC Berkeley CS61C: Pipelining & Hazard Detection","url":"https://cs61c.org/","type":"Course","completed":false}],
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
