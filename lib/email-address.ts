/** The same rule the server uses, so an address like "test@bad" is caught in the form and not after the last step. */
export const validEmail = (text: string): boolean =>
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/.test(text.trim());
