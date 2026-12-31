// Who shops here. Every species has its own head, build and face, so each one reads from behind and
// from across the shop. Players and machine shoppers draw from the same cast.
import { CAST_IDS } from '../shared/cast.ts';
export interface Species {
  name: string; build: number;
  /** Paws and arms. */ fur: string;
  /** Eye centre (x, y), size, whites ('' = plain dark button eyes). */ eye: [number, number]; r: number; white: string;
  /** Height and width of the mouth ('' colour hides it: the head has its own). */ mouth: [number, number]; cheek: [number, number]; blush: string;
  /** May wear a cone hat. */ hat?: boolean;
  /** Height of the brows above the eyes, in eye sizes. */ brow?: number;
  /** How far the face sticks out: height, depth, thickness. Hands and shelves keep clear of it. */ nose?: [number, number, number]; /** Half width over ears or horns. */ wide?: number;
}
export const SPECIES: Record<string, Species> = {
  cat: { name: 'Mèo', build: 1, fur: '#4a4658', eye: [0.118, 0.015], r: 0.062, white: '#d8f26a', mouth: [-0.15, 0.7], cheek: [0.2, -0.085], blush: '#7a5f78' },
  rabbit: { name: 'Thỏ', build: 2, fur: '#cbbfe0', eye: [0.112, 0.01], r: 0.062, white: '', mouth: [-0.148, 0.6], cheek: [0.178, -0.075], blush: '#ff9fb8' },
  frog: { name: 'Ếch', build: 0, fur: '#62b946', eye: [0.165, 0.175], r: 0.074, white: '#ffffff', mouth: [-0.09, 2.1], cheek: [0.235, -0.05], blush: '#ffa08a', brow: 1.08 },
  duck: { name: 'Vịt', build: 0, fur: '#ffd83d', eye: [0.118, 0.055], r: 0.06, white: '', mouth: [-0.15, 0], cheek: [0.185, -0.05], blush: '#ffa04a', hat: true, nose: [-0.06, 0.34, 0.08] },
  panda: { name: 'Gấu trúc', build: 3, fur: '#2f2b38', eye: [0.108, 0.008], r: 0.047, white: '#ffffff', mouth: [-0.128, 0.7], cheek: [0.205, -0.1], blush: '#ffb0b8' },
  pig: { name: 'Heo', build: 3, fur: '#ffa3b5', eye: [0.128, 0.05], r: 0.056, white: '', mouth: [-0.18, 0.9], cheek: [0.205, -0.07], blush: '#ff7f98', hat: true, nose: [-0.055, 0.28, 0.1] },
  croc: { name: 'Cá sấu', build: 2, fur: '#2f9d93', eye: [0.13, 0.18], r: 0.062, white: '#fff6c9', mouth: [-0.15, 0], cheek: [0.195, -0.03], blush: '#55bfae', brow: 1.08, nose: [-0.075, 0.37, 0.12] },
  buffalo: { name: 'Trâu', build: 5, fur: '#6a5a78', eye: [0.13, 0.055], r: 0.055, white: '#ffffff', mouth: [-0.185, 1], cheek: [0.205, -0.045], blush: '#a3789a', nose: [-0.13, 0.27, 0.12], wide: 0.4 },
  elephant: { name: 'Voi', build: 5, fur: '#8fb0d6', eye: [0.13, 0.05], r: 0.057, white: '', mouth: [-0.2, 0.8], cheek: [0.19, -0.06], blush: '#ffa9b8', nose: [-0.1, 0.4, 0.08], wide: 0.42 },
  durian: { name: 'Sầu riêng', build: 3, fur: '#ffe27a', eye: [0.088, 0.02], r: 0.055, white: '', mouth: [-0.085, 1], cheek: [0.138, -0.055], blush: '#ffb04a' },
  carton: { name: 'Hộp sữa', build: 1, fur: '#fbfbff', eye: [0.11, 0.05], r: 0.06, white: '', mouth: [-0.06, 1], cheek: [0.18, -0.035], blush: '#ffb0c0' },
  pineapple: { name: 'Dứa', build: 0, fur: '#ffb84a', eye: [0.105, 0.02], r: 0.06, white: '', mouth: [-0.09, 1], cheek: [0.17, -0.055], blush: '#ff7a3a' },
  dog: { name: 'Chó bảo vệ', build: 4, fur: '#d99a5e', eye: [0.115, 0.075], r: 0.052, white: '#ffffff', mouth: [-0.19, 1], cheek: [0.22, -0.05], blush: '#e88a5a', nose: [-0.13, 0.22, 0.13], wide: 0.36 },
};
export const DOG = SPECIES.dog;
export const speciesOf = (a: { guard: boolean; look: { kind?: number } }) => (a.guard ? 'dog' : CAST_IDS[(a.look.kind ?? 0) % CAST_IDS.length]);
