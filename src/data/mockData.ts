import type { DietaryRestriction, MenuItem, Restaurant } from '../types/journey.ts';
import {
  CONCEPTS,
  GENERATED_RESTAURANTS,
  getAllGeneratedMenuItems,
  getGeneratedMenuByRestaurantId,
  REGIONS,
} from './catalogGenerator.ts';

export { REGIONS, CONCEPTS };

export const DIETARY_RESTRICTIONS: DietaryRestriction[] = [
  'Sem glúten',
  'Sem lactose',
  'Vegano',
  'Vegetariano',
];

export interface PersonaShortcut {
  id: string;
  label: string;
  query: string;
  hint: string;
}

export const PERSONA_SHORTCUTS: PersonaShortcut[] = [
  {
    id: 'exec-faria-lima',
    label: 'Faria Lima',
    query: 'Almoço tranquilo na Faria Lima pra reunião',
    hint: 'Clima calmo e bom serviço',
  },
  {
    id: 'jantar-bela-vista',
    label: 'Bela Vista',
    query: 'Jantar gostoso perto de casa na Bela Vista',
    hint: 'Acolhedor de bairro',
  },
  {
    id: 'especial-vinhos',
    label: 'Noite especial',
    query: 'Lugar especial com bons vinhos pra hoje',
    hint: 'Carta de vinhos',
  },
  {
    id: 'rapido-osasco',
    label: 'Osasco até R$ 50',
    query: 'Almoço bom e em conta em Osasco (até R$ 50)',
    hint: 'Bom e em conta',
  },
];

export const RESERVATION_TIME_SLOTS = ['12:30', '13:00', '19:30', '20:30'];

export const FEEDBACK_TAGS = [
  'Comida deliciosa',
  'Ótimo atendimento',
  'Ambiente legal',
  'Demorou muito',
  'Muito barulho',
];

export const RESTAURANTS: Restaurant[] = GENERATED_RESTAURANTS;

export function getRestaurantById(id: string): Restaurant | undefined {
  return RESTAURANTS.find((r) => r.id === id);
}

export function getMenuByRestaurantId(restaurantId: string): MenuItem[] {
  return getGeneratedMenuByRestaurantId(restaurantId);
}

export function getAllMenuItems(): MenuItem[] {
  return getAllGeneratedMenuItems();
}
