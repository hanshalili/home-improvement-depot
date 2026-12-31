/** Which photo of a product someone is looking at, so choosing another color shows the same view of it: the floor up close, or the room. */
let seen = 0, carried = false;
export const sawPhoto = (index: number) => { seen = index; carried = false; };
/** Called on the way to another product. `index` picks the photo it opens with; without it, the one on screen now. */
export const carryPhoto = (index = seen) => { seen = index; carried = true; };
export const startingPhoto = (count: number) => carried ? Math.min(seen, count - 1) : 0;

let floor = '';
/** The floor chosen in the room on the home page, so coming back finds it still chosen. */
export const keepFloor = (slug: string) => { floor = slug; };
export const keptFloor = () => floor;
