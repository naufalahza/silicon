<script>
  import { NodeResizer } from '@xyflow/svelte'

  let { id, data, width, height, selected = false } = $props()

  let totalNodes = $derived(Number(data?.totalNodes) || 0)
  let completedNodes = $derived(Number(data?.completedNodes) || 0)
  let allDone = $derived(totalNodes > 0 && completedNodes >= totalNodes)
  let isEditorMode = $derived(Boolean(data?.isEditorMode))
</script>

<NodeResizer
  isVisible={isEditorMode && selected}
  minWidth={288}
  minHeight={152}
  color="var(--accent-blue)"
  onResizeEnd={(_event, params) => {
    data?.onResizeEnd?.(id, params)
  }}
/>

<div
  class="roadmap-group-node {allDone ? 'is-all-done' : ''} {isEditorMode ? 'is-editor-mode' : ''} {isEditorMode && selected
    ? 'is-selected'
    : ''}"
  style="width: {width ? `${width}px` : '100%'}; height: {height ? `${height}px` : '100%'};"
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
    border-radius: 14px;
    border: 1px solid var(--border-color, #d3d4d5);
    background-color: color-mix(in srgb, var(--bg-secondary, #eaeaeb) 65%, #ffffff);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
    pointer-events: all;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      box-shadow 150ms ease;
    position: relative;
  }

  :global(html.dark) .roadmap-group-node {
    background-color: rgba(33, 37, 43, 0.58);
    border-color: rgba(92, 99, 112, 0.38);
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
  }

  .roadmap-group-node:hover {
    border-color: color-mix(in srgb, var(--accent-blue, #61afef) 45%, var(--border-color, #3e4451));
  }

  .roadmap-group-node.is-all-done {
    border-color: color-mix(in srgb, var(--accent-green, #98c379) 42%, var(--border-color, #3e4451));
  }

  .roadmap-group-node.is-selected {
    border-color: var(--accent-blue, #61afef);
    box-shadow:
      0 0 0 1px var(--accent-blue, #61afef),
      0 6px 22px rgba(0, 0, 0, 0.24);
  }

  .group-header {
    height: 38px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px solid color-mix(in srgb, var(--border-color, #3e4451) 45%, transparent);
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
    font-family: var(--font-mono, monospace);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-secondary, #696c77);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :global(html.dark) .group-title {
    color: #9da5b4;
  }

  .group-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .group-level {
    font-family: var(--font-mono, monospace);
    font-size: 9.5px;
    font-weight: 500;
    padding: 1px 6px;
    border-radius: 9999px;
    color: var(--text-muted, #5c6370);
    border: 1px solid color-mix(in srgb, var(--border-color, #3e4451) 65%, transparent);
  }

  .group-count {
    font-family: var(--font-mono, monospace);
    font-size: 10px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 9999px;
    background-color: color-mix(in srgb, var(--bg-surface, #e5e5e6) 80%, transparent);
    color: var(--text-secondary, #696c77);
    border: 1px solid color-mix(in srgb, var(--border-color, #d3d4d5) 75%, transparent);
    flex-shrink: 0;
  }

  :global(html.dark) .group-count {
    background-color: rgba(44, 49, 58, 0.85);
    color: #abb2bf;
    border-color: rgba(92, 99, 112, 0.45);
  }

  .group-count.is-complete {
    background-color: color-mix(in srgb, var(--accent-green, #98c379) 16%, transparent);
    color: var(--accent-green, #50a14f);
    border-color: color-mix(in srgb, var(--accent-green, #98c379) 35%, transparent);
  }
</style>
