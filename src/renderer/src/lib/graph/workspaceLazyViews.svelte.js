const LAZY_VIEW_LOADERS = {
  noteEditor: () => import('../components/NoteWysiwygEditor.svelte'),
  roadmap: () => import('../components/FieldRoadmapView.svelte'),
  practiceHub: () => import('../components/practice/PracticeHubView.svelte'),
  codingPractice: () => import('../components/practice/CodingPracticeWorkspace.svelte'),
  questionPractice: () => import('../components/practice/QuestionPracticeSolver.svelte'),
  acpRegistry: () => import('../components/AcpRegistryView.svelte')
}

export function createLazyViewRegistry() {
  let views = $state.raw({
    noteEditor: null,
    roadmap: null,
    practiceHub: null,
    codingPractice: null,
    questionPractice: null,
    acpRegistry: null
  })
  let errors = $state.raw({})
  const pending = new Map()

  function ensureLoaded(key) {
    if (views[key] || pending.has(key)) return
    const loader = LAZY_VIEW_LOADERS[key]
    if (!loader) return
    if (errors[key]) {
      const nextErrors = { ...errors }
      delete nextErrors[key]
      errors = nextErrors
    }
    const p = loader()
      .then((mod) => {
        const Comp = mod?.default || null
        if (!Comp) throw new Error('Komponen tampilan gagal dimuat.')
        views = { ...views, [key]: Comp }
      })
      .catch((err) => {
        errors = {
          ...errors,
          [key]: err?.message || 'Gagal memuat modul tampilan. Periksa instalasi aplikasi lalu coba lagi.'
        }
      })
      .finally(() => pending.delete(key))
    pending.set(key, p)
  }

  return {
    get views() { return views },
    get errors() { return errors },
    ensureLoaded
  }
}
