import type { VariableInfo, VariableMapping, BoundVariableBinding, VariableResolvedType } from './types';
import type { UIToCodeMessage, CodeToUIMessage } from './messages';

interface TypeFilters {
  COLOR: boolean;
  FLOAT: boolean;
  STRING: boolean;
  BOOLEAN: boolean;
}

interface UIState {
  mode: 'automatic' | 'manual';
  selectionCount: number;
  sourceVariables: VariableInfo[];
  localVariables: VariableInfo[];
  bindings: BoundVariableBinding[];
  mappings: VariableMapping[];
  selectedSourceId: string | null;
  selectedTargetId: string | null;
  searchSource: string;
  searchTarget: string;
  isProcessing: boolean;
  progressStep: string;
  progressPercent: number;
  error: string | null;
  typeFilters: TypeFilters;
  selectedCollectionId: string | null; // null = all collections
}

const state: UIState = {
  mode: 'automatic',
  selectionCount: 0,
  sourceVariables: [],
  localVariables: [],
  bindings: [],
  mappings: [],
  selectedSourceId: null,
  selectedTargetId: null,
  searchSource: '',
  searchTarget: '',
  isProcessing: false,
  progressStep: '',
  progressPercent: 0,
  error: null,
  typeFilters: {
    COLOR: true,
    FLOAT: true,
    STRING: true,
    BOOLEAN: true
  },
  selectedCollectionId: null
};

// Get unique collections from local variables
function getCollections(): Array<{id: string, name: string}> {
  const seen = new Map<string, string>();
  for (const v of state.localVariables) {
    if (!seen.has(v.collectionId)) {
      seen.set(v.collectionId, v.collectionName);
    }
  }
  return Array.from(seen.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

// Filter local variables by selected collection
function getFilteredLocalVariables(): VariableInfo[] {
  if (!state.selectedCollectionId) {
    return state.localVariables;
  }
  return state.localVariables.filter(v => v.collectionId === state.selectedCollectionId);
}

// Post message to plugin code
function postMessage(msg: UIToCodeMessage) {
  parent.postMessage({ pluginMessage: msg }, '*');
}

// Get elements
const contentEl = document.getElementById('content')!;
const selectionInfoEl = document.getElementById('selectionInfo')!;
const summaryEl = document.getElementById('summary')!;
const applyBtn = document.getElementById('applyBtn') as HTMLButtonElement;
const scanBtn = document.getElementById('scanBtn') as HTMLButtonElement;

// Render functions
function render() {
  if (state.isProcessing) {
    renderProgress();
  } else if (state.error) {
    renderError();
  } else if (state.sourceVariables.length === 0) {
    renderEmpty();
  } else if (state.mode === 'automatic') {
    renderAutomaticMode();
  } else {
    renderManualMode();
  }

  updateSummary();
  updateButtons();
}

function renderEmpty() {
  contentEl.innerHTML = `
    <div class="empty-state">
      <p>Select components with bound variables, then click "Scan Selection" to find variables to remap.</p>
    </div>
  `;
}

function renderProgress() {
  contentEl.innerHTML = `
    <div class="progress">
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${state.progressPercent}%"></div>
      </div>
      <div class="progress-text">${state.progressStep}</div>
    </div>
  `;
}

function renderError() {
  contentEl.innerHTML = `
    <div class="error-message">${state.error}</div>
    <div class="empty-state">
      <p>Select components with bound variables, then click "Scan Selection" to try again.</p>
    </div>
  `;
  state.error = null;
}

function renderAutomaticMode() {
  const filteredMappings = getFilteredMappings();
  const collections = getCollections();
  const filteredLocalVars = getFilteredLocalVariables();

  // Collection selector
  const collectionOptions = collections.map(c =>
    `<option value="${c.id}" ${c.id === state.selectedCollectionId ? 'selected' : ''}>${c.name}</option>`
  ).join('');

  const collectionSelector = collections.length > 1 ? `
    <div class="collection-selector">
      <label>Target collection:</label>
      <select id="collectionSelect">
        <option value="">All collections (${collections.length})</option>
        ${collectionOptions}
      </select>
    </div>
  ` : '';

  if (filteredMappings.length === 0) {
    contentEl.innerHTML = `
      ${collectionSelector}
      <div class="empty-state">
        <p>No variables match the current type filters. Try enabling more types above.</p>
      </div>
    `;
    setupCollectionHandler();
    return;
  }

  const html = filteredMappings.map(mapping => {
    const source = state.sourceVariables.find(v => v.id === mapping.sourceVariableId);
    const confidenceClass = mapping.confidence >= 0.85 ? 'high' :
                           mapping.confidence >= 0.6 ? 'medium' : 'low';

    // Build target options - only show variables of same type, filtered by collection
    const compatibleTargets = filteredLocalVars.filter(
      v => source && v.resolvedType === source.resolvedType
    );

    const options = compatibleTargets.map(t =>
      `<option value="${t.id}" ${t.id === mapping.targetVariableId ? 'selected' : ''}>
        ${t.collectionName}/${t.name}
      </option>`
    ).join('');

    // Get target variable for display
    const targetVar = mapping.targetVariableId
      ? state.localVariables.find(v => v.id === mapping.targetVariableId)
      : null;

    return `
      <div class="mapping-row" data-source-id="${mapping.sourceVariableId}">
        <div class="source-var">
          <div class="var-name" title="${source ? source.collectionName + '/' : ''}${mapping.sourceVariableName}">${mapping.sourceVariableName}</div>
          <div class="var-type">${source ? source.collectionName : 'Unknown'} · ${source?.resolvedType || 'UNKNOWN'}</div>
        </div>
        <span class="arrow">→</span>
        <select class="target-select" data-source-id="${mapping.sourceVariableId}">
          <option value="">-- Unmapped --</option>
          ${options}
        </select>
        ${mapping.targetVariableId ?
          `<span class="confidence ${confidenceClass}">${Math.round(mapping.confidence * 100)}%</span>
           <button class="unmap-btn" data-source-id="${mapping.sourceVariableId}" title="Remove mapping">
             <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5">
               <path d="M3 3l8 8M11 3l-8 8"/>
             </svg>
           </button>`
          : ''}
      </div>
    `;
  }).join('');

  contentEl.innerHTML = `${collectionSelector}<div class="mapping-list">${html}</div>`;
  setupCollectionHandler();

  // Add change handlers for select dropdowns
  contentEl.querySelectorAll('.target-select').forEach(select => {
    select.addEventListener('change', (e) => {
      const target = e.target as HTMLSelectElement;
      const sourceId = target.dataset.sourceId!;
      const targetId = target.value || null;
      const targetVar = state.localVariables.find(v => v.id === targetId);

      // Update local state
      const mappingIndex = state.mappings.findIndex(m => m.sourceVariableId === sourceId);
      if (mappingIndex !== -1) {
        state.mappings[mappingIndex] = {
          ...state.mappings[mappingIndex],
          targetVariableId: targetId,
          targetVariableName: targetVar?.name || null,
          confidence: targetId ? 1 : 0,
          isManual: true
        };
      }

      render();
    });
  });

  // Add click handlers for unmap buttons
  contentEl.querySelectorAll('.unmap-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const sourceId = (btn as HTMLElement).dataset.sourceId!;
      const mappingIndex = state.mappings.findIndex(m => m.sourceVariableId === sourceId);
      if (mappingIndex !== -1) {
        state.mappings[mappingIndex] = {
          ...state.mappings[mappingIndex],
          targetVariableId: null,
          targetVariableName: null,
          confidence: 0,
          isManual: true
        };
      }
      render();
    });
  });
}

function setupCollectionHandler() {
  const collectionSelect = document.getElementById('collectionSelect') as HTMLSelectElement;
  if (collectionSelect) {
    collectionSelect.addEventListener('change', () => {
      state.selectedCollectionId = collectionSelect.value || null;
      // Re-run auto-match with the new collection filter
      if (state.mode === 'automatic' && state.sourceVariables.length > 0) {
        postMessage({ type: 'RUN_AUTO_MATCH', collectionId: state.selectedCollectionId });
      }
      render();
    });
  }
}

function renderManualMode() {
  const filteredSources = filterVariables(state.sourceVariables, state.searchSource);
  const filteredTargets = filterVariables(state.localVariables, state.searchTarget);

  contentEl.innerHTML = `
    <div class="split-panel">
      <div class="panel">
        <div class="panel-header">Source Variables (${state.sourceVariables.length})</div>
        <div class="panel-search">
          <input type="text" id="searchSource" placeholder="Search..." value="${state.searchSource}">
        </div>
        <div class="panel-list" id="sourceList">
          ${renderVariableList(filteredSources, 'source')}
        </div>
      </div>
      <div class="panel">
        <div class="panel-header">Local Variables (${state.localVariables.length})</div>
        <div class="panel-search">
          <input type="text" id="searchTarget" placeholder="Search..." value="${state.searchTarget}">
        </div>
        <div class="panel-list" id="targetList">
          ${renderVariableList(filteredTargets, 'target')}
        </div>
      </div>
    </div>
    ${renderMappingInfo()}
  `;

  setupManualModeHandlers();
}

function renderVariableList(variables: VariableInfo[], side: 'source' | 'target'): string {
  if (variables.length === 0) {
    return '<div class="empty-state" style="padding: 20px; height: auto;"><p>No variables found</p></div>';
  }

  return variables.map(v => {
    const mapping = state.mappings.find(m =>
      side === 'source' ? m.sourceVariableId === v.id : m.targetVariableId === v.id
    );
    const isSelected = side === 'source'
      ? state.selectedSourceId === v.id
      : state.selectedTargetId === v.id;
    const isMapped = mapping !== undefined && mapping.targetVariableId !== null;

    return `
      <div class="var-item ${isSelected ? 'selected' : ''} ${isMapped ? 'mapped' : ''}"
           data-id="${v.id}" data-side="${side}">
        <span class="connection-dot ${isMapped ? 'connected' : ''}"></span>
        <div class="var-item-info">
          <div class="var-name" title="${v.collectionName}/${v.name}">${v.name}</div>
          <div class="var-type">${v.collectionName} · ${v.resolvedType}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderMappingInfo(): string {
  if (!state.selectedSourceId) {
    return `
      <div class="mapping-info">
        <p style="text-align: center; color: var(--figma-color-text-tertiary);">
          Select a source variable, then select a target to create a mapping
        </p>
      </div>
    `;
  }

  const sourceVar = state.sourceVariables.find(v => v.id === state.selectedSourceId);
  const mapping = state.mappings.find(m => m.sourceVariableId === state.selectedSourceId);
  const targetVar = mapping?.targetVariableId
    ? state.localVariables.find(v => v.id === mapping.targetVariableId)
    : null;

  return `
    <div class="mapping-info">
      <div class="mapping-info-row">
        <span class="mapping-label">Source</span>
        <span class="mapping-value">${sourceVar?.name || 'Unknown'}</span>
      </div>
      <div class="mapping-info-row">
        <span class="mapping-label">Target</span>
        <span class="mapping-value">${targetVar?.name || '(unmapped)'}</span>
      </div>
      ${targetVar ? `
        <div class="mapping-info-row">
          <button class="btn btn-secondary btn-small" id="unmapBtn">Unmap</button>
        </div>
      ` : ''}
    </div>
  `;
}

function filterVariables(variables: VariableInfo[], search: string): VariableInfo[] {
  let filtered = variables;

  // Filter by enabled types
  filtered = filtered.filter(v => state.typeFilters[v.resolvedType as keyof TypeFilters]);

  // Filter by search
  if (search) {
    const lower = search.toLowerCase();
    filtered = filtered.filter(v => v.name.toLowerCase().includes(lower));
  }

  return filtered;
}

function getFilteredMappings(): VariableMapping[] {
  return state.mappings.filter(m => {
    const source = state.sourceVariables.find(v => v.id === m.sourceVariableId);
    return source && state.typeFilters[source.resolvedType as keyof TypeFilters];
  });
}

function setupManualModeHandlers() {
  // Search handlers
  const searchSourceEl = document.getElementById('searchSource') as HTMLInputElement;
  const searchTargetEl = document.getElementById('searchTarget') as HTMLInputElement;

  searchSourceEl?.addEventListener('input', (e) => {
    state.searchSource = (e.target as HTMLInputElement).value;
    render();
  });

  searchTargetEl?.addEventListener('input', (e) => {
    state.searchTarget = (e.target as HTMLInputElement).value;
    render();
  });

  // Variable item click handlers
  contentEl.querySelectorAll('.var-item').forEach(item => {
    item.addEventListener('click', () => {
      const id = (item as HTMLElement).dataset.id!;
      const side = (item as HTMLElement).dataset.side as 'source' | 'target';

      if (side === 'source') {
        state.selectedSourceId = state.selectedSourceId === id ? null : id;
        state.selectedTargetId = null;
      } else {
        // Only allow selecting target if source is selected
        if (state.selectedSourceId) {
          const sourceVar = state.sourceVariables.find(v => v.id === state.selectedSourceId);
          const targetVar = state.localVariables.find(v => v.id === id);

          // Check type compatibility
          if (sourceVar && targetVar && sourceVar.resolvedType === targetVar.resolvedType) {
            // Create mapping
            const mappingIndex = state.mappings.findIndex(m => m.sourceVariableId === state.selectedSourceId);
            if (mappingIndex !== -1) {
              state.mappings[mappingIndex] = {
                ...state.mappings[mappingIndex],
                targetVariableId: id,
                targetVariableName: targetVar.name,
                confidence: 1,
                isManual: true
              };
            }
            state.selectedSourceId = null;
          }
        }
      }

      render();
    });
  });

  // Unmap button
  const unmapBtn = document.getElementById('unmapBtn');
  unmapBtn?.addEventListener('click', () => {
    if (state.selectedSourceId) {
      const mappingIndex = state.mappings.findIndex(m => m.sourceVariableId === state.selectedSourceId);
      if (mappingIndex !== -1) {
        state.mappings[mappingIndex] = {
          ...state.mappings[mappingIndex],
          targetVariableId: null,
          targetVariableName: null,
          confidence: 0,
          isManual: true
        };
      }
      render();
    }
  });
}

function updateSummary() {
  const filteredMappings = getFilteredMappings();
  const mapped = filteredMappings.filter(m => m.targetVariableId !== null).length;
  const total = filteredMappings.length;

  if (state.mappings.length === 0) {
    summaryEl.textContent = '';
  } else if (total === 0) {
    summaryEl.textContent = 'No variables match filters';
  } else {
    summaryEl.textContent = `${mapped} of ${total} mapped`;
  }
}

function updateFilterToggles() {
  document.querySelectorAll('.filter-toggle').forEach(toggle => {
    const type = (toggle as HTMLElement).dataset.type as keyof TypeFilters;
    if (state.typeFilters[type]) {
      toggle.classList.add('active');
    } else {
      toggle.classList.remove('active');
    }
  });
}

function updateButtons() {
  const filteredMappings = getFilteredMappings();
  const hasMappings = filteredMappings.some(m => m.targetVariableId !== null);
  applyBtn.disabled = !hasMappings || state.isProcessing;
  scanBtn.disabled = state.isProcessing;
}

function updateSelectionInfo(count: number) {
  state.selectionCount = count;
  selectionInfoEl.textContent = count === 0
    ? 'No selection'
    : `${count} node${count !== 1 ? 's' : ''} selected`;
}

// Message handler
window.onmessage = (event) => {
  const msg = event.data.pluginMessage as CodeToUIMessage;

  switch (msg.type) {
    case 'INIT_COMPLETE':
      updateSelectionInfo(msg.selectionCount);
      break;

    case 'SELECTION_CHANGED':
      updateSelectionInfo(msg.selectionCount);
      break;

    case 'SCAN_COMPLETE':
      state.isProcessing = false;
      state.bindings = msg.bindings;
      state.sourceVariables = msg.sourceVariables;

      // Initialize mappings as unmapped
      state.mappings = msg.sourceVariables.map(v => ({
        sourceVariableId: v.id,
        sourceVariableName: v.name,
        targetVariableId: null,
        targetVariableName: null,
        confidence: 0,
        isManual: false
      }));

      // Auto-run matching if in automatic mode
      if (state.mode === 'automatic' && state.localVariables.length > 0) {
        postMessage({ type: 'RUN_AUTO_MATCH', collectionId: state.selectedCollectionId });
      }

      render();
      break;

    case 'LOCAL_VARIABLES':
      state.localVariables = msg.variables;

      // Auto-run matching if we have source variables
      if (state.mode === 'automatic' && state.sourceVariables.length > 0) {
        postMessage({ type: 'RUN_AUTO_MATCH', collectionId: state.selectedCollectionId });
      }

      render();
      break;

    case 'AUTO_MATCH_COMPLETE':
      state.isProcessing = false;
      state.mappings = msg.mappings;
      render();
      break;

    case 'MAPPING_APPLIED':
      state.isProcessing = false;
      render();
      break;

    case 'ERROR':
      state.isProcessing = false;
      state.error = msg.message;
      render();
      break;

    case 'PROGRESS':
      state.isProcessing = true;
      state.progressStep = msg.step;
      state.progressPercent = msg.percent;
      render();
      break;
  }
};

// Initialize
function init() {
  // Mode toggle
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.mode = (btn as HTMLElement).dataset.mode as 'automatic' | 'manual';
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedSourceId = null;
      state.selectedTargetId = null;
      render();
    });
  });

  // Type filter toggles
  document.querySelectorAll('.filter-toggle').forEach(toggle => {
    toggle.addEventListener('click', () => {
      const type = (toggle as HTMLElement).dataset.type as keyof TypeFilters;
      state.typeFilters[type] = !state.typeFilters[type];
      updateFilterToggles();
      render();
    });
  });

  // Scan button
  scanBtn.addEventListener('click', () => {
    state.isProcessing = true;
    state.error = null;
    state.sourceVariables = [];
    state.mappings = [];
    render();
    postMessage({ type: 'SCAN_SELECTION' });
    postMessage({ type: 'GET_LOCAL_VARIABLES' });
  });

  // Apply button
  applyBtn.addEventListener('click', () => {
    state.isProcessing = true;
    render();
    // Only apply mappings for currently filtered types
    const filteredMappings = getFilteredMappings();
    postMessage({ type: 'APPLY_MAPPINGS', mappings: filteredMappings });
  });

  // Request initial state
  postMessage({ type: 'INIT' });
}

init();
