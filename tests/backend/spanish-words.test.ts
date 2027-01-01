import assert from "node:assert/strict";
import { test } from "node:test";
import es from "../../lib/es";

/** The sentence without its blanks, so "{size}" is not read as the word "size". */
const words = (text: string) => text.replace(/\{\w+\}/g, "");
const lines = Object.entries(es).map(([english, spanish]) => [words(english), words(spanish)] as const);

test("the same thing has the same Spanish name on every page", () => {
  const SAME: [english: RegExp, spanish: RegExp][] = [
    [/\bcabinets?\b/i, /gabinete/i], [/\bcountertops?\b/i, /cubierta/i], [/\b(floors?|flooring)\b/i, /piso/i], [/\bplanks?\b/i, /tabl[oó]n|piso de vinil/i],
    [/\bhandles?\b/i, /jaladera/i], [/\bhardware\b/i, /herraje/i], [/\bsink\b/i, /fregadero|lavabo/i], [/\bbasin\b/i, /lavabo/i], [/\bfaucet\b/i, /llave/i], [/\bshower\b/i, /regadera/i], [/\bgazebos?\b/i, /pérgola/i],
    [/\bvanity\b/i, /baño/i], [/\bwaterproof\b/i, /a prueba de agua/i], [/\bdrawers?\b/i, /caj[oó]n/i], [/\bsizes?\b/i, /tamaño/i], [/\bheight\b|^ high$/i, /altura/i], [/\bdepth\b|^ deep$/i, /fondo/i],
    [/\bcart\b/i, /carrito/i], [/\bquotes?\b/i, /cotiz/i], [/\bdelivery\b/i, /entrega/i], [/\border\b/i, /pedi|pida|pide/i], [/\baccounts?\b/i, /cuenta/i], [/\bpassword\b/i, /contraseña/i],
  ];
  const different = lines.flatMap(([english, spanish]) => SAME.filter(([one, other]) => one.test(english) && !other.test(spanish)).map(([one]) => `${one.source}: ${english} = ${spanish}`));
  assert.deepEqual(different, []);
});

test("no page mixes in a second Spanish word for something that already has one", () => {
  const NEVER: [word: RegExp, instead: string, unless?: RegExp][] = [
    [/ducha/i, "regadera"], [/encimera|mostrador/i, "cubierta"], [/tirador|manija/i, "jaladera"], [/grifo/i, "llave"], [/alacena/i, "gabinete"], [/tocador/i, "gabinete de baño"],
    [/resistente al agua/i, "a prueba de agua"], [/medida/i, "tamaño, when the English says size", /dimension|measure|designed around/i], [/\bsala\b(?! de exhibición| de exterior| seccional)/i, "sala de exhibición"],
    [/\bordena(r|mos)?\b|\bordene\b/i, "pedir", /^Sort /], [/inténtelo|intentarlo/i, "intente de nuevo"], [/contact(amos|emos|arlo)/i, "comunicarse con usted"], [/presupuesto/i, "cotización", /budget/i], [/\bclase\b/i, "tipo"], [/cesta|bolsa/i, "carrito"],
    [/\b(tu|tus|tú|tuyo|contigo)\b/i, "su, because customers are spoken to as usted"],
  ];
  const mixed = lines.flatMap(([english, spanish]) => NEVER.filter(([word, , unless]) => word.test(spanish) && !unless?.test(english)).map(([, instead]) => `${spanish} (say ${instead})`));
  assert.deepEqual(mixed, []);
});
