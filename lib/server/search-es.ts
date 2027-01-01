import es from '../es';
import { translator } from '../i18n';
import { optionName, productName } from '../names';
import { colorKey } from '../requested-size';
import { kindOf, plain, searchWords, toSearchItem } from '../search';
import type { SearchCode, SearchNames, SearchPage } from '../search';
import type { Product } from '../types';

// The search for someone who reads Spanish. The English words still find everything, because many people here use both.
const t = translator(es);

/** `same` are other words for the thing itself. `near` are words that often come with it, as in "llave para lavabo". Many of something also finds one of it, because "gabinete" is inside "gabinetes". */
interface Thing { many: string; feminine?: boolean; same: string; near: string }
const THINGS: Record<string, Thing> = {
  cabinets: { many: 'gabinetes', same: 'alacenas', near: 'cocinas integrales muebles baños estilo' },
  countertops: { many: 'cubiertas', feminine: true, same: 'encimeras barras topes', near: 'cocinas baños' },
  flooring: { many: 'pisos', same: 'suelos duelas', near: 'vinilo vinílicos tablones tablas serie' },
  hardware: { many: 'jaladeras', feminine: true, same: 'jaladores manijas tiradores agarraderas perillas herrajes', near: 'gabinetes' },
  'outdoor-living': { many: 'muebles de exterior', same: 'exteriores patio jardín terraza', near: 'salas' },
  sink: { many: 'fregaderos', same: 'tarjas lavaplatos lavatrastes', near: 'cocinas' },
  basin: { many: 'lavabos', same: 'lavamanos ovalín ovalines', near: 'baños' },
  faucet: { many: 'llaves', feminine: true, same: 'grifos grifería mezcladoras monomandos yaves', near: 'agua cocinas baños lavabos fregaderos tarjas' },
  'shower set': { many: 'juegos de regadera', same: 'regaderas duchas', near: 'baños llaves' },
};
/** A white sink for a bathroom is a lavabo, and one for a kitchen is a fregadero. The product's Spanish name knows which. */
function thingOf(product: Product): Thing {
  const kind = kindOf(product) || product.category;
  return THINGS[kind === 'sink' && productName(t, product.name).startsWith('Lavabo') ? 'basin' : kind];
}

const SILVER = 'plateados plateadas plata';
/** Each color as it follows a masculine and then a feminine word, and what else it is called. */
const COLORS: Record<string, [masculine: string, feminine: string, also?: string]> = {
  White: ['blancos', 'blancas'], Black: ['negros', 'negras'], Gray: ['grises', 'grises'], Beige: ['beige', 'beige', 'beis crema'], Blue: ['azules', 'azules'], Green: ['verdes', 'verdes'],
  Brown: ['color café', 'color café', 'cafés marrones'], Bronze: ['color bronce', 'color bronce'], Gold: ['dorados', 'doradas', 'oro'], Silver: ['plateados', 'plateadas', 'plata'],
  Nickel: ['color níquel', 'color níquel', SILVER], Chrome: ['cromados', 'cromadas', `cromo ${SILVER}`], 'Stainless steel': ['de acero inoxidable', 'de acero inoxidable', SILVER], 'Wood tones': ['color madera', 'color madera'],
};
/** "White and gold" is two colors. One the store made up itself keeps its own name. */
const wordsFor = (color: string): string => color.split(' and ').map((one) => COLORS[one[0].toUpperCase() + one.slice(1)]?.join(' ') ?? t(one)).join(' ');
/** English words in the names of products. */
const NAMED: [RegExp, string][] = [[/\bOak\b/, 'roble'], [/\bWalnut\b/, 'nogal'], [/\bGloss\b/, 'brillo brillantes']];

export const SPANISH: SearchNames = {
  item(product) {
    const english = toSearchItem(product), { many, same, near } = thingOf(product), name = productName(t, product.name), { colors = [], style = '' } = product;
    return {
      ...english, name, note: product.model ? name.split(',')[0] : t(english.note), kind: `${many} ${same} ${english.kind}`,
      text: plain([english.text, name, t(style), many, same, near, ...colors.map(wordsFor), ...NAMED.flatMap(([word, words]) => word.test(product.name) ? [words] : [])].join(' ')),
    };
  },
  noun: (product) => thingOf(product).many,
  style: (noun, style) => [`${noun}${style.endsWith(' Series') ? '' : ' estilo'} ${t(style).toLowerCase()}`],
  color: (noun, color) => [`${noun} ${COLORS[color]?.[Object.values(THINGS).find(({ many }) => many === noun)?.feminine ? 1 : 0] ?? `color ${t(color).toLowerCase()}`}`],
};

const SERVICE = 'entregas envíos domicilio recoger devoluciones devolver reembolsos cambios políticas';
const PAGE_WORDS: Record<string, string> = {
  '/contact': 'horarios horas abierto abren cerrado cierran hoy sábados domingos dirección ubicación ubicados dónde mapa número teléfono llamar correo contacto sala de exhibición visitar tienda',
  '/delivery-returns': SERVICE,
  '/design-services': 'diseñador cocinas baños planos medidas medir remodelar remodelación citas consultas asesoría',
  '/quote': 'cotizaciones cotizar precios costos cuesta cuestan vale valen presupuestos estimados',
  '/order': 'pedidos ordenar códigos rápido contratistas',
  '/send-list': 'listas enviar mandar subir archivos fotos contratistas',
  '/orders': 'pedidos órdenes guardar historial anteriores repetir otra vez',
  '/report-problem': 'problemas dañado dañada daños roto rota falta faltante equivocado incorrecto quejas reclamos',
  '/about': 'nosotros quiénes son empresa compañía historia',
};
export const pagesInSpanish = (pages: SearchPage[]): SearchPage[] => pages.map(({ label, href, words }) => ({
  label: t(label), href, words: `${label} ${words} ${PAGE_WORDS[href] ?? ''} ${href === '/contact' && !pages.some((page) => page.href === '/delivery-returns') ? SERVICE : ''}`,
}));

/** Everyday names for a kind of cabinet size. An "alacena" hangs on the wall or is a pantry, depending on whom you ask. */
const SIZES_ALSO: [RegExp, string][] = [
  [/\bWall\b/, 'superiores arriba alacenas'], [/\bBase\b/, 'inferiores abajo bajos piso'], [/^(Pantry|Tall)\b/, 'altos torres alacenas'], [/^Vanity\b/, 'tocadores'], [/^Vanity Sink\b/, 'lavamanos'],
  [/^(Farm )?Sink\b/, 'tarjas lavaplatos lavatrastes'], [/\b(Corner|Lazy Susan)\b/, 'esquineros esquinas'], [/\bDrawer\b/, 'cajoneras gavetas'],
  [/\bWaste Bin\b/, 'basureros extraíbles'], [/\bSpice Rack\b/, 'extraíbles'], [/\bWine Rack\b/, 'vineras'], [/\bShelf\b/, 'repisas'],
];
/** Every size is a "gabinete" and a "mueble", also one that is not named so, such as "Estante para vinos". */
export const codesInSpanish = (codes: SearchCode[]): SearchCode[] => codes.map((code) => ({
  ...code, option: optionName(t, code.option), words: [code.option, 'gabinetes muebles', ...SIZES_ALSO.flatMap(([kind, words]) => kind.test(code.option) ? [words] : [])].join(' '),
}));

/** The colors of a product that someone asked for, so "jaladera dorada" opens the handle in gold. */
export function askedColors(colors: string[], query: string): string[] {
  const asked = searchWords(query);
  return colors.filter((color) => [colorKey(color), ...searchWords(wordsFor(color))].some((word) => asked.includes(word)));
}
