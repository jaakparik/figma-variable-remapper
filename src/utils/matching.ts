import type { VariableInfo, VariableMapping, MatchSuggestion } from '../types';

interface MatchConfig {
  exactMatchWeight: number;
  suffixMatchWeight: number;
  prefixMatchWeight: number;
  lastSegmentWeight: number;
  fuzzyMatchThreshold: number;
  minConfidenceThreshold: number;
}

const DEFAULT_CONFIG: MatchConfig = {
  exactMatchWeight: 1.0,
  suffixMatchWeight: 0.9,
  prefixMatchWeight: 0.85,
  lastSegmentWeight: 0.8,
  fuzzyMatchThreshold: 0.6,
  minConfidenceThreshold: 0.5
};

// Levenshtein distance normalized to 0-1 similarity
function calculateSimilarity(source: string, target: string): number {
  const s1 = source.toLowerCase();
  const s2 = target.toLowerCase();

  if (s1 === s2) return 1;
  if (s1.length === 0 || s2.length === 0) return 0;

  const matrix: number[][] = [];

  for (let i = 0; i <= s1.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= s2.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= s1.length; i++) {
    for (let j = 1; j <= s2.length; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  const distance = matrix[s1.length][s2.length];
  const maxLength = Math.max(s1.length, s2.length);
  return 1 - distance / maxLength;
}

export function getLastSegment(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1];
}

function matchByStrategy(
  source: VariableInfo,
  candidates: VariableInfo[],
  config: MatchConfig
): MatchSuggestion[] {
  // Filter by type compatibility first
  const typeCompatible = candidates.filter(c => c.resolvedType === source.resolvedType);

  const suggestions: MatchSuggestion[] = [];

  for (const target of typeCompatible) {
    let confidence = 0;
    let matchReason = '';

    // Strategy 1: Exact match
    if (source.name.toLowerCase() === target.name.toLowerCase()) {
      confidence = config.exactMatchWeight;
      matchReason = 'Exact name match';
    }
    // Strategy 2: Source ends with target (main/card -> card)
    else if (source.name.toLowerCase().endsWith('/' + target.name.toLowerCase())) {
      confidence = config.suffixMatchWeight;
      matchReason = `Suffix match: "${target.name}"`;
    }
    // Strategy 3: Target ends with source (card -> main/card)
    else if (target.name.toLowerCase().endsWith('/' + source.name.toLowerCase())) {
      confidence = config.prefixMatchWeight;
      matchReason = `Found in path: "${target.name}"`;
    }
    // Strategy 4: Last segment match
    else if (getLastSegment(source.name).toLowerCase() === getLastSegment(target.name).toLowerCase()) {
      confidence = config.lastSegmentWeight;
      matchReason = `Last segment match: "${getLastSegment(source.name)}"`;
    }
    // Strategy 5: Fuzzy match on last segment
    else {
      const similarity = calculateSimilarity(
        getLastSegment(source.name),
        getLastSegment(target.name)
      );
      if (similarity >= config.fuzzyMatchThreshold) {
        confidence = similarity * 0.7; // Scale to max 0.7
        matchReason = `Similar name (${Math.round(similarity * 100)}%)`;
      }
    }

    if (confidence >= config.minConfidenceThreshold) {
      suggestions.push({
        sourceVariable: source,
        targetVariable: target,
        confidence,
        matchReason
      });
    }
  }

  // Sort by confidence descending
  return suggestions.sort((a, b) => b.confidence - a.confidence);
}

export function autoMatch(
  sourceVariables: VariableInfo[],
  localVariables: VariableInfo[]
): VariableMapping[] {
  const mappings: VariableMapping[] = [];
  const usedTargetIds = new Set<string>();

  // Sort sources by name specificity (longer paths first)
  const sortedSources = [...sourceVariables].sort(
    (a, b) => b.name.split('/').length - a.name.split('/').length
  );

  for (const source of sortedSources) {
    // Exclude already-used targets
    const availableTargets = localVariables.filter(v => !usedTargetIds.has(v.id));
    const suggestions = matchByStrategy(source, availableTargets, DEFAULT_CONFIG);

    if (suggestions.length > 0) {
      const best = suggestions[0];
      mappings.push({
        sourceVariableId: source.id,
        sourceVariableName: source.name,
        targetVariableId: best.targetVariable.id,
        targetVariableName: best.targetVariable.name,
        confidence: best.confidence,
        isManual: false
      });
      usedTargetIds.add(best.targetVariable.id);
    } else {
      // No match found
      mappings.push({
        sourceVariableId: source.id,
        sourceVariableName: source.name,
        targetVariableId: null,
        targetVariableName: null,
        confidence: 0,
        isManual: false
      });
    }
  }

  return mappings;
}

export function getSuggestions(
  source: VariableInfo,
  localVariables: VariableInfo[]
): MatchSuggestion[] {
  return matchByStrategy(source, localVariables, DEFAULT_CONFIG);
}
