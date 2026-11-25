<script>
  import { Handle, Position } from '@xyflow/svelte'

  let { data, selected = false } = $props()

  let pct = $derived(
    Math.min(100, Math.max(0, Number.isFinite(data?.progressPct) ? data.progressPct : 0))
  )
  let isCompleted = $derived(pct >= 100 || Boolean(data?.isCompleted))
</script>

<div
  class="roadmap-flow-node {isCompleted ? 'is-completed' : 'is-incomplete'} {selected
    ? 'is-selected'
    : ''}"
  title="{data?.title || ''} ({data?.completedCount ?? 0}/{data?.totalCount ?? 0})"
>
  <Handle
    type="target"
    position={Position.Top}
    isConnectable={false}
    class="roadmap-handle"
  />

  <div class="node-title">
    {data?.title || 'Subtopik'}
  </div>

  <div class="progress-track">
    <div class="progress-fill" style="width: {pct}%"></div>
  </div>

  <Handle
    type="source"
    position={Position.Bottom}
    isConnectable={false}
    class="roadmap-handle"
  />
</div>

<style>
  .roadmap-flow-node {
    width: 240px;
    border-radius: 10px;
    padding: 12px 16px 11px 16px;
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

  :global(html.dark) .roadmap-flow-node {
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.34);
  }

  .roadmap-flow-node:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
  }

  :global(html.dark) .roadmap-flow-node:hover {
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.44);
  }

  /* Theme-aware Incomplete & Completed States (Atom One Dark / Light) */
  .roadmap-flow-node.is-incomplete {
    background-color: color-mix(in srgb, var(--accent-blue) 10%, var(--bg-surface));
    border-color: color-mix(in srgb, var(--accent-blue) 42%, var(--border-color));
    color: var(--text-primary);
  }

  .roadmap-flow-node.is-incomplete:hover {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, var(--bg-hover));
    border-color: var(--accent-blue);
  }

  .roadmap-flow-node.is-completed {
    background-color: color-mix(in srgb, var(--accent-green) 16%, var(--bg-surface));
    border-color: color-mix(in srgb, var(--accent-green) 52%, var(--border-color));
    color: var(--text-primary);
  }

  .roadmap-flow-node.is-completed:hover {
    background-color: color-mix(in srgb, var(--accent-green) 22%, var(--bg-hover));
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
    line-height: 1.32;
    text-align: center;
    letter-spacing: -0.01em;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
    word-break: break-word;
  }

  .progress-track {
    margin-top: 10px;
    height: 5px;
    width: 100%;
    border-radius: 9999px;
    overflow: hidden;
    background-color: color-mix(in srgb, var(--border-color) 70%, var(--bg-primary));
  }

  .roadmap-flow-node.is-completed .progress-track {
    background-color: color-mix(in srgb, var(--accent-green) 24%, var(--bg-primary));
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
  }
</style>
