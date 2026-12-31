/** Where this browser keeps the cart, and where it kept the list from before the shop had a cart. */
export const CART_KEY = 'hidepot-cart-v2', LIST_KEY = 'hidepot-quote-v2';
/** Products that get a place on the cart page before the page runs, at most. */
export const PLACES = 3;
/** One line inside the cart page, which runs before anything is drawn. It counts the products kept in this browser, so a full cart never looks empty, not even for a moment. */
export const CART_GLANCE = `try{document.currentScript.parentElement.dataset.cart=Math.min(${PLACES},Object.keys(JSON.parse(localStorage.getItem('${CART_KEY}')||localStorage.getItem('${LIST_KEY}')||'{}')).length)}catch(e){}`;
