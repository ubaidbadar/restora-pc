const THEMES = [
  { value: 'indigo', label: 'Midnight Indigo', mood: 'Classic' },
  { value: 'saffron', label: 'Saffron', mood: 'Warm' },
  { value: 'emerald', label: 'Emerald', mood: 'Fresh' },
  { value: 'ocean', label: 'Ocean', mood: 'Calm' },
  { value: 'bordeaux', label: 'Bordeaux', mood: 'Fine dining' },
  { value: 'onyx', label: 'Onyx & Gold', mood: 'Luxury' },
  { value: 'espresso', label: 'Espresso & Cream', mood: 'Coffeehouse' },
  { value: 'orchid', label: 'Velvet Orchid', mood: 'Plum' },
  { value: 'olive', label: 'Olive Grove', mood: 'Botanical' },
] as const;

export type ThemeName = (typeof THEMES)[number]['value'];

export default THEMES;
