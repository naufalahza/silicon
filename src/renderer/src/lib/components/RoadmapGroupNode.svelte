<script>
  import { NodeResizer } from '@xyflow/svelte'
  import { GROUP_MIN_WIDTH, GROUP_MIN_HEIGHT } from '../roadmapGroupResize.js'

  let { id, data, selected = false } = $props()

  let totalNodes = $derived(Number(data?.totalNodes) || 0)
  let completedNodes = $derived(Number(data?.completedNodes) || 0)
  let allDone = $derived(totalNodes > 0 && completedNodes >= totalNodes)
  let isEditorMode = $derived(Boolean(data?.isEditorMode))
  let minWidth = $derived(
    Number.isFinite(Number(data?.minWidth)) && Number(data?.minWidth) >= GROUP_MIN_WIDTH
      ? Number(data.minWidth)
      : GROUP_MIN_WIDTH
  )
  let minHeight = $derived(
    Number.isFinite(Number(data?.minHeight)) && Number(data?.minHeight) >= GROUP_MIN_HEIGHT
      ? Number(data.minHeight)
      : GROUP_MIN_HEIGHT
  )
</script>

<NodeResizer
  isVisible={isEditorMode && selected}
  {minWidth}
  {minHeight}
  color="var(--accent-blue)"
  shouldResize={(event, params) => {
    if (data?.shouldResize) {
      return data.shouldResize(id, params, event)
    }
    return true
  }}
  onResizeStart={(event, params) => {
    data?.onResizeStart?.(id, params, event)
  }}
  onResize={(event, params) => {
    data?.onResize?.(id, params, event)
  }}
  onResizeEnd={(event, params) => {
    data?.onResizeEnd?.(id, params, event)
  }}
/>

<div
  class="roadmap-group-node {allDone ? 'is-all-done' : ''} {isEditorMode ? 'is-editor-mode' : ''} {isEditorMode && selected
    ? 'is-selected'
    : ''}"
>
  <div class="group-header">
    <span class="group-title" title={data?.title || 'Kelompok Topik'}>
      {data?.title || 'Kelompok'}
    </span>

    <div class="group-meta">
      {#if data?.level}
        <span class="group-level">{data.level}</span>
      {/if}
      {#if totalNodes > 0 || isEditorMode}
        <span class="group-count {allDone ? 'is-complete' : ''}">
          {completedNodes}/{totalNodes}
        </span>
      {/if}
    </div>
  </div>
</div>

<style>
  .roadmap-group-node {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-width: 100%;
    min-height: 100%;
    border-radius: 14px;
    border: 1px solid var(--border-color);
    background-color: color-mix(in srgb, var(--bg-secondary) 72%, var(--bg-primary));
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
    pointer-events: all;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      box-shadow 150ms ease;
    position: relative;
  }

  :global(html.dark) .roadmap-group-node {
    background-color: color-mix(in srgb, var(--bg-secondary) 64%, transparent);
    border-color: color-mix(in srgb, var(--border-color) 75%, transparent);
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
  }

  .roadmap-group-node:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 45%, var(--border-color));
  }

  .roadmap-group-node.is-all-done {
    border-color: color-mix(in srgb, var(--accent-green) 42%, var(--border-color));
  }

  .roadmap-group-node.is-selected {
    border-color: var(--accent-blue);
    box-shadow:
      0 0 0 1px var(--accent-blue),
      0 6px 22px rgba(0, 0, 0, 0.24);
  }

  .group-header {
    height: 38px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid color-mix(in srgb, var(--border-color) 55%, transparent);
    cursor: default;
    user-select: none;
  }

  .roadmap-group-node.is-editor-mode .group-header {
    cursor: grab;
  }

  .roadmap-group-node.is-editor-mode .group-header:active {
    cursor: grabbing;
  }

  .group-title {
    min-width: 0;
    font-family: var(--font-sans);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .group-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .group-level {
    font-family: var(--font-sans);
    font-size: 9.5px;
    font-weight: 500;
    padding: 1px 6px;
    border-radius: 9999px;
    color: var(--text-muted);
    border: 1px solid color-mix(in srgb, var(--border-color) 75%, transparent);
  }

  .group-count {
    font-family: var(--font-sans);
    font-size: 10px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 9999px;
    background-color: color-mix(in srgb, var(--bg-surface) 85%, transparent);
    color: var(--text-secondary);
    border: 1px solid var(--border-color);
    flex-shrink: 0;
  }

  .group-count.is-complete {
    background-color: color-mix(in srgb, var(--accent-green) 16%, transparent);
    color: var(--accent-green);
    border-color: color-mix(in srgb, var(--accent-green) 35%, transparent);
  }
</style>
