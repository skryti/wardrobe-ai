import type { BodyShape, StyleGender } from '../../types';

export interface RealModelDef {
  id: string;
  name: string;
  gender: StyleGender;
  bodyShape: BodyShape;
  bodyLabel: string;
  photoUrl: string;
}

export const REAL_MODELS: RealModelDef[] = [
  // Women's studio models (4 distinct body types)
  {
    id: 'women-aanya',
    name: 'Aanya',
    gender: 'women',
    bodyShape: 'slim',
    bodyLabel: 'Slim / Petite',
    photoUrl: '/models/women-aanya.jpg',
  },
  {
    id: 'women-zara',
    name: 'Zara',
    gender: 'women',
    bodyShape: 'pear',
    bodyLabel: 'Pear-Shaped',
    photoUrl: '/models/women-zara.jpg',
  },
  {
    id: 'women-naina',
    name: 'Naina',
    gender: 'women',
    bodyShape: 'hourglass',
    bodyLabel: 'Curvy / Hourglass',
    photoUrl: '/models/women-naina.jpg',
  },
  {
    id: 'women-meera',
    name: 'Meera',
    gender: 'women',
    bodyShape: 'broad',
    bodyLabel: 'Chubby / Plus-Size',
    photoUrl: '/models/women-meera.jpg',
  },
  // Men's studio models (3 distinct body types)
  {
    id: 'men-aarav',
    name: 'Aarav',
    gender: 'men',
    bodyShape: 'slim',
    bodyLabel: 'Slim',
    photoUrl: '/models/men-aarav.jpg',
  },
  {
    id: 'men-kabir',
    name: 'Kabir',
    gender: 'men',
    bodyShape: 'athletic',
    bodyLabel: 'Athletic',
    photoUrl: '/models/men-kabir.jpg',
  },
  {
    id: 'men-rohan',
    name: 'Rohan',
    gender: 'men',
    bodyShape: 'broad',
    bodyLabel: 'Broad / Heavy',
    photoUrl: '/models/men-rohan.jpg',
  },
];
