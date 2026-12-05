import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { installBrowser, loadModule } from './_ui.ts';
import type { BrowserHandle } from './_ui.ts';

interface Audio {
  setMusic(track: 'calm' | 'battle'): void;
  currentMusic(): 'calm' | 'battle';
  installMusicUnlock(): void;
  setMuted(muted: boolean): void;
  setVolume(volume: number): void;
  getVolume(): number;
  isMusicMuted(): boolean;
  setMusicMuted(muted: boolean): void;
  playCry(id: number): void;
  useMusic(track: 'calm' | 'battle'): void;
}

const CALM = 'dreamlike-minor-key';
const BATTLE = 'shadow-strike';

async function setup(options: { gesture?: boolean; hooks?: boolean } = {}): Promise<{ audio: Audio & { __mount: never }; browser: BrowserHandle; track(name: string): { src: string; loop: boolean; volume: number; paused: boolean; currentTime: number; playCalls: number; pauseCalls: number } | undefined }> {
  const browser = installBrowser({ touch: true, width: 390 });
  const audio = (await loadModule<Audio>('tests/_entry-audio.ts', { hooks: options.hooks === true })) as Audio & { __mount: never };
  audio.installMusicUnlock();
  if (options.gesture !== false) browser.dispatch('pointerdown');
  return { audio, browser, track: (name) => browser.audios.find((item) => item.src.includes(name)) };
}

test('MÚSICA: los dos ficheros existen con nombre sin espacios y son MP3 completos', () => {
  for (const [file, minimumKb] of [['shadow-strike.mp3', 1500], ['dreamlike-minor-key.mp3', 2500]] as const) {
    const size = statSync(`src/audio/${file}`).size / 1024;
    assert.ok(size > minimumKb, `${file} pesa ${size.toFixed(0)} KB: parece incompleto`);
    const head = readFileSync(`src/audio/${file}`).subarray(0, 3);
    assert.ok(head.toString('latin1') === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0), `${file} no parece un MP3`);
  }
});

test('MÚSICA: no suena nada hasta el primer toque del jugador y después empieza la tranquila', async () => {
  const { audio, browser, track } = await setup({ gesture: false });
  assert.equal(browser.audios.length, 0, 'ni siquiera se crea el reproductor antes de tiempo');
  audio.setMusic('calm');
  assert.ok(browser.audios.every((item) => item.playCalls === 0), 'los navegadores no dejan sonar sin gesto: no hay que intentarlo');
  for (const type of ['pointerdown', 'keydown', 'touchend', 'click']) assert.ok(browser.listenerCount(type) > 0, `escucha ${type}`);
  browser.dispatch('pointerdown');
  const calm = track(CALM);
  assert.ok(calm !== undefined && !calm.paused, 'tras el toque suena la tranquila');
  assert.equal(calm.loop, true, 'en bucle');
  assert.equal(calm.volume, 0.45, 'al 45 % del volumen general');
  assert.equal(track(BATTLE), undefined, 'la de combate ni se carga todavía');
  browser.uninstall();
});

test('MÚSICA: al entrar en combate suena Shadow Strike en bucle desde el principio y al salir vuelve Dreamlike', async () => {
  const { audio, browser, track } = await setup();
  assert.equal(audio.currentMusic(), 'calm');
  audio.setMusic('battle');
  const battle = track(BATTLE);
  const calm = track(CALM);
  assert.ok(battle !== undefined && calm !== undefined);
  assert.ok(!battle.paused && battle.loop && battle.currentTime === 0, 'combate: suena, en bucle y desde el inicio');
  assert.ok(calm.paused, 'la tranquila se para');
  battle.currentTime = 73;
  audio.setMusic('calm');
  assert.ok(battle.paused && !calm.paused, 'fuera del combate vuelve la tranquila');
  audio.setMusic('battle');
  assert.equal(battle.currentTime, 0, 'cada combate empieza la canción desde el principio');
  assert.equal(audio.currentMusic(), 'battle');
  browser.uninstall();
});

test('MÚSICA: pedir la misma pista dos veces no la reinicia ni la vuelve a lanzar', async () => {
  const { audio, browser, track } = await setup();
  audio.setMusic('battle');
  const battle = track(BATTLE)!;
  const plays = battle.playCalls;
  battle.currentTime = 40;
  audio.setMusic('battle');
  assert.equal(battle.playCalls, plays);
  assert.equal(battle.currentTime, 40, 'no se reinicia a mitad de canción');
  browser.uninstall();
});

test('MÚSICA: si se pide combate antes del primer toque, es la de combate la que arranca', async () => {
  const { audio, browser, track } = await setup({ gesture: false });
  audio.setMusic('battle');
  browser.dispatch('pointerdown');
  assert.ok(!track(BATTLE)!.paused);
  assert.ok(track(CALM) === undefined || track(CALM)!.paused);
  browser.uninstall();
});

test('MÚSICA: respeta silenciar, el volumen y la app en segundo plano', async () => {
  const { audio, browser, track } = await setup();
  const calm = track(CALM)!;
  audio.setMuted(true);
  assert.ok(calm.paused, 'silenciado: pausa');
  audio.setMuted(false);
  assert.ok(!calm.paused, 'al reactivar el sonido sigue');
  audio.setVolume(0.5);
  assert.equal(calm.volume, 0.225, 'volumen general 0,5 por 0,45');
  audio.setVolume(0);
  assert.ok(calm.paused, 'volumen 0: pausa');
  audio.setVolume(1);
  assert.ok(!calm.paused && calm.volume === 0.45);
  browser.setHidden(true);
  assert.ok(calm.paused, 'app en segundo plano: pausa');
  browser.setHidden(false);
  assert.ok(!calm.paused, 'al volver, sigue');
  audio.setMuted(true);
  audio.setMusic('battle');
  assert.ok(track(BATTLE) === undefined || track(BATTLE)!.paused, 'en silencio, cambiar de pista no hace ruido');
  audio.setMuted(false);
  assert.ok(!track(BATTLE)!.paused, 'y al reactivar suena la de combate');
  browser.uninstall();
});

test('MÚSICA: cada gesto posterior reintenta si el navegador no dejó sonar la primera vez', async () => {
  const { audio, browser, track } = await setup({ gesture: false });
  audio.setMusic('calm');
  browser.dispatch('pointerdown');
  const calm = track(CALM)!;
  calm.paused = true;
  browser.dispatch('click');
  assert.ok(!calm.paused);
  browser.uninstall();
});

test('MÚSICA (hook): useMusic("battle") pone el combate al montarse y devuelve la tranquila al desmontarse', async () => {
  const { audio, browser, track } = await setup({ hooks: true });
  const mounted = audio.__mount(() => audio.useMusic('battle'), {});
  assert.equal(audio.currentMusic(), 'battle');
  assert.ok(!track(BATTLE)!.paused && track(CALM)!.paused);
  mounted.unmount();
  assert.equal(audio.currentMusic(), 'calm');
  assert.ok(track(BATTLE)!.paused && !track(CALM)!.paused);
  browser.uninstall();
});

test('MÚSICA (cableado): solo el combate pide la música de combate y la app instala el desbloqueo', () => {
  const read = (file: string): string => readFileSync(file, 'utf8');
  assert.match(read('src/components/DuelScreen.tsx'), /useMusic\('battle'\)/);
  assert.match(read('src/audio/useAppAudio.ts'), /installMusicUnlock\(\)/);
  assert.match(read('src/online/OnlineGame.tsx'), /<DuelScreen/, 'la partida online también pasa por DuelScreen');
  const others = ['src/App.tsx', 'src/online/OnlineGame.tsx', 'src/online/Lobby.tsx', 'src/components/MainMenu.tsx', 'src/components/Shop.tsx', 'src/components/DeckBuilder.tsx', 'src/components/PackOpening.tsx', 'src/components/Ranking.tsx', 'src/components/Friends.tsx'];
  for (const file of others) assert.ok(!/useMusic\(/.test(read(file)), `${file} no debería cambiar la música`);
});

test('MÚSICA (solo música): apagarla para la música pero no los gritos ni el volumen de los efectos, y se puede volver a encender', async () => {
  const { audio, browser, track } = await setup();
  const calm = track(CALM)!;
  assert.ok(!calm.paused && audio.isMusicMuted() === false);
  audio.setMusicMuted(true);
  assert.equal(audio.isMusicMuted(), true);
  assert.ok(calm.paused, 'sin música de fondo');
  audio.playCry(25);
  const cry = browser.audios.find((item) => item.src.includes('/25.ogg'));
  assert.ok(cry !== undefined && cry.playCalls === 1, 'el grito de Pikachu sí suena con la música apagada');
  assert.equal(cry.volume, 0.25, 'y con su volumen de siempre');
  audio.setMusic('battle');
  assert.ok(track(BATTLE) === undefined || track(BATTLE)!.paused, 'cambiar de pista con la música apagada no hace ruido');
  audio.setMusicMuted(false);
  assert.ok(!track(BATTLE)!.paused, 'al encenderla suena la pista que toca');
  audio.setMusic('calm');
  assert.ok(!calm.paused && track(BATTLE)!.paused);
  browser.uninstall();
});

test('MÚSICA (solo música): el sonido general sigue mandando: silenciado no suena nada aunque la música esté encendida, y al reactivarlo respeta la opción', async () => {
  const { audio, browser, track } = await setup();
  const calm = track(CALM)!;
  audio.setMuted(true);
  assert.ok(calm.paused);
  audio.setMusicMuted(true);
  audio.setMuted(false);
  assert.ok(calm.paused, 'el sonido vuelve pero la música sigue apagada');
  audio.playCry(4);
  assert.ok(browser.audios.find((item) => item.src.includes('/4.ogg'))!.playCalls === 1, 'los gritos vuelven con el sonido');
  audio.setMusicMuted(false);
  assert.ok(!calm.paused);
  browser.uninstall();
});

test('MÚSICA (solo música): se guarda como «off» sin tocar el silencio general, y al abrir el juego con ese valor guardado la música no suena', async () => {
  const first = await setup();
  first.audio.setMusicMuted(true);
  assert.equal(first.browser.storage.get('sangre_de_kanto_musica'), 'off');
  assert.equal(first.browser.storage.get('sangre_de_kanto_sonido') ?? null, null, 'no toca el silencio general');
  first.browser.uninstall();

  const browser = installBrowser({ touch: true, width: 390, storage: { sangre_de_kanto_musica: 'off' } });
  const audio = (await loadModule<Audio>('tests/_entry-audio.ts')) as Audio;
  assert.equal(audio.isMusicMuted(), true, 'al volver a abrir el juego sigue apagada');
  audio.installMusicUnlock();
  audio.setMusic('calm');
  browser.dispatch('pointerdown');
  const calm = browser.audios.find((item) => item.src.includes(CALM));
  assert.ok(calm === undefined || calm.paused, 'y no suena');
  audio.setMusicMuted(false);
  assert.equal(browser.storage.get('sangre_de_kanto_musica'), 'on');
  assert.ok(!browser.audios.find((item) => item.src.includes(CALM))!.paused, 'al encenderla vuelve');
  browser.uninstall();
});
