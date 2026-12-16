<script>
  import NotePropertiesPanel from '../NotePropertiesPanel.svelte'
  import SkillPropertiesHeader from './SkillPropertiesHeader.svelte'

  let {
    editorMode = 'visual',
    isSkillDoc = false,
    frontmatter = $bindable(),
    skillMeta = $bindable(),
    fields = [],
    allNotes = [],
    titleInputEl = $bindable(null),
    onTitleInput = () => {},
    onTitleBlur = () => {},
    onTitleKeydown = () => {},
    onToggleSkillEnabled = () => {},
    onSkillDescriptionInput = () => {},
    onToggleSkillTool = () => {},
    onPropertiesUpdate = () => {}
  } = $props()
</script>

{#if editorMode !== 'raw'}
  {#if editorMode === 'read'}
    <h1 class="text-3xl font-sans font-bold tracking-tight text-[var(--text-primary)] leading-tight select-text">
      {frontmatter.title || 'Tanpa Judul'}
    </h1>
  {:else}
    <input
      bind:this={titleInputEl}
      type="text"
      bind:value={frontmatter.title}
      oninput={onTitleInput}
      onblur={onTitleBlur}
      onkeydown={onTitleKeydown}
      disabled={isSkillDoc && skillMeta.isBuiltIn}
      placeholder={isSkillDoc ? 'Nama Skill...' : 'Judul Catatan...'}
      aria-label={isSkillDoc ? 'Nama Skill' : 'Judul Catatan'}
      class="w-full bg-transparent text-3xl font-sans font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-90 focus:outline-none leading-tight select-text"
    />
  {/if}

  {#if isSkillDoc}
    <SkillPropertiesHeader
      {skillMeta}
      readonly={editorMode === 'read'}
      onToggleEnabled={onToggleSkillEnabled}
      onDescriptionInput={onSkillDescriptionInput}
      onToggleTool={onToggleSkillTool}
    />
  {:else}
    <NotePropertiesPanel
      {frontmatter}
      {fields}
      {allNotes}
      readonly={editorMode === 'read'}
      onUpdate={onPropertiesUpdate}
    />
  {/if}
{/if}
