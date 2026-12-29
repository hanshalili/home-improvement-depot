"use client";

import { useState } from "react";
import { SWATCHES } from "@/components/swatches";
import styles from "./workspace.module.css";

const KNOWN = Object.keys(SWATCHES);
const isKnown = (color: string) => KNOWN.some((known) => known.toLowerCase() === color.toLowerCase());
const typedColors = (text: string) => text.split(/[,;/]/).map((color) => color.trim()).filter(Boolean);

/** The colors a product comes in: the ones the shop has a dot for, and any other name typed in. */
export function ColorChoices({ value, onChange }: { value: string[]; onChange: (colors: string[]) => void }) {
  const [other, setOther] = useState(() => value.filter((color) => !isKnown(color)).join(", "));
  const chosen = value.filter(isKnown);
  return <fieldset className={styles.colorChoices}><legend>Colors</legend>
    <p className={styles.muted}>Tick every color this product comes in. With two or more, the customer chooses one. Leave all empty if color does not matter.</p>
    <div>{KNOWN.map((color) => <label key={color} className={styles.check}><input type="checkbox" checked={chosen.some((one) => one.toLowerCase() === color.toLowerCase())} onChange={(event) => onChange([...chosen.filter((one) => one.toLowerCase() !== color.toLowerCase()), ...(event.target.checked ? [color] : []), ...typedColors(other)])}/><span className={styles.dot} style={{ background: SWATCHES[color] }}/>{color}</label>)}</div>
    <label>Other colors<input value={other} maxLength={300} placeholder="Such as Espresso, Navy" onChange={(event) => { setOther(event.target.value); onChange([...chosen, ...typedColors(event.target.value)]); }}/></label>
  </fieldset>;
}
