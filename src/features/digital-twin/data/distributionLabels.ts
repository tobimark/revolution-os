import type { GenerationRecipe } from '../../../../shared/twin/inventory';

export const distributionLabel: Record<GenerationRecipe['distribution'], string> = {
  uniform: 'Uniform',
  'near-doors': 'Near doors first',
  'rear-heavy': 'Rear first',
};
