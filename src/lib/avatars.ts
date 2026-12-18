import type { AvatarId } from '../shared/types.ts';

export interface AvatarOption {
  id: AvatarId;
  label: string;
  image?: string;
  bg: string;
  accent: string;
  symbol?: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'fox',
    label: 'Zorro pintor',
    image: '/src/assets/images/avatar_fox_1797595904009.jpg',
    bg: '#FDECC8',
    accent: '#D9532F',
  },
  {
    id: 'cat',
    label: 'Gato con gafas',
    image: '/src/assets/images/avatar_cat_1797595903041.jpg',
    bg: '#C7DEC8',
    accent: '#2F4858',
  },
  {
    id: 'frog',
    label: 'Rana musical',
    image: '/src/assets/images/avatar_frog_1797595906224.jpg',
    bg: '#B9E2F5',
    accent: '#2E7D32',
  },
  {
    id: 'owl',
    label: 'Búho acogedor',
    image: '/src/assets/images/avatar_owl_1797595905532.jpg',
    bg: '#FFD8B5',
    accent: '#9A4A2E',
  },
  {
    id: 'panda',
    label: 'Panda rojo',
    image: '/src/assets/images/avatar_panda_1797595905090.jpg',
    bg: '#C8F0E0',
    accent: '#B94726',
  },
  {
    id: 'octopus',
    label: 'Pulpo creativo',
    image: '/src/assets/images/avatar_octopus_1797595905987.jpg',
    bg: '#D4D6E8',
    accent: '#C45335',
  },
  {
    id: 'coral',
    label: 'Coral',
    bg: '#E0432D',
    accent: '#FFF1EE',
    symbol: 'C',
  },
  {
    id: 'cobalt',
    label: 'Cobalto',
    bg: '#2563EB',
    accent: '#EFF6FF',
    symbol: 'B',
  },
  {
    id: 'emerald',
    label: 'Esmeralda',
    bg: '#059669',
    accent: '#ECFDF5',
    symbol: 'E',
  },
  {
    id: 'amber',
    label: 'Ámbar',
    bg: '#D97706',
    accent: '#FFFBEB',
    symbol: 'A',
  },
  {
    id: 'plum',
    label: 'Ciruela',
    bg: '#7C3AED',
    accent: '#F5F3FF',
    symbol: 'P',
  },
  {
    id: 'slate',
    label: 'Grafito',
    bg: '#334155',
    accent: '#F1F5F9',
    symbol: 'G',
  },
];

export function getAvatarOption(id: AvatarId): AvatarOption {
  return AVATAR_OPTIONS.find((a) => a.id === id) ?? AVATAR_OPTIONS[0];
}
