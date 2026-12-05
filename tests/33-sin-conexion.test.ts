import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { POKEDEX_SIZE, officialArtworkUrl, spriteUrl } from '../src/game/pokemonCards.ts';
import type { Card } from '../src/game/types.ts';
import { findAll, installBrowser, loadModule } from './_ui.ts';
import type { BrowserHandle, Mounted, Node } from './_ui.ts';
import { catalog } from './_util.ts';

/*
 * SIN CONEXIÓN. El catálogo de cartas va dentro de la app; lo único que sale de internet son las ilustraciones y sprites (GitHub de PokeAPI) y los gritos.
 * Estos tests comprueban que, cuando esas fuentes fallan, el juego sigue: se prueba la otra imagen, luego la inicial del nombre, y los gritos fallan en silencio.
 */

let browser: BrowserHandle | null = null;
let mounted: Mounted<unknown> | null = null;
const original = { fetch: globalThis.fetch, audio: (globalThis as { Audio?: unknown }).Audio };

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  browser?.uninstall();
  browser = null;
  globalThis.fetch = original.fetch;
  (globalThis as { Audio?: unknown }).Audio = original.audio;
});

const pikachu = catalog.find((card) => card.id === '25') as Card;

// ------------------------------------------------------------------------------------------------------------------ catálogo

test('SIN CONEXIÓN: el catálogo de cartas se construye sin pedir nada a internet', async () => {
  browser = installBrowser({ touch: false, width: 1280, height: 800 });
  const calls: string[] = [];
  globalThis.fetch = ((input: unknown) => {
    calls.push(String(input));
    return Promise.reject(new TypeError('Failed to fetch'));
  }) as typeof fetch;
  const module = await loadModule<{ embeddedPokedex: () => readonly Card[] }>('src/game/embeddedPokedex.ts');
  const cards = module.embeddedPokedex();
  assert.equal(cards.length, POKEDEX_SIZE);
  assert.deepEqual(calls, [], 'no se ha hecho ninguna petición');
  for (const [index, card] of cards.entries()) {
    assert.equal(card.id, String(index + 1));
    assert.ok(card.name.length > 0 && card.cost >= 1 && card.cost <= 3 && card.power >= 1 && card.influencePattern.length > 0, `carta ${card.id}`);
  }
  assert.equal(module.embeddedPokedex(), cards, 'siempre el mismo array');
});

// ------------------------------------------------------------------------------------------------------------------ ilustraciones

async function mountImage(card: Card, quality: 'art' | 'thumb' | 'auto'): Promise<void> {
  browser = installBrowser({ touch: false, width: 1280, height: 800 });
  const module = await loadModule<{ CardImage: (props: Record<string, unknown>) => unknown }>('src/components/cardArt.tsx', { hooks: true });
  mounted = module.__mount(module.CardImage, { card, quality });
}

const tree = (): unknown => (mounted as Mounted<unknown>).result;
const img = (): Node | undefined => findAll(tree(), (node) => node.type === 'img')[0];
const none = (): Node | undefined => findAll(tree(), (node) => node.props['data-card-image'] === 'none')[0];
const fail = (): void => (mounted as Mounted<unknown>).act(() => (img()?.props.onError as () => void)());

test('SIN CONEXIÓN: la ilustración grande falla -> prueba el sprite -> si también falla, la inicial del nombre', async () => {
  await mountImage(pikachu, 'art');
  assert.equal(img()?.props.src, officialArtworkUrl(25));
  fail();
  assert.equal(img()?.props.src, spriteUrl(25), 'segundo intento: el sprite');
  fail();
  assert.equal(img(), undefined, 'ya no queda ninguna imagen');
  assert.ok(none() !== undefined, 'sale el marcador de carta sin imagen');
  assert.equal(String(none()?.props.children), 'P', 'con la inicial de la carta');
});

test('SIN CONEXIÓN: en miniaturas se prueba primero el sprite y después la ilustración', async () => {
  await mountImage(pikachu, 'thumb');
  assert.equal(img()?.props.src, spriteUrl(25));
  fail();
  assert.equal(img()?.props.src, officialArtworkUrl(25));
  fail();
  assert.ok(none() !== undefined);
});

test('SIN CONEXIÓN: una carta sin ilustración ni número de Pokédex muestra la inicial desde el principio', async () => {
  const { imageUrl: _unused, ...plain } = pikachu;
  await mountImage({ ...plain, id: 'rara-1', name: 'Zubat' } as Card, 'art');
  assert.equal(img(), undefined);
  assert.equal(String(none()?.props.children), 'Z');
});

// ------------------------------------------------------------------------------------------------------------------ gritos

class ListenAudio {
  static all: ListenAudio[] = [];
  static rejectPlay = false;
  src = '';
  preload = '';
  volume = 1;
  currentTime = 0;
  playCalls = 0;
  loads = 0;
  private readonly listeners = new Map<string, (() => void)[]>();
  constructor() {
    ListenAudio.all.push(this);
  }
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  load(): void {
    this.loads++;
  }
  play(): Promise<void> {
    this.playCalls++;
    return ListenAudio.rejectPlay ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();
  }
  emit(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

async function loadCries(): Promise<{ playCry: (id: number) => void; preloadCries: (ids: readonly number[]) => void; cryUrl: (id: number, set?: string) => string }> {
  browser = installBrowser({ touch: false, width: 1280, height: 800 });
  ListenAudio.all = [];
  ListenAudio.rejectPlay = false;
  (globalThis as { Audio?: unknown }).Audio = ListenAudio;
  return loadModule('src/audio/cries.ts');
}

test('SIN CONEXIÓN: si el grito clásico no carga se prueba el moderno, y si tampoco, se queda en silencio sin romper nada', async () => {
  const cries = await loadCries();
  cries.playCry(25);
  const clip = ListenAudio.all[0];
  assert.equal(clip.src, cries.cryUrl(25, 'legacy'));
  assert.equal(clip.playCalls, 1);

  clip.emit('error');
  assert.equal(clip.src, cries.cryUrl(25, 'latest'), 'segundo intento con el grito moderno');
  assert.equal(clip.loads, 1);
  assert.equal(clip.playCalls, 2, 'como se había pedido, vuelve a intentar sonar');

  clip.emit('error');
  assert.equal(clip.src, cries.cryUrl(25, 'latest'), 'a la segunda no se insiste');
  assert.equal(clip.loads, 1);
  assert.doesNotThrow(() => cries.playCry(25), 'pedirlo otra vez no rompe');
});

test('SIN CONEXIÓN: un navegador que no deja reproducir (play rechazado) no lanza errores sin capturar', async () => {
  const cries = await loadCries();
  ListenAudio.rejectPlay = true;
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => void unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    cries.playCry(25);
    cries.playCry(4);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('SIN CONEXIÓN: los gritos de ids que no existen no se piden a internet', async () => {
  const cries = await loadCries();
  for (const bad of [0, -1, 1.5, 2000, Number.NaN]) cries.playCry(bad);
  cries.preloadCries([0, 99999]);
  assert.equal(ListenAudio.all.length, 0, 'no se crea ningún audio');
});

// ------------------------------------------------------------------------------------------------------------------ sprites empaquetados

test('SPRITES: viajan dentro de la app (uno por cada carta, PNG de 96 × 96) y su ruta no sale a internet', () => {
  assert.equal(spriteUrl(25), '/sprites/25.png', 'sin Vite la ruta base es /');
  assert.ok(!/^https?:/.test(spriteUrl(25)) && !spriteUrl(25).includes('githubusercontent'));
  assert.ok(officialArtworkUrl(25).startsWith('https://'), 'la ilustración grande sí sigue en línea (pesa ~130 KB cada una)');
  const folder = new URL('../public/sprites/', import.meta.url);
  for (let id = 1; id <= POKEDEX_SIZE; id++) {
    const file = new URL(`${id}.png`, folder);
    assert.ok(existsSync(file), `falta el sprite ${id}`);
    const bytes = readFileSync(file);
    assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `el sprite ${id} no es un PNG`);
    assert.equal(bytes.readUInt32BE(16), 96, `ancho del sprite ${id}`);
    assert.equal(bytes.readUInt32BE(20), 96, `alto del sprite ${id}`);
  }
  assert.equal(readdirSync(folder).length, POKEDEX_SIZE, 'ni uno de más');
});

test('SPRITES: en miniaturas la primera imagen es la local, así que se ve sin conexión', async () => {
  await mountImage(pikachu, 'thumb');
  assert.equal(img()?.props.src, '/sprites/25.png');
});
