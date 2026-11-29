<script>
  import { Handle, Position } from '@xyflow/svelte'

  let { data, selected = false } = $props()

  let pct = $derived(
    Math.min(100, Math.max(0, Number.isFinite(data?.progressPct) ? data.progressPct : 0))
  )
  let completedCount = $derived(
    Math.max(0, Number.isFinite(data?.completedCount) ? data.completedCount : 0)
  )
  let totalCount = $derived(
    Math.max(0, Number.isFinite(data?.totalCount) ? data.totalCount : 0)
  )
  let isCompleted = $derived(pct >= 100 || Boolean(data?.isCompleted))
  let isEditorMode = $derived(Boolean(data?.isEditorMode))
</script>

<div
  class="roadmap-flow-node {isCompleted ? 'is-completed' : 'is-incomplete'} {selected
    ? 'is-selected'
    : ''} {isEditorMode ? 'is-editor-mode' : ''}"
  title="{data?.title || ''} ({completedCount}/{totalCount})"
>
  <Handle
    type="target"
    position={Position.Top}
    isConnectable={isEditorMode}
    class="roadmap-handle roadmap-handle-target {isEditorMode ? 'is-editor-handle' : ''}"
  />

  <div class="node-title">
    {data?.title || 'Subtopik'}
  </div>

  <div class="progress-meta">
    <span class="progress-label">Progres</span>
    <span class="progress-ratio {isCompleted ? 'is-complete' : ''}">{completedCount}/{totalCount}</span>
  </div>

  <div class="progress-track">
    <div class="progress-fill" style="width: {pct}%"></div>
  </div>

  <Handle
    type="source"
    position={Position.Bottom}
    isConnectable={isEditorMode}
    class="roadmap-handle roadmap-handle-source {isEditorMode ? 'is-editor-handle' : ''}"
  />
</div>

<style>
  .roadmap-flow-node {
    width: 240px;
    border-radius: 10px;
    padding: 11px 16px 10px 16px;
    border: 1.5px solid var(--border-color);
    background-color: var(--bg-surface);
    color: var(--text-primary);
    cursor: pointer;
    user-select: none;
    transition:
      transform 140ms ease,
      box-shadow 140ms ease,
      border-color 140ms ease,
      background-color 140ms ease;
    box-shadow: 0 3px 10px rgba(0, 0, 0, 0.1);
    position: relative;
  }

  .roadmap-flow-node.is-editor-mode {
    cursor: grab;
  }

  .roadmap-flow-node.is-editor-mode:active {
    cursor: grabbing;
  }

  :global(html.dark) .roadmap-flow-node {
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.34);
  }

  .roadmap-flow-node:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
  }

  .roadmap-flow-node.is-editor-mode:hover {
    transform: none;
  }

  :global(html.dark) .roadmap-flow-node:hover {
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.44);
  }

  /* Light Mode Palette (lebih terang & bersih di atas kanvas putih) */
  .roadmap-flow-node.is-incomplete {
    background-color: color-mix(in srgb, var(--accent-blue) 6%, #ffffff);
    border-color: color-mix(in srgb, var(--accent-blue) 45%, var(--border-color));
    color: var(--text-primary);
  }

  .roadmap-flow-node.is-incomplete:hover {
    background-color: color-mix(in srgb, var(--accent-blue) 11%, #ffffff);
    border-color: var(--accent-blue);
  }

  .roadmap-flow-node.is-completed {
    background-color: color-mix(in srgb, var(--accent-green) 10%, #ffffff);
    border-color: color-mix(in srgb, var(--accent-green) 52%, var(--border-color));
    color: var(--text-primary);
  }

  .roadmap-flow-node.is-completed:hover {
    background-color: color-mix(in srgb, var(--accent-green) 16%, #ffffff);
    border-color: var(--accent-green);
  }

  /* Dark Mode Palette (lebih gelap sesuai Atom One Dark) */
  :global(html.dark) .roadmap-flow-node.is-incomplete {
    background-color: color-mix(in srgb, var(--accent-blue) 8%, #1c2026);
    border-color: color-mix(in srgb, var(--accent-blue) 44%, var(--border-color));
    color: var(--text-primary);
  }

  :global(html.dark) .roadmap-flow-node.is-incomplete:hover {
    background-color: color-mix(in srgb, var(--accent-blue) 14%, var(--bg-secondary));
    border-color: var(--accent-blue);
  }

  :global(html.dark) .roadmap-flow-node.is-completed {
    background-color: color-mix(in srgb, var(--accent-green) 11%, #1c2026);
    border-color: color-mix(in srgb, var(--accent-green) 52%, var(--border-color));
    color: var(--text-primary);
  }

  :global(html.dark) .roadmap-flow-node.is-completed:hover {
    background-color: color-mix(in srgb, var(--accent-green) 17%, var(--bg-secondary));
    border-color: var(--accent-green);
  }

  .roadmap-flow-node.is-selected {
    border-color: var(--accent-blue);
    box-shadow:
      0 0 0 2px var(--bg-primary),
      0 0 0 4px var(--accent-blue),
      0 8px 22px rgba(0, 0, 0, 0.28);
  }

  .node-title {
    font-family: var(--font-sans, sans-serif);
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.28;
    text-align: center;
    letter-spacing: -0.01em;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
    word-break: break-word;
  }

  .progress-meta {
    margin-top: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-family: var(--font-mono, monospace);
    font-size: 10.5px;
    line-height: 1.2;
    color: var(--text-secondary);
  }

  .progress-label {
    letter-spacing: 0.01em;
  }

  .progress-ratio {
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: var(--text-secondary);
  }

  .progress-ratio.is-complete {
    color: var(--accent-green);
    font-weight: 600;
  }

  .progress-track {
    margin-top: 5px;
    height: 5px;
    width: 100%;
    border-radius: 9999px;
    overflow: hidden;
    background-color: color-mix(in srgb, var(--text-primary) 16%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary) 10%, transparent);
  }

  :global(html.dark) .progress-track {
    background-color: color-mix(in srgb, var(--text-primary) 22%, var(--bg-surface));
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  .progress-fill {
    height: 100%;
    border-radius: 9999px;
    background-color: var(--accent-green);
    transition: width 240ms ease;
  }

  :global(.roadmap-flow-node .roadmap-handle) {
    opacity: 0;
    width: 2px;
    height: 2px;
    min-width: 0;
    min-height: 0;
    border: 0;
    background: transparent;
    pointer-events: none;
    transition:
      opacity 140ms ease,
      transform 140ms ease,
      background-color 140ms ease,
      border-color 140ms ease;
  }

  :global(.roadmap-flow-node .roadmap-handle.is-editor-handle) {
    opacity: 0.85;
    width: 10px;
    height: 10px;
    min-width: 10px;
    min-height: 10px;
    border-radius: 9999px;
    border: 2px solid var(--bg-primary);
    background-color: var(--accent-blue);
    pointer-events: all;
    cursor: crosshair;
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent-blue) 50%, transparent);
  }

  :global(.roadmap-flow-node .roadmap-handle-source.is-editor-handle) {
    background-color: var(--accent-cyan);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent-cyan) 50%, transparent);
  }

  :global(.roadmap-flow-node .roadmap-handle.is-editor-handle:hover) {
    opacity: 1;
    transform: translateX(-50%) scale(1.28);
  }
</style>
