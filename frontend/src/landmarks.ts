import arc from './assets/tower-arc.webp';
import bigben from './assets/tower-bigben.webp';
import eiffel from './assets/tower-eiffel.webp';
import flatiron from './assets/tower-flatiron.webp';
import louvre from './assets/tower-louvre.webp';
import pagoda from './assets/tower-pagoda.webp';
import pisa from './assets/tower-pisa.webp';
import skyscraper from './assets/tower-skyscraper.webp';
import type { TowerStyle } from './types';

/** `aspect` is width divided by height of the cutout. */
export const landmarks: Record<TowerStyle, { name: string; src: string; aspect: number }> = {
  eiffel: { name: 'Eiffel Tower', src: eiffel, aspect: 0.668 },
  bigben: { name: 'Big Ben', src: bigben, aspect: 0.388 },
  flatiron: { name: 'Flatiron Building', src: flatiron, aspect: 0.355 },
  pagoda: { name: 'Five-Story Pagoda', src: pagoda, aspect: 0.593 },
  pisa: { name: 'Leaning Tower of Pisa', src: pisa, aspect: 0.79 },
  skyscraper: { name: 'Glass Skyscraper', src: skyscraper, aspect: 0.647 },
  arc: { name: 'Arc de Triomphe', src: arc, aspect: 0.87 },
  louvre: { name: 'Louvre Pyramid', src: louvre, aspect: 1.224 },
};
