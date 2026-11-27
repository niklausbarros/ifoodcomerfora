import type { DietaryRestriction, MenuItem } from '../types/journey.ts';

function normalizeTag(tag: string): string {
  return tag
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function getItemRestrictionViolations(
  item: Pick<MenuItem, 'tags'>,
  restrictions: DietaryRestriction[]
): string[] {
  if (!restrictions.length) return [];

  const normalizedTags = new Set(item.tags.map(normalizeTag));
  const violations: string[] = [];

  for (const restriction of restrictions) {
    switch (restriction) {
      case 'Sem glúten':
        if (!normalizedTags.has('sem gluten')) {
          violations.push('Pode conter glúten');
        }
        break;
      case 'Sem lactose':
        if (!normalizedTags.has('sem lactose')) {
          violations.push('Pode conter lactose');
        }
        break;
      case 'Vegano':
        if (!normalizedTags.has('vegano')) {
          violations.push('Não vegano');
        }
        break;
      case 'Vegetariano':
        if (!normalizedTags.has('vegetariano') && !normalizedTags.has('vegano')) {
          violations.push('Contém proteína animal');
        }
        break;
    }
  }

  return violations;
}

export function isItemCompatibleWithRestrictions(
  item: Pick<MenuItem, 'tags'>,
  restrictions: DietaryRestriction[]
): boolean {
  return getItemRestrictionViolations(item, restrictions).length === 0;
}

export function buildAllergenNote(
  item: MenuItem,
  restrictions: DietaryRestriction[]
): string {
  const positiveTags = item.tags.filter((t) =>
    ['sem glúten', 'sem lactose', 'vegano', 'vegetariano', 'sem álcool', 'alcoólico'].includes(
      t.toLowerCase()
    )
  );

  if (restrictions.length === 0) {
    if (positiveTags.length > 0) {
      return `Perfil confirmado no cardápio: ${positiveTags.join(', ')}.`;
    }
    return `Preparado segundo a receita tradicional da casa (${item.tags.join(', ')}).`;
  }

  const violations = getItemRestrictionViolations(item, restrictions);
  if (violations.length === 0) {
    return `100% compatível com ${restrictions.join(' e ')} (${positiveTags.join(', ')}).`;
  }

  return `Atenção às restrições (${restrictions.join(', ')}): ${violations.join('; ')}.`;
}
