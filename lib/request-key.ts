/** Marks one request, so sending it twice counts once. Unlike `crypto.randomUUID`, this also works on a plain http address, such as the preview opened from a phone. */
export const newRequestKey = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
