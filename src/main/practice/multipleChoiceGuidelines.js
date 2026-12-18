export const MULTIPLE_CHOICE_MARKDOWN_RULE =
  'Setiap opsi pilihan ganda (A–E) WAJIB ditulis dalam format Markdown yang valid dan konsisten antar opsi: gunakan inline code (`...`) untuk nama fungsi, keyword, simbol sintaks, atau perintah (mis. `#include`, `kuadrat()`), penekanan (**...** / *...*) bila relevan, blok kode (```...```) saat membandingkan cuplikan kode, serta LaTeX langsung ($...$) untuk ekspresi/kompleksitas matematika tanpa membungkus $...$ di dalam backtick.'

const DIFFICULTY_GUIDANCE = {
  1: 'Level 1 (Pengenalan Dasar): Jaga panjang teks dan detail kelima opsi A–E tetap seimbang (selisih panjang maksimal ~20%) dengan struktur kalimat paralel dan format Markdown seragam; pengecoh merepresentasikan miskonsepsi umum yang masih dapat dibedakan lewat pemahaman definisi inti.',
  2: 'Level 2 (Pemahaman Konsep): Tekan variansi panjang dan detail antar 5 opsi lebih ketat (selisih panjang maksimal ~15%) dengan terminologi teknis setara; pengecoh menyasar kesalahan interpretasi hubungan antarkonsep.',
  3: 'Level 3 (Aplikasi Standar): Variansi panjang, bentuk, dan nada antar 5 opsi harus sangat rendah (selisih panjang maksimal ~12%) tanpa kata kunci pembeda; seluruh opsi sama-sama masuk akal secara teknis, dengan pengecoh dari kesalahan kalkulasi/eksekusi baku atau off-by-one yang realistis.',
  4: 'Level 4 (Analisis Mendalam): Variansi permukaan (panjang teks, struktur sintaksis, kedalaman penjelasan, dan format Markdown/LaTeX) antar 5 opsi harus nyaris nol; pengecoh hanya berbeda pada satu kondisi tepi (edge case), asumsi, atau kompleksitas halus sehingga pelajar yang sudah paham pun harus menganalisis tiap opsi dengan cermat.',
  5: 'Level 5 (Persiapan Ujian Sarjana): Tekan variansi antara jawaban benar dan pengecoh seminimal mungkin: panjang hampir identik, struktur kalimat serta bobot klausa seragam, dan gaya bahasa netral-presisi setara. Kelima opsi harus tampak sama-sama kredibel dan hanya dapat dibedakan melalui penalaran teknis/matematis mendalam terhadap nuansa soal, bukan eliminasi panjang teks atau kata mutlak.'
}

/**
 * Mengembalikan panduan variansi rendah dan kemiripan pengecoh sesuai tingkat kesulitan AI (1–5).
 */
export function getMultipleChoiceDifficultyGuidance(difficulty = 3) {
  const numeric = Number(difficulty)
  const clamped = Number.isFinite(numeric) ? Math.min(5, Math.max(1, Math.round(numeric))) : 3
  return DIFFICULTY_GUIDANCE[clamped] || DIFFICULTY_GUIDANCE[3]
}
