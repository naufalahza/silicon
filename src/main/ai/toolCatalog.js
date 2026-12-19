export const AI_TOOLS = [
  {
    name: 'web_search',
    description:
      'Mencari silabus perguruan tinggi, kurikulum terpercaya, dokumentasi teknis, dan referensi belajar eksternal di web terkait topik yang sedang dibahas.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Kata kunci pencarian teknis atau silabus akademis.'
        },
        max_results: {
          type: 'integer',
          description: 'Jumlah maksimal hasil pencarian (1 sampai 6, default 4).'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'read_workspace_files',
    description:
      'Melihat daftar bidang/catatan yang sudah ada di workspace atau membaca isi file catatan/sumber tertentu di dalam workspace.',
    parameters: {
      type: 'object',
      properties: {
        relative_path: {
          type: 'string',
          description:
            'Path relatif di dalam workspace (mis. "", "Note A.md", atau "Folder/Catatan.md"). Kosongkan untuk melihat daftar file dan folder di direktori utama workspace.'
        }
      }
    }
  },
  {
    name: 'ask_user_question',
    description:
      'Mengajukan SATU pertanyaan interaktif kepada pelajar (baik klarifikasi preferensi belajar maupun soal evaluasi pemahaman awal / probing) dengan pilihan jawaban terstruktur. Setelah memanggil fungsi ini, hentikan giliran dan tunggu jawaban pelajar.',
    parameters: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description:
            'Teks pertanyaan yang jelas, ringkas, dan fokus pada satu hal. Mendukung Markdown dan sintaks LaTeX ($...$ untuk inline, $$...$$ untuk blok). Jika memuat simbol, variabel, rumus, atau notasi matematika, WAJIB gunakan sintaks LaTeX secara langsung dan DILARANG membungkus $...$ di dalam backtick inline code atau blok kode.'
        },
        kind: {
          type: 'string',
          enum: ['preference', 'probing', 'clarification'],
          description:
            'Jenis pertanyaan: "preference" untuk preferensi belajar, "probing" untuk soal uji pemahaman awal, atau "clarification" untuk menanyakan spesifikasi latihan.'
        },
        badge: {
          type: 'string',
          description: 'Label pendek konteks pertanyaan, mis. "Preferensi Teknis" atau "Probing 1/5".'
        },
        options: {
          type: 'array',
          description:
            'Daftar opsi jawaban terstruktur minimal 2 opsi dengan jumlah bebas sesuai kebutuhan (mis. 2, 3, 4, 5, 6, 7, dst.; TIDAK dibatasi hanya 4 opsi). Untuk soal probing (kind="probing"), gunakan default 5 opsi (A, B, C, D, E) kecuali konteks soal membutuhkan jumlah opsi lain. Mendukung Markdown dan sintaks LaTeX ($...$) untuk simbol/rumus matematika — tulis $...$ langsung tanpa dibungkus backtick. Khusus untuk kind="probing", setiap opsi HANYA boleh berisi huruf/kode (key) dan jawaban singkat (title) — DILARANG menyertakan description atau penjelasan/petunjuk jawaban pada opsi.',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'Kode/huruf opsi, mis. A, B, C, D, E, F, dst.' },
              title: {
                type: 'string',
                description:
                  'Judul/isi utama opsi. Mendukung Markdown dan LaTeX ($...$). Gunakan LaTeX langsung tanpa backtick jika opsi memuat ekspresi/variabel matematika, mis. $V - 1$ sisi atau $O(n)$ (BUKAN `$O(n)$`). Untuk soal probing, buat ringkas, netral, dan seragam panjang/strukturnya antar seluruh opsi (variansi rendah; jawaban benar dilarang lebih panjang atau lebih spesifik daripada pengecoh) tanpa menyisipkan alasan atau petunjuk jawaban.'
              },
              description: {
                type: 'string',
                description:
                  'Penjelasan singkat opsional HANYA untuk kind="preference". DILARANG diisi untuk kind="probing" agar tidak membocorkan atau memberi petunjuk jawaban.'
              }
            },
            required: ['key', 'title']
          }
        },
        allow_custom: {
          type: 'boolean',
          description: 'Set true jika pelajar boleh mengetik jawaban kustom sendiri.'
        },
        custom_placeholder: {
          type: 'string',
          description: 'Teks placeholder untuk input jawaban kustom (mis. "Tulis pilihan custom..").'
        },
        show_idontknow: {
          type: 'boolean',
          description: 'Set true pada soal probing agar pelajar dapat memilih "Saya belum tahu bagian ini" tanpa menebak.'
        },
        correct_key: {
          type: 'string',
          description:
            'WAJIB diisi saat kind="probing": huruf/kode kunci jawaban yang benar (mis. "A", "B", "C", "D", "E", dst.) sesuai salah satu item di options agar sistem dapat langsung menampilkan evaluasi benar/salah setelah pelajar menjawab. Kosongkan untuk kind="preference" dan "clarification".'
        },
        explanation: {
          type: 'string',
          description:
            'Opsional untuk kind="probing": penjelasan singkat 1-2 kalimat mengapa jawaban tersebut benar untuk ditampilkan di kartu hasil probing (mendukung Markdown dan LaTeX $...$ langsung tanpa membungkusnya dengan backtick).'
        }
      },
      required: ['question', 'kind', 'options']
    }
  },
  {
    name: 'propose_topic_plan',
    description:
      'Menyusun dan menampilkan rancangan roadmap inkremental (umumnya 1 kelompok berisi 5–12 node materi spesifik) untuk bidang baru maupun tambahan topik pada bidang eksisting. Tidak membuat file catatan .md.',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama bidang/topik (gunakan nama bidang eksisting jika menambah kelompok topik baru).'
        },
        append: {
          type: 'boolean',
          description: 'Set true untuk menggabungkan ke draf sebelumnya pada thread ini.'
        },
        se_connection: {
          type: 'string',
          description: 'Penjelasan 1-2 kalimat kaitan bidang dengan Software Engineering.'
        },
        focus_summary: {
          type: 'string',
          description: 'Ringkasan topik fokus dan preferensi pelajar.'
        },
        baseline_summary: {
          type: 'string',
          description: 'Ringkasan pemahaman awal pelajar dari hasil probing.'
        },
        modules: {
          type: 'array',
          description: 'Daftar node materi spesifik dalam kelompok topik (disarankan 5–12 node per kelompok).',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Judul ringkas 3–7 kata untuk satu konsep spesifik.' },
              group: { type: 'string', description: 'Nama kelompok topik (2–4 kata).' },
              level: { type: 'string', description: 'Tahap: Fondasi | Inti | Terapan | Lanjutan.' },
              mastery: { type: 'string', enum: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI'] },
              description: { type: 'string', description: '1 kalimat padat konsep inti (tanpa daftar referensi).' },
              references: {
                type: 'array',
                description: '1–3 rujukan belajar (prioritaskan berkas workspace atau URL dari prompt pelajar).',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    source_kind: {
                      type: 'string',
                      enum: ['workspace', 'external'],
                      description: 'Gunakan "workspace" untuk berkas lokal workspace atau "external" untuk URL situs.'
                    },
                    workspace_path: {
                      type: 'string',
                      description: 'Path relatif berkas di workspace (wajib jika source_kind="workspace").'
                    },
                    locator: {
                      type: 'string',
                      description: 'Opsional: bagian spesifik sumber, mis. "Bab 12" atau "Slide 5-14".'
                    },
                    url: { type: 'string', description: 'URL https://... (untuk source_kind="external").' },
                    type: {
                      type: 'string',
                      description: 'File | Slide | Note | Article | Video | Docs | Book | Course | Blog | Paper.'
                    },
                    optional: { type: 'boolean' },
                    paid: { type: 'boolean' }
                  },
                  required: ['title']
                }
              },
              links: {
                type: 'array',
                items: { type: 'string' },
                description: 'Daftar judul node lanjutan yang bergantung pada node ini (asiklik).'
              }
            },
            required: ['title', 'group', 'level', 'mastery', 'description']
          }
        }
      },
      required: ['field_name', 'modules']
    }
  },
  {
    name: 'create_topic_field',
    description:
      'Menyimpan draf roadmap yang sudah disusun lewat propose_topic_plan ke workspace (membuat bidang baru atau menambahkan kelompok node secara inkremental ke bidang yang sudah ada) tanpa membuat file catatan .md.',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama bidang yang sama dengan draf di propose_topic_plan.'
        },
        se_connection: {
          type: 'string',
          description: 'Opsional: kaitan bidang dengan Software Engineering.'
        }
      },
      required: ['field_name']
    }
  },
  {
    name: 'write_topic_note',
    description:
      'Membuat atau memperbarui sebuah node catatan Markdown baru di dalam topik yang SUDAH ada (hanya tersedia setelah bidang terbentuk dan jika pelajar memintanya secara eksplisit).',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama topik/bidang tujuan.'
        },
        title: {
          type: 'string',
          description: 'Judul catatan node.'
        },
        mastery: {
          type: 'string',
          enum: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI']
        },
        summary: {
          type: 'string',
          description: 'Panduan belajar, poin penting yang perlu dipelajari, dan rekomendasi sumber referensi.'
        },
        links: {
          type: 'array',
          items: { type: 'string' },
          description: 'Judul node lain yang terkait.'
        }
      },
      required: ['field_name', 'title', 'summary']
    }
  },
  {
    name: 'create_practice_soal',
    description:
      'Menyimpan SATU latihan soal (soal langsung to-the-point atau soal teks panjang yang dapat memiliki beberapa lapis sub-soal dengan 4 tipe jawaban: Pilihan Ganda 5 opsi A-E, Isian Bilangan, Isian Singkat, atau Teks Markdown) atau latihan coding ke halaman Latihan workspace setelah detail relevan diklarifikasi dari pelajar. Tingkat kesulitan WAJIB berada di rentang 1 hingga 5 (AI DILARANG membuat kesulitan di atas 5).',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['questions', 'coding'],
          description:
            'Kategori latihan: "questions" untuk latihan soal (langsung atau teks panjang bersub-soal), atau "coding" untuk soal pemrograman.'
        },
        title: {
          type: 'string',
          description: 'Judul soal latihan yang ringkas, spesifik, dan jelas.'
        },
        field: {
          type: 'string',
          description: 'Opsional: nama bidang ilmu terkait (mis. Kalkulus, Algoritma & Struktur Data, Backend Engineering). Kosongkan jika latihan tidak terhubung ke bidang tertentu.'
        },
        subtopic: {
          type: 'string',
          description: 'Subtopik spesifik yang diujikan (mis. Turunan Parsial, Graf Berarah).'
        },
        difficulty: {
          type: 'integer',
          description:
            'Tingkat kesulitan STRICT antara 1 sampai 5 saja (1=Pengenalan Dasar, 2=Pemahaman Konsep, 3=Aplikasi Standar, 4=Analisis Mendalam, 5=Persiapan Ujian Sarjana). DILARANG melebihi 5.'
        },
        goal: {
          type: 'string',
          description: 'Tujuan pemahaman singkat dari latihan ini.'
        },
        source_notes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Opsional: path relatif catatan workspace yang dijadikan acuan.'
        },
        style: {
          type: 'string',
          enum: ['to_the_point', 'long_form'],
          description:
            'Untuk category="questions": "to_the_point" (soal langsung tanpa sub-soal) atau "long_form" (soal teks panjang dengan 1 atau beberapa lapis sub-soal).'
        },
        prompt: {
          type: 'string',
          description:
            'Wajib untuk category="questions": pernyataan soal utama atau paragraf konteks masalah (mendukung Markdown & rumus LaTeX $...$ langsung tanpa backtick).'
        },
        answer: {
          type: 'object',
          description: 'Untuk soal langsung (to_the_point tanpa sub_questions): spesifikasi jawaban utama.',
          properties: {
            type: {
              type: 'string',
              enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text']
            },
            options: {
              type: 'object',
              description:
                'Wajib untuk multiple_choice: TEPAT 5 opsi jawaban (A, B, C, D, E) dalam format Markdown valid (pakai `kode`, **tebal**, blok kode, atau $LaTeX$ secara konsisten) tanpa membocorkan kunci. Panjang, struktur kalimat, dan detail seluruh opsi wajib seragam (variansi rendah; jawaban benar dilarang lebih panjang). Semakin tinggi difficulty (1-5), perkecil variansi antar opsi benar dan salah.',
              properties: {
                A: { type: 'string' },
                B: { type: 'string' },
                C: { type: 'string' },
                D: { type: 'string' },
                E: { type: 'string' }
              }
            },
            hint: {
              type: 'string',
              description: 'Petunjuk format/satuan jawaban (wajib untuk numeric, opsional untuk short_text dan markdown_text).'
            }
          },
          required: ['type']
        },
        sub_questions: {
          type: 'array',
          description:
            'Untuk soal teks panjang / bertingkat (long_form): daftar sub-soal (mis. a, b, c). Setiap sub-soal memiliki "answer" ATAU "sub_questions" lapis berikutnya (mis. i, ii) secara rekursif.',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'Label sub-soal lapis 1 (mis. "a", "b", "c").' },
              prompt: { type: 'string', description: 'Pertanyaan atau konteks sub-soal (Markdown & LaTeX $...$).' },
              answer: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text'] },
                  options: {
                    type: 'object',
                    description:
                      'Wajib untuk multiple_choice: TEPAT 5 opsi jawaban (A, B, C, D, E) dalam format Markdown valid dengan panjang, struktur, dan detail seragam (variansi rendah; makin ketat di difficulty 1-5).',
                    properties: {
                      A: { type: 'string' },
                      B: { type: 'string' },
                      C: { type: 'string' },
                      D: { type: 'string' },
                      E: { type: 'string' }
                    }
                  },
                  hint: { type: 'string' }
                },
                required: ['type']
              },
              sub_questions: {
                type: 'array',
                description: 'Opsional: sub-sub-soal lapis ke-2 (mis. "i", "ii", "iii").',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    prompt: { type: 'string' },
                    answer: {
                      type: 'object',
                      properties: {
                        type: { type: 'string', enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text'] },
                        options: {
                          type: 'object',
                          properties: {
                            A: { type: 'string' },
                            B: { type: 'string' },
                            C: { type: 'string' },
                            D: { type: 'string' },
                            E: { type: 'string' }
                          }
                        },
                        hint: { type: 'string' }
                      },
                      required: ['type']
                    },
                    sub_questions: {
                      type: 'array',
                      description: 'Opsional: sub-soal lapis ke-3 (mis. "1", "2").',
                      items: {
                        type: 'object',
                        properties: {
                          label: { type: 'string' },
                          prompt: { type: 'string' },
                          answer: {
                            type: 'object',
                            properties: {
                              type: { type: 'string', enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text'] },
                              options: {
                                type: 'object',
                                properties: {
                                  A: { type: 'string' },
                                  B: { type: 'string' },
                                  C: { type: 'string' },
                                  D: { type: 'string' },
                                  E: { type: 'string' }
                                }
                              },
                              hint: { type: 'string' }
                            },
                            required: ['type']
                          }
                        },
                        required: ['prompt']
                      }
                    }
                  },
                  required: ['prompt']
                }
              }
            },
            required: ['prompt']
          }
        },
        coding_mode: {
          type: 'string',
          enum: ['implementation', 'debugging'],
          description:
            'Khusus category="coding": "implementation" (Implementasi Solusi: melengkapi kode template untuk algoritma, struktur data, atau desain + test case) atau "debugging" (Debugging: kode bermasalah yang harus diidentifikasi akar bug-nya pada tahap 1 baru diperbaiki pada tahap 2).'
        },
        language_mode: {
          type: 'string',
          enum: ['restricted', 'free'],
          description:
            'Khusus category="coding": "free" (membebaskan bahasa pemrograman, cocok untuk algoritma/struktur data agnostik bahasa) atau "restricted" (membatasi ke bahasa tertentu, cocok untuk latihan bahasa spesifik & wajib untuk Debugging).'
        },
        allowed_languages: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Opsional untuk category="coding" saat language_mode="restricted": daftar bahasa yang diizinkan (misal ["Python"] atau ["C++", "Rust"]).'
        },
        language: {
          type: 'string',
          description:
            'Wajib untuk category="coding": bahasa pemrograman aktif awal (Python, JavaScript, TypeScript, C++, C, Go, Java, Rust). Opsional untuk category="questions": isi nama bahasa pemrograman bila soal spesifik menguji bahasa tersebut, atau kosongkan "" bila agnostik bahasa.'
        },
        description_markdown: {
          type: 'string',
          description:
            'Wajib untuk category="coding": deskripsi masalah lengkap dalam Markdown (Latar Belakang/Spesifikasi, Format Input, Format Output, dan Batasan). Jangan menulis ulang contoh Input/Output di sini karena test_cases yang tidak tersembunyi sudah ditampilkan terpisah oleh antarmuka.'
        },
        starter_code: {
          type: 'string',
          description:
            'Wajib untuk category="coding" (jika tidak memakai files[]): kerangka kode awal (untuk mode implementation, tanpa solusi) ATAU kode bermasalah yang mengandung 1-2 bug tersembunyi (untuk mode debugging). WAJIB menyertakan komentar penanda bagian yang tidak boleh diubah (seperti "# Jangan ubah bagian di atas baris ini" / "# Jangan ubah bagian di bawah baris ini" untuk Python, atau "// ..." untuk bahasa bergaya C) dan type hint eksplisit pada fungsi, parameter, return type, dan variabel kunci (mis. Python nama_variabel: tipe_data, JavaScript JSDoc @param/@returns), terutama untuk bahasa dynamically-typed.'
        },
        files: {
          type: 'array',
          description:
            'Opsional untuk category="coding" (wajib jika tantangan melibatkan >1 file kode seperti modul/header terpisah atau file pembantu/harness read_only: true): daftar file kode yang terlibat.',
          items: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                description: 'Nama file relatif, mis. "main.py", "helper.py", "main_test.py".'
              },
              content: {
                type: 'string',
                description: 'Isi awal file kode.'
              },
              read_only: {
                type: 'boolean',
                description: 'true jika file terkunci (read-only) dan tidak boleh diedit pelajar.'
              },
              is_entry: {
                type: 'boolean',
                description: 'true untuk file utama yang dieksekusi.'
              }
            },
            required: ['name', 'content']
          }
        },
        bug_identification: {
          type: 'object',
          description:
            'WAJIB untuk category="coding" saat coding_mode="debugging": pertanyaan tahap 1 untuk mengidentifikasi akar penyebab bug sebelum editor terbuka untuk mengedit kode.',
          properties: {
            type: {
              type: 'string',
              enum: ['markdown_text', 'multiple_choice', 'short_text'],
              description: 'Tipe jawaban identifikasi bug.'
            },
            prompt: {
              type: 'string',
              description: 'Pertanyaan identifikasi akar bug pada kode (mendukung Markdown & $LaTeX$).'
            },
            options: {
              type: 'object',
              description:
                'WAJIB tepat 5 opsi A-E jika type="multiple_choice", dalam format Markdown valid dengan panjang, struktur, dan detail seragam (variansi rendah; makin ketat di difficulty 1-5).',
              properties: {
                A: { type: 'string' },
                B: { type: 'string' },
                C: { type: 'string' },
                D: { type: 'string' },
                E: { type: 'string' }
              }
            },
            hint: { type: 'string' }
          },
          required: ['prompt']
        },
        hints: {
          type: 'array',
          items: { type: 'string' },
          description: 'Opsional untuk category="coding": 1-3 petunjuk pendekatan.'
        },
        test_cases: {
          type: 'array',
          description: 'Wajib untuk category="coding": minimal 4 test case (2 visible is_hidden=false, 2 hidden is_hidden=true).',
          items: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              input: { type: 'string' },
              expected_output: { type: 'string' },
              is_hidden: { type: 'boolean' }
            },
            required: ['input', 'expected_output']
          }
        }
      },
      required: ['category', 'title', 'field', 'difficulty']
    }
  }
]
