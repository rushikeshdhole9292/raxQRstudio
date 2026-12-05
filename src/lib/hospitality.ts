import type { DietaryType, HospitalityCategory } from '../types.ts';

export const HOSPITALITY_CATEGORIES: Array<{
  id: HospitalityCategory;
  label: string;
  pluralLabel: string;
  defaultSpecialty: string;
}> = [
  { id: 'restobar', label: 'RestoBar', pluralLabel: 'RestoBars', defaultSpecialty: 'Craft Cocktails & Modern Indian Kitchen' },
  { id: 'restaurant', label: 'Restaurant', pluralLabel: 'Restaurants', defaultSpecialty: 'Chef Tasting Menu & Signature Dining' },
  { id: 'hotel', label: 'Hotel', pluralLabel: 'Hotels', defaultSpecialty: 'Boutique Suites, Room Dining & Concierge' },
  { id: 'bar', label: 'Bar & Lounge', pluralLabel: 'Bars', defaultSpecialty: 'Craft Spirits, Tapas & Late-Night Vinyl' },
  { id: 'lodge', label: 'Lodge', pluralLabel: 'Lodges', defaultSpecialty: 'Heritage Retreats, Cottages & Bonfire Dining' },
];

export const DIETARY_LABELS: Record<DietaryType, string> = {
  veg: 'Veg',
  non_veg: 'Non-Veg',
  egg: 'Eggetarian',
  drink: 'Bar / Beverage',
  room: 'Stay / Package',
  none: 'House Special',
};

export function getHospitalityCategoryLabel(category: string): string {
  const found = HOSPITALITY_CATEGORIES.find((c) => c.id === category);
  return found ? found.label : 'Hospitality';
}

export function slugifyBusinessName(name: string): string {
  const cleaned = (name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'hospitality-venue';
}
