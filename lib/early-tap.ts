/** One line at the top of every page, which runs before the page is ready. It notes a tap on a button marked data-early, and useEarlyTap presses that button as soon as it works. */
export const EARLY_TAP = `addEventListener('click',e=>{const b=e.target.closest?.('[data-early]');if(b)b.dataset.early='tapped'})`;
