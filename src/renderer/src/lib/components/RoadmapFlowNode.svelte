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
    border: 1.5px solid;
    cursor: pointer;
    user-select: none;
    transition:
      transform 140ms ease,
      box-shadow 140ms ease,
      border-color 140ms ease,
      background-color 140ms ease;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
    position: relative;
  }

  .roadmap-flow-node:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
  }

  /* Light Mode Palette */
  .roadmap-flow-node.is-incomplete {
    background-color: #e0e7ff;
    border-color: #818cf8;
    color: #1e1b4b;
  }

  .roadmap-flow-node.is-completed {
    background-color: #d1fae5;
    border-color: #34d399;
    color: #064e3b;
  }

  /* Dark Mode Palette */
  :global(html.dark) .roadmap-flow-node {
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.38);
  }

  :global(html.dark) .roadmap-flow-node.is-incomplete {
    background-color: #465184;
    border-color: #6b78ba;
    color: #f8fafc;
  }

  :global(html.dark) .roadmap-flow-node.is-completed {
    background-color: #245a44;
    border-color: #358865;
    color: #f8fafc;
  }

  .roadmap-flow-node.is-selected {
    box-shadow:
      0 0 0 2px var(--bg-primary),
      0 0 0 4px var(--accent-blue),
      0 8px 22px rgba(0, 0, 0, 0.35);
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
    background-color: rgba(30, 27, 75, 0.14);
  }

  :global(html.dark) .progress-track {
    background-color: rgba(255, 255, 255, 0.92);
  }

  :global(html.dark) .roadmap-flow-node.is-completed .progress-track {
    background-color: rgba(16, 185, 129, 0.3);
  }

  .progress-fill {
    height: 100%;
    border-radius: 9999px;
    background-color: #10b981;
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
