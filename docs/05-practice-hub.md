> [← 04 — Field & Roadmap DAG](./04-fields-and-roadmap.md) · **05 — Practice Hub** · [Berikutnya: 06 — Sistem AI, ACP, & MCP →](./06-ai-system-and-acp-mcp.md)

# 05 — Practice Hub: Latihan Soal & Latihan Coding

Dokumen ini menjelaskan subsistem **Practice Hub** yang menyediakan dua lingkungan latihan terintegrasi—**Latihan Soal** (rekursif multi-lapis dengan 4 tipe jawaban) dan **Latihan Coding** (editor **Monaco** dengan mode Implementasi & Debugging 2-tahap)—beserta skala kesulitan `1–10`, evaluator matematika AST aman, dan sandbox eksekutor kode 8 bahasa.

---

## Ringkasan untuk Pengguna

- **Latihan Soal Terstruktur:** Kerjakan soal singkat (*to-the-point*) maupun soal uraian panjang (*long-form*) dengan sub-soal bertingkat (`a → i → 1`), dilengkapi ruang proses pengerjaan, petunjuk bertahap, serta verifikasi instan untuk Pilihan Ganda dan Isian Bilangan.
- **Latihan Coding ala IDE:** Tulis solusi di **Monaco Editor** (dengan *formatting* otomatis dan tema Atom One Dark/Light), jalankan test case publik atau *custom stdin*, lalu submit untuk diuji terhadap *hidden test cases* dan menerima review AI.
- **Mode Debugging 2-Tahap:** Melatih keterampilan *debugging* nyata—Anda harus mengidentifikasi akar penyebab bug terlebih dahulu sebelum editor kode terbuka untuk diperbaiki.

---

## 1. Skala Kesulitan `1–10` & Pembatasan AI

Mengacu pada [`../notebook-app/app-spec.md`](../notebook-app/app-spec.md) dan `src/main/practiceService.js`:

```mermaid
flowchart LR
  subgraph Normal["Level 1 - 5 (Normal | Diizinkan untuk AI)"]
    L1["Level 1\nElementer / Langsung dari Catatan"]
    L3["Level 3\nPenerapan Konsep Standar"]
    L5["Level 5\nPersiapan Ujian Tingkat Sarjana"]
  end

  subgraph Masokis["Level 6 - 10 (Masokis I - V | Khusus Sumber Manusia / OCR)"]
    L6["Level 6 - 8\nKompleks / Lanjutan"]
    L10["Level 10\nSetara Olimpiade Internasional"]
  end

  AI["Generator AI\n(clampAiPracticeDifficulty)"] -->|"Cap Ketat MAX = 5"| Normal
  Human["Impor Soal Manusia / OCR"] --> Normal
  Human --> Masokis
```

> [!IMPORTANT]
> Fungsi `clampAiPracticeDifficulty()` di backend menegakkan `MAX_AI_PRACTICE_DIFFICULTY = 5` secara ketat pada seluruh soal yang dibuat oleh AI. Soal tingkat `6–10` tidak pernah dihasilkan oleh AI dan hanya berasal dari impor sumber buatan manusia atau OCR.

---

## 2. Penyimpanan Kanonis JSON (`schemaVersion: 1`)

Seluruh berkas latihan tersimpan di bawah `.silicon/practice/` (`src/main/utils/practiceStorage.js` & `src/main/utils/practiceJson.js`), tersembunyi dari File Tree dan dipisahkan dari indeks catatan.

### A. Latihan Soal (`.silicon/practice/questions/<slug>.json`)
- **Gaya Soal:** `to_the_point` atau `long_form`.
- **Pohon Rekursif `sub_questions`:** Penomoran otomatis per kedalaman: kedalaman 1 (`a, b, c`), kedalaman 2 (`i, ii, iii`), kedalaman 3 (`1, 2, 3`), kedalaman 4+ (`(a), (b)`).
- **4 Tipe Jawaban:**
  1. `multiple_choice` — Opsi pilihan ganda (default **5 opsi `A`–`E`**, atau **2 opsi untuk Benar/Salah**).
  2. `numeric` — Bilangan integer, desimal (`.` / `,`), negatif, notasi ilmiah, dan pecahan `a/b` (`parseStudentNumericInput`).
  3. `short_text` — Jawaban teks singkat.
  4. `markdown_text` — Jawaban teks panjang berformat Markdown + LaTeX (tab Tulis/Pratinjau).
- **Proses Pengerjaan:** Setiap soal/sub-soal menyediakan ruang pencatatan proses pengerjaan sebelum submit.

### B. Latihan Coding (`.silicon/practice/coding/<slug>/problem.json` + `solutions/`)
- **8 Bahasa Kanonis (`practiceParser.js`):** `Python` (`solution.py`), `JavaScript` (`solution.js`), `TypeScript` (`solution.ts`), `C++` (`solution.cpp`), `C` (`solution.c`), `Go` (`main.go`), `Java` (`Main.java`), `Rust` (`main.rs`).
- **Mode Bahasa:** `restricted` (terbatas pada bahasa tertentu sesuai soal) atau `free` (pelajar bebas memilih dan berganti bahasa melalui `switchCodingLanguage`).
- **Migrasi Legacy & Cache:** Berkas Markdown lama (`~~~question`, `~~~coding-spec`, `_solutions/`) dimigrasikan satu kali saat pembukaan workspace oleh `migrateLegacyPracticeDirectory()`. `listPracticeItems()` bersifat murni **read-only** dengan cache LRU summary hingga 2000 entri (`filePath + mtimeMs + size`, konkurensi baca 16).

---

## 3. State Machine Mode Debugging 2-Tahap

Pada Latihan Coding bertipe `coding_mode: "debugging"`, `CodingPracticeWorkspace.svelte` menerapkan gerbang 2-tahap yang tidak pernah mengunci balik setelah terbuka (`unlocked: true`):

```mermaid
stateDiagram-v2
  [*] --> Stage1_IdentifyBug : "bugIdentification.enabled == true && unlocked == false"
  [*] --> Stage2_FixCode : "mode == implementation || unlocked == true"

  Stage1_IdentifyBug --> Stage1_IdentifyBug : "Jawaban identifikasi salah (coba lagi + feedback)"
  Stage1_IdentifyBug --> Stage2_FixCode : "evaluateBugIdentification() benar -> unlocked = true"

  Stage2_FixCode --> RunningPublicTests : "Klik Run (runCodingTests)"
  RunningPublicTests --> Stage2_FixCode : "Hasil test publik / custom stdin"

  Stage2_FixCode --> SubmittingAll : "Klik Submit (submitCodingSolution)"
  SubmittingAll --> Solved : "Semua test publik & hidden lulus"
  SubmittingAll --> Stage2_FixCode : "Ada test gagal (hidden detail disensor)"
```

---

## 4. Evaluasi Matematika AST Aman (`src/main/utils/mathEvaluator.js`)

Untuk memverifikasi soal bertipe `numeric` secara deterministik, AI dapat menyertakan ekspresi `computationJs`. **Silicon melarang keras `node:vm`, `eval()`, atau `new Function()`.**

`evaluateSafeMathScript(script)` menjalankan tokenizer + parser + interpreter AST JavaScript subset murni dengan batas ketat:
- `MAX_SOURCE_LENGTH = 4096` karakter
- `MAX_TOKENS = 1000`, `MAX_AST_NODES = 512`, `MAX_AST_DEPTH = 48` (termasuk `parseUnary` & `parseExponentiation`)
- `MAX_STATEMENTS = 64`, `MAX_VARIABLES = 64`, maks. `32` argumen per panggilan fungsi
- Hanya mengizinkan fungsi/konstanta `Math.*` serta `Number`, `parseFloat`, `parseInt`, `isFinite`, `isNaN`; menolak nilai boolean pada `ReturnStmt`.

---

## 5. Sandbox Runner Kode Multi-Bahasa (`src/main/practice/codingRunner.js`)

Saat pelajar menjalankan atau men-submit kode, runner menyelesaikan executable compiler/runtime yang aktif melalui `cliToolService` & `codingRunnerConfig.js`, lalu mengeksekusinya dengan **5 lapis isolasi**:

```mermaid
sequenceDiagram
  participant UI as CodingPracticeWorkspace (Monaco)
  participant IPC as practiceIpc.js
  participant Runner as practice/codingRunner.js
  participant Sandbox as utils/codingSandbox.js
  participant Proc as Local Compiler / Runtime

  UI->>IPC: practice:submit-coding (slug, language, code)
  IPC->>Runner: submitCodingSolution()
  Runner->>Sandbox: Build minimal env (SANDBOX_ENV_ALLOWLIST + PYTHONUTF8=1)
  Runner->>Proc: spawn(cmd, args, { shell: false, env, detached })
  alt Timeout (> 15s compile / > 8s run) atau output > 256 KB
    Runner->>Proc: Kill full process tree (taskkill /T /F di Windows, -pid di POSIX)
  else Selesai normal
    Proc-->>Runner: stdout, stderr, exitCode
  end
  Runner->>Runner: Bandingkan output & redaksi detail hidden test cases (isHidden: true)
  Runner-->>UI: Ringkasan hasil (publik lengkap, hidden hanya status lulus/gagal)
```

### 5 Lapis Pertahanan Eksekusi Kode
1. **Tanpa Shell:** Selalu `shell: false` saat memanggil compiler/interpreter lokal.
2. **Environment Allowlist:** Menyaring `process.env` ke `SANDBOX_ENV_ALLOWLIST` minimal ditambah `PYTHONUTF8=1` dan `NODE_ENV=production` agar token/rahasia host tidak pernah terbaca oleh kode latihan.
3. **Timeout & Output Cap:** `COMPILE_TIMEOUT_MS = 15000`, `RUN_TIMEOUT_MS = 8000`, `MAX_OUTPUT_BYTES = 256 KB`.
4. **Full Process-Tree Kill:** Membunuh seluruh pohon proses anak saat timeout (`taskkill /pid <pid> /T /F` di Windows; `detached: true` + `process.kill(-pid, 'SIGKILL')` di POSIX).
5. **Redaksi Hidden Test Cases:** Pada `runCodingTests`, hanya test publik yang dijalankan. Pada `submitCodingSolution`, seluruh test termasuk `isHidden: true` dijalankan, tetapi `description`, `input`, `expectedOutput`, `actualOutput`, dan `stderr` milik hidden test **disensor** sebelum dikirim balik ke Renderer.

---

## 6. Komponen UI Practice & Code Tooling

| Komponen / Modul | Tanggung Jawab Utama |
| :--- | :--- |
| **`PracticeHubView.svelte`** & `practiceUtils.js` | Katalog dua halaman (`questions` / `coding`), pencarian, multi-rule filter (`status`, `field`, `language` termasuk `free`, `difficulty` 1–10: Normal 1–5 & Masokis I–V), sorting, dan persistensi state sesi. |
| **`QuestionPracticeSolver.svelte`**, `SubQuestionTreeNode.svelte`, `AnswerInputSection.svelte` | Solver rekursif untuk soal tunggal maupun multi-lapis dengan outline navigator, submit per bagian atau massal (`handleSubmitAllReady`), reset, guard `itemRequestSeq`, dan banner error Zero-Fallback. |
| **`CodingPracticeWorkspace.svelte`** | Split pane resizable (Deskripsi/Hints/AI Review + **Monaco Editor** + konsol Tests/Custom Stdin/Raw), gerbang Debugging 2-tahap, autosave debounce `850ms`, serta switch bahasa `free`. |
| **`MonacoEditor.svelte`** | Lazy singleton `loadMonacoRuntime()` di `<script module>` (evict `.catch`), 5 Vite workers (`editor`, `ts`, `json`, `css`, `html`), tema kustom `atom-one-dark`/`atom-one-light`, `suppressChangeEvent` dalam `try...finally`, dan `pushUndoStop` + `executeEdits` agar `Ctrl+Z` tetap utuh setelah Format/Reset. |
| **`codeFormatter.js`** | Lazy-load `prettier/standalone` + parsers (JS/TS/JSON/HTML/CSS/SCSS/LESS/YAML/Markdown) dan `sql-formatter` (evict `.catch`), ditambah formatter struktural bawaan untuk Python dan bahasa kurung kurawal (C/C++/Java/Go/Rust). |

---

> [← 04 — Field & Roadmap DAG](./04-fields-and-roadmap.md) · [Indeks Dokumentasi](./README.md) · [Berikutnya: 06 — Sistem AI, ACP, & MCP →](./06-ai-system-and-acp-mcp.md)
