---
name: clean-construction
description: >-
  Panduan konstruksi kode bersih (clean code), self-documenting code, KISS/YAGNI/DRY,
  eliminasi komentar tidak bermanfaat (terutama komentar HTML di komponen Svelte),
  serta prioritas readability dan debuggability. Aktifkan skill ini saat mengimplementasikan
  fitur baru, menulis atau merapikan komponen Svelte/modul JS, atau melakukan refactoring
  agar kode mudah dipahami, di-debug, dan dirawat manusia.
---

# Clean Construction & Human-Readable Code Skill

Gunakan skill ini sebagai panduan kerja langsung saat menulis fitur baru atau melakukan refactoring di proyek **Silicon** agar kode yang dihasilkan selalu bersih, *self-documenting*, mudah di-debug, dan bebas dari komentar noise.

> Aturan formal proyek berada di [`.rules/06-clean-code-and-construction.md`](../../../.rules/06-clean-code-and-construction.md) dan [`.rules/05-security-performance-and-code-quality.md`](../../../.rules/05-security-performance-and-code-quality.md).

---

## 1. Alur Kerja Sebelum & Saat Menulis Kode

1. **Rancang Batas Tanggung Jawab Dulu (Pure vs Effect):**
   - Jika ada logika komputasi, parsing, filter, validasi, atau transformasi data, letakkan sebagai **fungsi murni** di `src/main/utils/` atau `src/renderer/src/lib/` agar mudah dibaca dan di-unit-test.
   - Biarkan komponen `.svelte` dan handler IPC tetap tipis sebagai penghubung state, event, dan tampilan.
2. **Tulis Kode yang Menjelaskan Dirinya Sendiri (*Self-Documenting*):**
   - Gunakan nama yang eksplisit dan jujur terhadap niat serta efeknya.
   - Gunakan *guard clauses* (`early return`) agar alur utama tetap datar dan tidak bersarang dalam.
   - Jika fungsi membutuhkan > 3 parameter atau beberapa boolean, gunakan *options object*.
3. **Terapkan Prinsip Konstruksi Secara Seimbang:**
   - **KISS:** Pilih implementasi paling sederhana dan eksplisit; hindari *clever tricks* dan *nested ternary*.
   - **YAGNI:** Jangan tulis abstraksi, konfigurasi, atau cabang kode spekulatif yang belum dipakai sekarang.
   - **DRY + Rule of Three:** Satukan invarian/keamanan/domain logic di satu sumber kebenaran, tetapi hindari abstraksi prematur untuk 2 bagian UI yang hanya kebetulan mirip.
   - **SRP & POLA:** Satu modul/fungsi = satu tanggung jawab; fungsi baca (`get*`, `list*`, `parse*`) dilarang memutasi argumen atau menulis disk.
4. **Hapus Semua Komentar Noise (Khususnya HTML Comments di Svelte):**
   - Jangan menulis komentar pembatas bagian di template Svelte. Gunakan tag HTML semantik atau pecah menjadi subkomponen.
   - Pertahankan komentar **hanya** untuk menjelaskan *mengapa* (invarian non-obvious, *edge case* OS/library, atau *trade-off* penting).

---

## 2. Pola Konkret: Hindari vs Terapkan

### A. Komentar HTML di Komponen Svelte
**Hindari (Noise — memadati template tanpa menambah informasi):**
```svelte
<!-- Modal Container -->
<div class="modal">
  <!-- Modal Header -->
  <div class="modal-header">
    <!-- Title -->
    <h2>{title}</h2>
  </div>
  <!-- Action Buttons -->
  <div class="actions">
    <button onclick={onSave}>Simpan</button>
  </div>
</div>
```

**Terapkan (Tag semantik atau ekstraksi subkomponen tanpa komentar pembatas):**
```svelte
<dialog class="modal">
  <header class="modal-header">
    <h2>{title}</h2>
  </header>
  <footer class="actions">
    <button onclick={onSave}>Simpan</button>
  </footer>
</dialog>
```

### B. Self-Documenting Predicate & Guard Clauses
**Hindari (*Deep nesting* & kondisi panjang tanpa nama):**
```js
function submitPractice(item, user, state) {
  if (item) {
    if (!state.isSubmitting && item.answers && item.answers.length > 0) {
      if (user && user.canSubmit) {
        // proses submit
      }
    }
  }
}
```

**Terapkan (*Guard clauses* + nama predikat yang jelas):**
```js
function submitPractice({ item, user, state }) {
  const hasAnswers = Boolean(item?.answers?.length);
  const canSubmit = Boolean(user?.canSubmit) && !state.isSubmitting && hasAnswers;
  if (!canSubmit) return;

  // proses submit
}
```

### C. Komentar *Mengapa*, Bukan *Apa*
**Hindari:**
```js
// Reset flag setelah selesai
suppressChangeEvent = false;
```

**Terapkan:**
```js
// Pastikan flag selalu direset agar event input pengguna berikutnya tidak terblokir saat formatter gagal.
try {
  suppressChangeEvent = true;
  applyFormattedEdits(editor, formatted);
} finally {
  suppressChangeEvent = false;
}
```

### D. Debuggable Error Handling (Fail Fast, No Silent Swallow)
**Hindari:**
```js
try {
  await loadWorkspaceSettings(workspacePath);
} catch {}
```

**Terapkan:**
```js
try {
  await loadWorkspaceSettings(workspacePath);
} catch (error) {
  console.error('[settings] Failed to load workspace settings', { workspacePath, error });
  throw error;
}
```

---

## 3. Urutan Struktur Komponen Svelte yang Konsisten

Agar manusia langsung tahu di mana mencari setiap bagian saat *debugging*:
1. `<script module>` (hanya jika ada helper/cache tingkat modul)
2. `<script>`:
   - `imports`
   - konstanta lokal modul
   - `$props()`
   - `$state` / `$state.raw`
   - `$derived`
   - fungsi helper & event handler
   - `onMount` / `$effect` (registrasi listener sinkron di atas `await` pertama)
3. Markup HTML semantik bersih (tanpa komentar HTML penanda bagian)
4. `<style>` minimal (utamakan utility Tailwind + token tema CSS)

---

## 4. Checklist Singkat Sebelum Menyelesaikan Perubahan

Sebelum menyatakan implementasi atau refactor selesai, periksa cepat:
- [ ] **Zero Noise Comments:** Tidak ada komentar HTML pembatas bagian di `.svelte`, komentar literal `// set x`, komentar riwayat diff, atau kode yang di-comment-out.
- [ ] **Self-Documenting:** Nama variabel/fungsi/konstanta langsung menjelaskan niat; tidak ada *magic numbers* atau kondisi `if` panjang tanpa predikat bernama.
- [ ] **Flat & Simple:** Indentasi <= 3 tingkat, tidak ada *nested ternary*, tidak ada over-engineering (KISS/YAGNI).
- [ ] **Debuggable:** Input divalidasi di batas masuk, error tidak ditelan diam-diam, state memakai bentuk eksplisit, dan `try ... finally` melindungi flag sementara.
- [ ] **Modular & Tested:** Logika murni dipisah dari UI/I/O, batas ukuran file dihormati, serta `npm run build` dan `npm test` lulus.
