// Variable types supported by Figma
export type VariableResolvedType = 'COLOR' | 'FLOAT' | 'STRING' | 'BOOLEAN';

// Simplified variable info for UI display
export interface VariableInfo {
  id: string;
  name: string;
  resolvedType: VariableResolvedType;
  collectionId: string;
  collectionName: string;
  lastSegment: string; // e.g., "background" from "main/card/background"
}

// A binding between a node and a variable
export interface BoundVariableBinding {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  field: string; // e.g., "fills", "strokes", "width"
  variableId: string;
  variableName: string;
  variableType: VariableResolvedType;
  arrayIndex?: number; // For array fields like fills/strokes
}

// Mapping between source and target variables
export interface VariableMapping {
  sourceVariableId: string;
  sourceVariableName: string;
  targetVariableId: string | null;
  targetVariableName: string | null;
  confidence: number; // 0-1, for auto-matching
  isManual: boolean;
}

// Match suggestion from auto-matching
export interface MatchSuggestion {
  sourceVariable: VariableInfo;
  targetVariable: VariableInfo;
  confidence: number;
  matchReason: string;
}

// State for the plugin UI
export interface PluginState {
  mode: 'automatic' | 'manual';
  selectionCount: number;
  sourceVariables: VariableInfo[];
  localVariables: VariableInfo[];
  bindings: BoundVariableBinding[];
  mappings: VariableMapping[];
  isProcessing: boolean;
  lastError: string | null;
}
