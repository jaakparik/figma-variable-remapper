/// <reference types="@figma/plugin-typings" />

import { scanSelection, getUniqueVariableIds } from './utils/variable-walker';
import { autoMatch } from './utils/matching';
import type { VariableInfo, VariableMapping, BoundVariableBinding, VariableResolvedType } from './types';
import type { UIToCodeMessage, CodeToUIMessage } from './messages';

// Show UI
figma.showUI(__html__, {
  width: 500,
  height: 600,
  themeColors: true
});

// State
let currentBindings: BoundVariableBinding[] = [];
let localVariables: VariableInfo[] = [];

// Helper to send messages to UI
function postToUI(msg: CodeToUIMessage) {
  figma.ui.postMessage(msg);
}

// Convert Figma Variable to VariableInfo
async function toVariableInfo(variable: Variable): Promise<VariableInfo> {
  const collection = await figma.variables.getVariableCollectionByIdAsync(
    variable.variableCollectionId
  );
  const nameParts = variable.name.split('/');
  return {
    id: variable.id,
    name: variable.name,
    resolvedType: variable.resolvedType as VariableResolvedType,
    collectionId: variable.variableCollectionId,
    collectionName: collection ? collection.name : 'Unknown',
    lastSegment: nameParts[nameParts.length - 1]
  };
}

// Handle messages from UI
figma.ui.onmessage = async (msg: UIToCodeMessage) => {
  try {
    switch (msg.type) {
      case 'INIT':
        postToUI({
          type: 'INIT_COMPLETE',
          selectionCount: figma.currentPage.selection.length
        });
        break;

      case 'SCAN_SELECTION':
        if (figma.currentPage.selection.length === 0) {
          postToUI({ type: 'ERROR', message: 'Please select at least one node' });
          return;
        }

        postToUI({ type: 'PROGRESS', step: 'Scanning nodes...', percent: 10 });

        currentBindings = await scanSelection();

        if (currentBindings.length === 0) {
          postToUI({ type: 'ERROR', message: 'No variable bindings found in selection' });
          return;
        }

        postToUI({ type: 'PROGRESS', step: 'Processing variables...', percent: 50 });

        // Extract unique variables
        const uniqueVarIds = getUniqueVariableIds(currentBindings);
        const sourceVariables: VariableInfo[] = [];

        for (const id of uniqueVarIds) {
          const variable = await figma.variables.getVariableByIdAsync(id);
          if (variable) {
            sourceVariables.push(await toVariableInfo(variable));
          }
        }

        postToUI({
          type: 'SCAN_COMPLETE',
          bindings: currentBindings,
          sourceVariables
        });
        break;

      case 'GET_LOCAL_VARIABLES':
        postToUI({ type: 'PROGRESS', step: 'Loading local variables...', percent: 30 });

        const allLocalVars = await figma.variables.getLocalVariablesAsync();
        localVariables = await Promise.all(allLocalVars.map(toVariableInfo));

        postToUI({
          type: 'LOCAL_VARIABLES',
          variables: localVariables
        });
        break;

      case 'RUN_AUTO_MATCH':
        // Get source variables from current bindings
        const uniqueIds = getUniqueVariableIds(currentBindings);
        const fullSourceVars: VariableInfo[] = [];

        for (const id of uniqueIds) {
          const variable = await figma.variables.getVariableByIdAsync(id);
          if (variable) {
            fullSourceVars.push(await toVariableInfo(variable));
          }
        }

        // Filter local variables by collection if specified
        const targetVariables = msg.collectionId
          ? localVariables.filter(v => v.collectionId === msg.collectionId)
          : localVariables;

        const mappings = autoMatch(fullSourceVars, targetVariables);

        postToUI({
          type: 'AUTO_MATCH_COMPLETE',
          mappings,
          suggestions: []
        });
        break;

      case 'APPLY_MAPPINGS':
        let successCount = 0;
        let failCount = 0;

        postToUI({ type: 'PROGRESS', step: 'Applying mappings...', percent: 10 });

        const validMappings = msg.mappings.filter(m => m.targetVariableId !== null);
        const totalMappings = validMappings.length;
        let processed = 0;

        for (const mapping of validMappings) {
          if (!mapping.targetVariableId) continue;

          const targetVariable = await figma.variables.getVariableByIdAsync(mapping.targetVariableId);
          if (!targetVariable) {
            failCount++;
            continue;
          }

          // Find all bindings for this source variable
          const bindingsToUpdate = currentBindings.filter(
            b => b.variableId === mapping.sourceVariableId
          );

          for (const binding of bindingsToUpdate) {
            try {
              const node = await figma.getNodeByIdAsync(binding.nodeId) as SceneNode;
              if (!node) {
                failCount++;
                continue;
              }

              // Handle array fields (fills, strokes)
              if (binding.arrayIndex !== undefined && (binding.field === 'fills' || binding.field === 'strokes')) {
                const paints = (node as GeometryMixin)[binding.field as 'fills' | 'strokes'];
                if (paints && Array.isArray(paints) && paints !== figma.mixed) {
                  const newPaints = [...paints];
                  const paint = newPaints[binding.arrayIndex];
                  if (paint && paint.type === 'SOLID') {
                    // Use the helper to create a new paint with the variable bound
                    const boundPaint = figma.variables.setBoundVariableForPaint(
                      paint,
                      'color',
                      targetVariable
                    );
                    newPaints[binding.arrayIndex] = boundPaint;
                    (node as GeometryMixin)[binding.field as 'fills' | 'strokes'] = newPaints;
                    successCount++;
                  } else {
                    failCount++;
                  }
                } else {
                  failCount++;
                }
              } else if ('setBoundVariable' in node) {
                // Simple field binding
                (node as any).setBoundVariable(binding.field, targetVariable);
                successCount++;
              } else {
                failCount++;
              }
            } catch (e) {
              console.error('Failed to update binding:', e);
              failCount++;
            }
          }

          processed++;
          postToUI({
            type: 'PROGRESS',
            step: `Remapping variables...`,
            percent: 10 + Math.round((processed / totalMappings) * 80)
          });
        }

        postToUI({
          type: 'MAPPING_APPLIED',
          successCount,
          failCount
        });

        if (successCount > 0) {
          figma.notify(`Remapped ${successCount} variable binding${successCount !== 1 ? 's' : ''}${failCount > 0 ? ` (${failCount} failed)` : ''}`);
        } else if (failCount > 0) {
          figma.notify(`Failed to remap ${failCount} binding${failCount !== 1 ? 's' : ''}`, { error: true });
        }
        break;

      case 'CLOSE':
        figma.closePlugin();
        break;
    }
  } catch (error) {
    console.error('Plugin error:', error);
    postToUI({
      type: 'ERROR',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
};

// Listen for selection changes
figma.on('selectionchange', () => {
  postToUI({
    type: 'SELECTION_CHANGED',
    selectionCount: figma.currentPage.selection.length
  });
});
