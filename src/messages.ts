import type { VariableInfo, BoundVariableBinding, VariableMapping, MatchSuggestion } from './types';

// UI -> Code messages
export type UIToCodeMessage =
  | { type: 'INIT' }
  | { type: 'SCAN_SELECTION' }
  | { type: 'GET_LOCAL_VARIABLES' }
  | { type: 'RUN_AUTO_MATCH'; collectionId: string | null }
  | { type: 'SET_MAPPING'; mapping: VariableMapping }
  | { type: 'SET_MAPPINGS'; mappings: VariableMapping[] }
  | { type: 'APPLY_MAPPINGS'; mappings: VariableMapping[] }
  | { type: 'CLOSE' };

// Code -> UI messages
export type CodeToUIMessage =
  | { type: 'INIT_COMPLETE'; selectionCount: number }
  | { type: 'SELECTION_CHANGED'; selectionCount: number }
  | { type: 'SCAN_COMPLETE'; bindings: BoundVariableBinding[]; sourceVariables: VariableInfo[] }
  | { type: 'LOCAL_VARIABLES'; variables: VariableInfo[] }
  | { type: 'AUTO_MATCH_COMPLETE'; mappings: VariableMapping[]; suggestions: MatchSuggestion[] }
  | { type: 'MAPPING_APPLIED'; successCount: number; failCount: number }
  | { type: 'ERROR'; message: string }
  | { type: 'PROGRESS'; step: string; percent: number };
