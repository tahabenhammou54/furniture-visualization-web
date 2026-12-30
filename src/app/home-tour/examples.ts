/** Homes anyone may walk through without an account or a plan. They ship with the app (assets/home-tour/<id>.json). */
export interface ExampleHome { id: string; name: string; about: string; rooms: number; area: number }

export const EXAMPLE_HOMES: ExampleHome[] = [
  { id: 'showcase', name: 'Sample home', about: 'One bedroom, open kitchen and a bright corner living room', rooms: 5, area: 75 },
  { id: 'example-apartment', name: 'City apartment', about: 'Balcony, study and a green bedroom', rooms: 8, area: 86 },
  { id: 'example-house', name: 'Family house', about: 'Terrace, dining room, kids room, stairs and a garage', rooms: 9, area: 121 },
];

export const isExample = (id: string) => EXAMPLE_HOMES.some((h) => h.id === id);
