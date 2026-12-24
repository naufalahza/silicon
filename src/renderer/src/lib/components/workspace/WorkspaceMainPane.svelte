<script>
  import { Loader2 } from 'lucide-svelte'
  import AiFieldCreationChat from '../AiFieldCreationChat.svelte'
  import { THINKING_LEVELS } from '../../graph/workspaceLayoutHelpers.js'

  let {
    activeMainPane = 'graph',
    workspacePath = '',
    appSettings = null,
    resolvedHotkeys = {},
    fields = [],
    rawNodes = [],
    roadmaps = {},
    fileTree = [],
    lazyViews,
    lazyViewErrors,
    onRetryLazyView = () => {},
    activeNoteTab = null,
    activeSkillTab = null,
    activeRoadmapField = null,
    pendingRoadmapFocusNode = $bindable(null),
    pendingNoteScroll = $bindable({ path: '', fragment: '', seq: 0 }),
    hasPracticeTab = false,
    openPracticeItemTabs = [],
    activePracticePath = null,
    practiceNavigatorPosition = 'left',
    pendingPracticeSessionState = null,
    hasAiChatTab = false,
    isDraftingNewThread = $bindable(false),
    activeAiThreadId = $bindable(null),
    selectedModel = $bindable('gemini-4-hydrogen'),
    selectedThinking = $bindable('Medium'),
    selectedAgentMode = $bindable('default'),
    selectedExternalAgentId = $bindable(null),
    availableModels = [],
    acpAgents = [],
    activeExternalModelState = null,
    activeExternalModelValue = '',
    activeExternalThinkingValue = '',
    noteEditorRef = $bindable(null),
    fieldRoadmapRef = $bindable(null),
    practiceHubRef = $bindable(null),
    aiChatRef = $bindable(null),
    codingWorkspaceRefs = $bindable({}),
    getRememberedNoteMode = () => ({ mainMode: 'editor', viewMode: 'visual' }),
    onNoteSaved = () => {},
    onNoteModeChange = () => {},
    onNoteDirtyChange = () => {},
    onNoteDraftChange = () => {},
    onNoteDeleted = () => {},
    onOpenNoteFile = () => {},
    onOpenOrCreateNoteByTitle = () => {},
    onSkillModeChange = () => {},
    onSkillSaved = () => {},
    onSkillDirtyChange = () => {},
    onSkillDraftChange = () => {},
    onSkillDeleted = () => {},
    onSelectRoadmapField = () => {},
    onCreateEmptyField = () => {},
    onRenameField = () => {},
    onDeleteField = () => {},
    onCreateTopicNote = () => {},
    onRoadmapUpdated = () => {},
    onFileTreeUpdated = () => {},
    onOpenPracticeFromRoadmap = () => {},
    onPracticeSessionStateChange = () => {},
    onOpenPracticeTab = () => {},
    onOpenPracticeItemTab = () => {},
    onPracticeItemUpdated = () => {},
    onPracticeItemDeleted = () => {},
    onRefreshWorkspace = () => {},
    onPracticeNotify = () => {},
    onAiDefaultsChanged = () => {},
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onRefreshModels = () => {},
    onCloseAiChatTab = () => {},
    onOpenAcpRegistry = () => {},
    onAiWorkspaceDataUpdated = () => {},
    onOpenPracticeFile = () => {},
    onThreadsUpdated = () => {},
    onOpenSettings = () => {},
    onNotify = () => {},
    graphCanvas
  } = $props()
</script>

<div class="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
  {#snippet lazyViewPlaceholder(viewKey, loadingLabel)}
    {#if lazyViewErrors[viewKey]}
      <div class="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center font-sans">
        <p class="text-xs text-[var(--accent-red)] max-w-md">{lazyViewErrors[viewKey]}</p>
        <button
          type="button"
          onclick={() => onRetryLazyView(viewKey)}
          class="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
        >
          Coba Lagi
        </button>
      </div>
    {:else}
      <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
        <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
        <span>{loadingLabel}</span>
      </div>
    {/if}
  {/snippet}

  {#if activeMainPane === 'note' && activeNoteTab}
    {#if lazyViews.noteEditor}
      {@const LazyNoteWysiwygEditor = lazyViews.noteEditor}
      <LazyNoteWysiwygEditor
        bind:this={noteEditorRef}
        note={activeNoteTab}
        {workspacePath}
        {fields}
        allNotes={rawNodes}
        fileSaveMode={appSettings?.general?.fileSaveMode || 'onChange'}
        saveNoteHotkey={resolvedHotkeys['save-note']}
        findInNoteHotkey={resolvedHotkeys['find-in-note']}
        replaceInNoteHotkey={resolvedHotkeys['replace-in-note']}
        onSaved={onNoteSaved}
        initialMode={getRememberedNoteMode(activeNoteTab.path)}
        onModeChange={onNoteModeChange}
        onDirtyChange={onNoteDirtyChange}
        onDraftChange={onNoteDraftChange}
        onOpenNoteFile={(targetPath, fragment = '') => onOpenNoteFile(targetPath, { fragment })}
        onOpenWikilink={(targetTitle, fieldHint, currentFilePath = null) =>
          onOpenOrCreateNoteByTitle({ title: targetTitle, field: fieldHint, currentFilePath })}
        fragmentRequest={pendingNoteScroll}
        onFragmentConsumed={(seq) => {
          if (pendingNoteScroll.seq === seq) pendingNoteScroll = { path: '', fragment: '', seq }
        }}
        onDeleted={onNoteDeleted}
        {onNotify}
      />
    {:else}
      {@render lazyViewPlaceholder('noteEditor', 'Memuat editor catatan...')}
    {/if}
  {:else if activeMainPane === 'skill' && activeSkillTab}
    {#if lazyViews.noteEditor}
      {@const LazyNoteWysiwygEditor = lazyViews.noteEditor}
      <LazyNoteWysiwygEditor
        bind:this={noteEditorRef}
        docType="skill"
        note={activeSkillTab}
        {workspacePath}
        {fields}
        allNotes={rawNodes}
        fileSaveMode={appSettings?.general?.fileSaveMode || 'onChange'}
        saveNoteHotkey={resolvedHotkeys['save-note']}
        findInNoteHotkey={resolvedHotkeys['find-in-note']}
        replaceInNoteHotkey={resolvedHotkeys['replace-in-note']}
        initialMode={getRememberedNoteMode(activeSkillTab.path, { fallbackToLast: false })}
        onModeChange={onSkillModeChange}
        onSaved={onSkillSaved}
        onDirtyChange={onSkillDirtyChange}
        onDraftChange={onSkillDraftChange}
        onDeleted={onSkillDeleted}
        {onNotify}
      />
    {:else}
      {@render lazyViewPlaceholder('noteEditor', 'Memuat editor skill...')}
    {/if}
  {:else if activeMainPane === 'field-menu' || activeMainPane === 'roadmap'}
    {#if lazyViews.roadmap}
      {@const LazyFieldRoadmapView = lazyViews.roadmap}
      <LazyFieldRoadmapView
        bind:this={fieldRoadmapRef}
        {workspacePath}
        {fields}
        {roadmaps}
        allNotes={rawNodes}
        roadmapHoverEdgeMode={appSettings?.appearance?.roadmapHoverEdgeMode || 'both'}
        activeField={activeMainPane === 'roadmap' ? activeRoadmapField : null}
        focusNodeRequest={pendingRoadmapFocusNode}
        hideTabBar={true}
        onFocusNodeHandled={(token) => {
          if (pendingRoadmapFocusNode?.token === token) pendingRoadmapFocusNode = null
        }}
        onSelectField={onSelectRoadmapField}
        onCreateEmptyField={onCreateEmptyField}
        onRenameField={onRenameField}
        onDeleteField={onDeleteField}
        onCreateNoteInWorkspace={onCreateTopicNote}
        onOpenNoteInEditor={onOpenOrCreateNoteByTitle}
        onOpenNoteFile={(targetPath) => onOpenNoteFile(targetPath)}
        onRoadmapUpdated={onRoadmapUpdated}
        onFileTreeUpdated={onFileTreeUpdated}
        onOpenPractice={onOpenPracticeFromRoadmap}
        {onNotify}
      />
    {:else}
      {@render lazyViewPlaceholder('roadmap', 'Memuat peta pembelajaran...')}
    {/if}
  {:else if activeMainPane === 'acp-registry'}
    {#if lazyViews.acpRegistry}
      {@const LazyAcpRegistryView = lazyViews.acpRegistry}
      <LazyAcpRegistryView
        registryUrl={appSettings?.ai?.acp?.registryUrl || 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'}
        {onOpenSettings}
        {onNotify}
      />
    {:else}
      {@render lazyViewPlaceholder('acpRegistry', 'Memuat direktori agen eksternal...')}
    {/if}
  {/if}

  {#if hasPracticeTab}
    <div class="flex-1 h-full min-h-0 min-w-0 {activeMainPane === 'practice' ? 'flex' : 'hidden'}">
      {#if lazyViews.practiceHub}
        {@const LazyPracticeHubView = lazyViews.practiceHub}
        <LazyPracticeHubView
          bind:this={practiceHubRef}
          {workspacePath}
          {fields}
          {roadmaps}
          allNotes={rawNodes}
          {selectedModel}
          {selectedThinking}
          {selectedExternalAgentId}
          {practiceNavigatorPosition}
          editorSettings={appSettings?.editor || null}
          initialSessionState={pendingPracticeSessionState}
          onStateChange={onPracticeSessionStateChange}
          onOpenPracticeItem={onOpenPracticeItemTab}
          onPracticeDeleted={onPracticeItemDeleted}
          onFileTreeUpdated={onFileTreeUpdated}
          onPracticeUpdated={onRefreshWorkspace}
          {onOpenSettings}
          onNotify={onPracticeNotify}
        />
      {:else}
        {@render lazyViewPlaceholder('practiceHub', 'Memuat pusat latihan...')}
      {/if}
    </div>
  {/if}

  {#each openPracticeItemTabs as pTab (pTab.path)}
    <div
      class="flex-1 h-full min-h-0 min-w-0 {activeMainPane === 'practice-item' && activePracticePath === pTab.path
        ? 'flex'
        : 'hidden'}"
    >
      {#if pTab.category === 'coding'}
        {#if lazyViews.codingPractice}
          {@const LazyCodingPracticeWorkspace = lazyViews.codingPractice}
          <LazyCodingPracticeWorkspace
            bind:this={codingWorkspaceRefs[pTab.path]}
            item={pTab.item}
            {workspacePath}
            {fields}
            allNotes={rawNodes}
            {roadmaps}
            {fileTree}
            bind:selectedModel
            bind:selectedThinking
            bind:selectedAgentMode
            bind:selectedExternalAgentId
            aiModels={availableModels}
            {acpAgents}
            thinkingLevels={THINKING_LEVELS}
            externalAgentModelsState={activeExternalModelState}
            selectedExternalModel={activeExternalModelValue}
            selectedExternalThinking={activeExternalThinkingValue}
            onChooseExternalAgent={async (agentId) => {
              const nextId = agentId || null
              selectedExternalAgentId = nextId
              try {
                await window.api?.acp?.setActiveAgent?.(nextId)
              } catch {
                // Ignore outside Electron runtime
              }
              if (nextId) onFetchExternalAgentModels(nextId, false)
            }}
            {onRefreshModels}
            {onFetchExternalAgentModels}
            {onSelectExternalModel}
            {onSelectExternalThinking}
            {onAiDefaultsChanged}
            {onOpenAcpRegistry}
            onWorkspaceDataUpdated={onAiWorkspaceDataUpdated}
            onOpenRoadmap={(topicName) => onSelectRoadmapField(topicName)}
            {onOpenPracticeFile}
            {onThreadsUpdated}
            onPracticeCreated={() => {
              onRefreshWorkspace()
              practiceHubRef?.refreshList?.()
            }}
            editorSettings={appSettings?.editor || null}
            onBack={onOpenPracticeTab}
            onItemUpdated={onPracticeItemUpdated}
            onOpenNoteFile={(targetPath) => onOpenNoteFile(targetPath)}
            {onOpenSettings}
            onNotify={onPracticeNotify}
          />
        {:else}
          {@render lazyViewPlaceholder('codingPractice', 'Memuat ruang latihan coding...')}
        {/if}
      {:else}
        {#if lazyViews.questionPractice}
          {@const LazyQuestionPracticeSolver = lazyViews.questionPractice}
          <LazyQuestionPracticeSolver
            item={pTab.item}
            {workspacePath}
            {fields}
            allNotes={rawNodes}
            {roadmaps}
            {fileTree}
            bind:selectedModel
            bind:selectedThinking
            bind:selectedAgentMode
            bind:selectedExternalAgentId
            aiModels={availableModels}
            {acpAgents}
            thinkingLevels={THINKING_LEVELS}
            externalAgentModelsState={activeExternalModelState}
            selectedExternalModel={activeExternalModelValue}
            selectedExternalThinking={activeExternalThinkingValue}
            onChooseExternalAgent={async (agentId) => {
              const nextId = agentId || null
              selectedExternalAgentId = nextId
              try {
                await window.api?.acp?.setActiveAgent?.(nextId)
              } catch {
                // Ignore outside Electron runtime
              }
              if (nextId) onFetchExternalAgentModels(nextId, false)
            }}
            {onRefreshModels}
            {onFetchExternalAgentModels}
            {onSelectExternalModel}
            {onSelectExternalThinking}
            {onAiDefaultsChanged}
            {onOpenAcpRegistry}
            onWorkspaceDataUpdated={onAiWorkspaceDataUpdated}
            onOpenRoadmap={(topicName) => onSelectRoadmapField(topicName)}
            {onOpenPracticeFile}
            {onThreadsUpdated}
            onPracticeCreated={() => {
              onRefreshWorkspace()
              practiceHubRef?.refreshList?.()
            }}
            navigatorPosition={practiceNavigatorPosition}
            onBack={onOpenPracticeTab}
            onItemUpdated={onPracticeItemUpdated}
            onOpenNoteFile={(targetPath) => onOpenNoteFile(targetPath)}
            {onOpenSettings}
            onNotify={onPracticeNotify}
          />
        {:else}
          {@render lazyViewPlaceholder('questionPractice', 'Memuat latihan soal...')}
        {/if}
      {/if}
    </div>
  {/each}

  {#if hasAiChatTab}
    <div class="flex-1 h-full min-h-0 min-w-0 {activeMainPane === 'ai-chat' ? 'flex' : 'hidden'}">
      <AiFieldCreationChat
        bind:this={aiChatRef}
        {workspacePath}
        initialThreadId={isDraftingNewThread ? null : activeAiThreadId}
        {fields}
        allNotes={rawNodes}
        {roadmaps}
        {fileTree}
        isSidebarMode={false}
        isExpanded={true}
        isTabMode={true}
        bind:selectedModel
        bind:selectedThinking
        bind:selectedAgentMode
        bind:selectedExternalAgentId
        aiModels={availableModels}
        {acpAgents}
        thinkingLevels={THINKING_LEVELS}
        externalAgentModelsState={activeExternalModelState}
        selectedExternalModel={activeExternalModelValue}
        selectedExternalThinking={activeExternalThinkingValue}
        onAiDefaultsChanged={onAiDefaultsChanged}
        onFetchExternalAgentModels={onFetchExternalAgentModels}
        onSelectExternalModel={onSelectExternalModel}
        onSelectExternalThinking={onSelectExternalThinking}
        onRefreshModels={onRefreshModels}
        onClose={onCloseAiChatTab}
        onOpenAiSettings={(tab = 'ai') => onOpenSettings(tab)}
        onOpenAcpRegistry={onOpenAcpRegistry}
        onWorkspaceDataUpdated={onAiWorkspaceDataUpdated}
        onOpenRoadmap={(topicName) => onSelectRoadmapField(topicName)}
        onOpenNoteFile={(targetPath) => onOpenNoteFile(targetPath)}
        onOpenPracticeFile={onOpenPracticeFile}
        {onNotify}
        onPracticeCreated={() => {
          onRefreshWorkspace()
          practiceHubRef?.refreshList?.()
        }}
        onThreadsUpdated={onThreadsUpdated}
        onDraftThreadStarted={() => (isDraftingNewThread = true)}
        onThreadCleared={() => {
          isDraftingNewThread = false
          activeAiThreadId = null
        }}
        onActiveThreadChanged={(id) => {
          if (id) {
            isDraftingNewThread = false
            activeAiThreadId = id
          }
        }}
      />
    </div>
  {/if}

  {@render graphCanvas()}
</div>
