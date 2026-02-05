import type { BoundVariableBinding, VariableResolvedType } from '../types';

// Fields that can have variable bindings
const BINDABLE_FIELDS = [
  // Dimension fields
  'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'itemSpacing', 'counterAxisSpacing',
  // Paint fields (arrays)
  'fills', 'strokes',
  // Effects (arrays)
  'effects',
  // Other
  'opacity', 'cornerRadius',
  'topLeftRadius', 'topRightRadius', 'bottomLeftRadius', 'bottomRightRadius',
  // Text specific
  'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
  'paragraphSpacing', 'paragraphIndent',
  // Character specific
  'characters'
];

async function extractBindingsFromNode(
  node: SceneNode,
  bindings: BoundVariableBinding[]
): Promise<void> {
  if (!('boundVariables' in node) || !node.boundVariables) {
    return;
  }

  const bv = node.boundVariables as Record<string, any>;

  for (const field of Object.keys(bv)) {
    const binding = bv[field];
    if (!binding) continue;

    // Handle array fields (fills, strokes, effects)
    if (Array.isArray(binding)) {
      for (let i = 0; i < binding.length; i++) {
        const item = binding[i];
        if (item && item.type === 'VARIABLE_ALIAS') {
          const variable = await figma.variables.getVariableByIdAsync(item.id);
          if (variable) {
            bindings.push({
              nodeId: node.id,
              nodeName: node.name,
              nodeType: node.type,
              field: field,
              variableId: item.id,
              variableName: variable.name,
              variableType: variable.resolvedType as VariableResolvedType,
              arrayIndex: i
            });
          }
        }
      }
    } else if (binding.type === 'VARIABLE_ALIAS') {
      const variable = await figma.variables.getVariableByIdAsync(binding.id);
      if (variable) {
        bindings.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          field: field,
          variableId: binding.id,
          variableName: variable.name,
          variableType: variable.resolvedType as VariableResolvedType
        });
      }
    }
  }
}

async function walkNodes(
  nodes: readonly SceneNode[],
  bindings: BoundVariableBinding[]
): Promise<void> {
  for (const node of nodes) {
    await extractBindingsFromNode(node, bindings);

    // Recursively process children
    if ('children' in node) {
      await walkNodes(node.children, bindings);
    }
  }
}

export async function scanSelection(): Promise<BoundVariableBinding[]> {
  const bindings: BoundVariableBinding[] = [];
  await walkNodes(figma.currentPage.selection, bindings);
  return bindings;
}

export function getUniqueVariableIds(bindings: BoundVariableBinding[]): string[] {
  return [...new Set(bindings.map(b => b.variableId))];
}
