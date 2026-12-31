import photoSizes from '../data/photo-sizes.json';

/** Width, height, and a 1 when the picture reaches its own edges instead of floating on white. Written by scripts/build-images.mjs. */
export const PHOTO_SIZES = photoSizes as unknown as Record<string, number[] | undefined>;
const SURFACES = ['flooring', 'countertops'];

/** A floor, a slab or a room fills its frame. A door, a sink or a handle on white keeps its whole shape. */
export const fillsFrame = (category: string, image: string): boolean => SURFACES.includes(category) || (category !== 'cabinets' && PHOTO_SIZES[image]?.[2] === 1);
