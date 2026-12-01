<script>
  import {
    Server,
    Database,
    Workflow,
    Terminal,
    TrendingUp,
    Sigma,
    BrainCircuit,
    Cpu,
    Code2,
    Layers
  } from 'lucide-svelte'

  let { type = 'backend-engineer' } = $props()

  const TEMPLATE_VISUALS = {
    'backend-engineer': {
      main: Server,
      badge: Database,
      accent: 'var(--accent-blue)',
      tag: 'API · DB'
    },
    devops: {
      main: Workflow,
      badge: Terminal,
      accent: 'var(--accent-cyan)',
      tag: 'CI/CD · K8s'
    },
    'quantitative-developer': {
      main: TrendingUp,
      badge: Sigma,
      accent: 'var(--accent-purple)',
      tag: 'QUANT · MATH'
    },
    'ai-engineer': {
      main: BrainCircuit,
      badge: Cpu,
      accent: 'var(--accent-green)',
      tag: 'ML · LLM'
    }
  }

  let visual = $derived(
    TEMPLATE_VISUALS[type] || {
      main: Code2,
      badge: Layers,
      accent: 'var(--accent-blue)',
      tag: 'SE PATH'
    }
  )
</script>

<div
  data-template-icon={type}
  class="relative w-full h-32 rounded-lg border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center transition-colors duration-150 group-hover:border-[var(--border-color)]"
  style="background: radial-gradient(circle at 50% 35%, color-mix(in srgb, {visual.accent} 16%, transparent), transparent 72%), var(--bg-secondary);"
  aria-hidden="true"
>
  <!-- Subtle technical dot grid -->
  <div
    class="absolute inset-0 opacity-35 pointer-events-none"
    style="background-image: radial-gradient(var(--border-color) 1px, transparent 1px); background-size: 14px 14px;"
  ></div>

  <!-- Central icon emblem -->
  <div
    class="relative z-10 w-12 h-12 rounded-xl border flex items-center justify-center shadow-sm transition-transform duration-150 group-hover:scale-105"
    style="background-color: color-mix(in srgb, {visual.accent} 13%, var(--bg-surface)); border-color: color-mix(in srgb, {visual.accent} 32%, var(--border-color)); color: {visual.accent};"
  >
    <visual.main class="w-6 h-6" strokeWidth={1.75} />

    <!-- Secondary accent badge -->
    <div
      class="absolute -bottom-1.5 -right-1.5 w-5 h-5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-center shadow-sm"
      style="color: {visual.accent};"
    >
      <visual.badge class="w-3 h-3" strokeWidth={2} />
    </div>
  </div>

  <!-- Subtle domain pill -->
  <span
    class="absolute bottom-2 right-2.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono tracking-wide uppercase border"
    style="background-color: color-mix(in srgb, {visual.accent} 9%, var(--bg-surface)); border-color: color-mix(in srgb, {visual.accent} 24%, transparent); color: {visual.accent};"
  >
    {visual.tag}
  </span>
</div>
