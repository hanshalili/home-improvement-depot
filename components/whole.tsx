import type { ReactNode } from 'react';

/** Keeps a measure such as 18-1/2" in one piece, so a line never ends in the middle of it. */
export const whole = (text: string): ReactNode => text.split(/(\d+-\d+\/\d+"?[A-Z]?)/).map((part, index) => index % 2 ? <span key={index} className="whole">{part}</span> : part);
