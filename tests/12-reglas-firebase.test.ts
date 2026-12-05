import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error simulador en JavaScript sin tipos
import { applyUpdate, checkRead, checkWrite, setNow } from './fixtures/rules-engine.mjs';

type Auth = { readonly uid: string } | null;
interface Verdict { readonly ok: boolean; readonly reason?: string; readonly root?: unknown }

const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')) as { rules: Record<string, unknown> };
const NOW = 1_700_000_000_000;
setNow(NOW);

const ALICE = 'AliceUid000000000000000001';
const BOB = 'BobUid00000000000000000002';
const CARL = 'CarlUid0000000000000000003';
const auth = (uid: string): Auth => ({ uid });
const playerId = (uid: string): string => `p${uid.toLowerCase()}`;
const profile = (name: string) => ({ name, wins: 0, draws: 0, losses: 0, dex: 1, spent: 0, at: NOW });
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

const write = (root: unknown, path: string, value: unknown, who: Auth): Verdict => checkWrite(rules, root, path, value, who) as Verdict;
const read = (root: unknown, path: string, who: Auth): boolean => checkRead(rules, root, path, who) as boolean;
const allowed = (verdict: Verdict, label: string): void => assert.equal(verdict.ok, true, `${label}: ${verdict.reason}`);
const denied = (verdict: Verdict, label: string): void => assert.equal(verdict.ok, false, `${label}: se permitió y no debería`);

/** Base de datos con tres cuentas con nombre y una sala de Alice. */
function world(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profiles: { [ALICE]: profile('Alice'), [BOB]: profile('Bobby'), [CARL]: profile('Carlos') },
    names: { alice: ALICE, bobby: BOB, carlos: CARL },
    rooms: { ABCDE: { status: 'waiting', hostId: playerId(ALICE) } },
    ...extra,
  };
}

/** Todas las comprobaciones de una actualización multi-ruta contra la base de datos de ANTES (así las evalúa Firebase). */
function multi(root: unknown, update: Record<string, unknown>, who: Auth): Verdict[] {
  return Object.entries(update).map(([path, value]) => write(root, path, value, who));
}

test('REGLAS: el archivo es JSON válido y toda expresión de regla compila (sin errores de sintaxis)', () => {
  const wildcards = new Set<string>();
  const expressions: { path: string; text: string }[] = [];
  const walk = (node: unknown, path: string): void => {
    if (typeof node !== 'object' || node === null) return;
    for (const [key, value] of Object.entries(node)) {
      if (key.startsWith('$')) wildcards.add(key);
      if (key.startsWith('.') && typeof value === 'string') expressions.push({ path: `${path}/${key}`, text: value });
      else walk(value, `${path}/${key}`);
    }
  };
  walk(rules.rules, '');
  assert.ok(expressions.length > 60, `solo ${expressions.length} expresiones`);
  const names = ['newData', 'data', 'root', 'auth', 'now', ...wildcards];
  for (const { path, text } of expressions) assert.doesNotThrow(() => new Function(...names, `return (${text});`), `sintaxis rota en ${path}: ${text.slice(0, 80)}`);
});

test('REGLAS: lo que no figura está prohibido y no se puede listar nada sensible', () => {
  assert.equal(rules.rules['.read'], false);
  assert.equal(rules.rules['.write'], false);
  const root = world();
  for (const path of ['', 'friends', 'friendRequests', 'invites', 'avatars', 'users', 'hands', 'rooms']) assert.equal(read(root, path, auth(ALICE)), false, `se puede listar /${path}`);
  denied(write(root, 'cosasRaras/x', 1, auth(ALICE)), 'una ruta que no existe en las reglas');
});

test('SOLICITUDES: con nombre elegido se puede pedir amistad, y solo en nombre propio', () => {
  const root = world();
  allowed(write(root, `friendRequests/${BOB}/${ALICE}`, NOW, auth(ALICE)), 'Alice pide a Bob');
  denied(write(root, `friendRequests/${BOB}/${ALICE}`, NOW, auth(CARL)), 'Carl se hace pasar por Alice');
  denied(write(root, `friendRequests/${ALICE}/${ALICE}`, NOW, auth(ALICE)), 'pedirse amistad a uno mismo');
  denied(write(root, `friendRequests/${BOB}/${ALICE}`, NOW, null), 'sin sesión');
  denied(write(root, `friendRequests/${BOB}/${ALICE}`, 'hola', auth(ALICE)), 'valor que no es un número');
  denied(write(root, `friendRequests/${BOB}/${ALICE}`, { a: 1 }, auth(ALICE)), 'objeto en vez de número');
  const noName = world({ profiles: { [BOB]: profile('Bobby') } });
  denied(write(noName, `friendRequests/${BOB}/${ALICE}`, NOW, auth(ALICE)), 'Alice no tiene nombre de entrenador');
});

test('SOLICITUDES: solo las lee su destinatario; el emisor la puede retirar y el destinatario rechazar; un tercero no', () => {
  const root = world({ friendRequests: { [BOB]: { [ALICE]: NOW } } });
  assert.equal(read(root, `friendRequests/${BOB}`, auth(BOB)), true);
  assert.equal(read(root, `friendRequests/${BOB}`, auth(ALICE)), false, 'el emisor no lee la bandeja ajena');
  assert.equal(read(root, `friendRequests/${BOB}`, auth(CARL)), false);
  assert.equal(read(root, `friendRequests/${BOB}`, null), false);
  allowed(write(root, `friendRequests/${BOB}/${ALICE}`, null, auth(ALICE)), 'Alice retira');
  allowed(write(root, `friendRequests/${BOB}/${ALICE}`, null, auth(BOB)), 'Bob rechaza');
  denied(write(root, `friendRequests/${BOB}/${ALICE}`, null, auth(CARL)), 'Carl borra una solicitud ajena');
  denied(write(root, `friendRequests/${BOB}`, null, auth(CARL)), 'Carl vacía la bandeja de Bob');
});

test('AMISTAD: aceptar hace amigos a los dos; nadie puede hacerse amigo de otro sin que lo pida o lo acepte', () => {
  const request = world({ friendRequests: { [BOB]: { [ALICE]: NOW } } });
  const accept = { [`friends/${BOB}/${ALICE}`]: NOW, [`friends/${ALICE}/${BOB}`]: NOW, [`friendRequests/${BOB}/${ALICE}`]: null, [`friendRequests/${ALICE}/${BOB}`]: null };
  multi(request, accept, auth(BOB)).forEach((verdict, index) => allowed(verdict, `Bob acepta (ruta ${index})`));
  const after = applyUpdate(request, accept);
  assert.deepEqual((after as { friends: unknown }).friends, { [BOB]: { [ALICE]: NOW }, [ALICE]: { [BOB]: NOW } });
  assert.equal((after as { friendRequests?: unknown }).friendRequests, undefined, 'las solicitudes se limpian');
  assert.ok(multi(request, accept, auth(ALICE)).some((verdict) => !verdict.ok), 'Alice no puede aceptar su propia solicitud');
  denied(write(request, `friends/${ALICE}/${BOB}`, NOW, auth(ALICE)), 'Alice se añade a sí misma como amiga de Bob');
  denied(write(request, `friends/${BOB}/${ALICE}`, NOW, auth(ALICE)), 'Alice se mete en la lista de Bob');
  denied(write(request, `friends/${ALICE}/${BOB}`, NOW, auth(CARL)), 'un tercero');
  denied(write(world(), `friends/${BOB}/${ALICE}`, NOW, auth(BOB)), 'aceptar sin solicitud');
  denied(write(request, `friends/${BOB}/${CARL}`, NOW, auth(BOB)), 'aceptar a quien no pidió nada');
});

test('AMISTAD: cada uno lee solo su lista, cualquiera de los dos puede romperla y un tercero no', () => {
  const root = world({ friends: { [ALICE]: { [BOB]: NOW }, [BOB]: { [ALICE]: NOW } } });
  assert.equal(read(root, `friends/${ALICE}`, auth(ALICE)), true);
  assert.equal(read(root, `friends/${ALICE}`, auth(BOB)), false, 'ni los amigos leen la lista del otro');
  assert.equal(read(root, `friends/${ALICE}`, auth(CARL)), false);
  const remove = { [`friends/${ALICE}/${BOB}`]: null, [`friends/${BOB}/${ALICE}`]: null };
  multi(root, remove, auth(ALICE)).forEach((verdict, index) => allowed(verdict, `Alice quita a Bob (ruta ${index})`));
  multi(root, remove, auth(BOB)).forEach((verdict, index) => allowed(verdict, `Bob quita a Alice (ruta ${index})`));
  assert.ok(multi(root, remove, auth(CARL)).every((verdict) => !verdict.ok), 'Carl no puede romper amistades ajenas');
  denied(write(root, `friends/${ALICE}/${BOB}`, 'x', auth(ALICE)), 'valor que no es número');
});

const friendsRoot = (): Record<string, unknown> => world({ friends: { [ALICE]: { [BOB]: NOW }, [BOB]: { [ALICE]: NOW } } });
const invite = { code: 'ABCDE', bet: 0, at: NOW };

test('INVITACIONES: un amigo puede invitar a su propia sala', () => {
  const root = friendsRoot();
  allowed(write(root, `invites/${BOB}/${ALICE}`, invite, auth(ALICE)), 'Alice invita a Bob');
  allowed(write(root, `invites/${BOB}/${ALICE}`, { ...invite, bet: 1 }, auth(ALICE)), 'apuesta 1');
  allowed(write(root, `invites/${BOB}/${ALICE}`, { ...invite, bet: 5 }, auth(ALICE)), 'apuesta 5');
});

test('INVITACIONES: se rechazan las de no amigos, a salas ajenas o inexistentes, en nombre de otro y las mal formadas', () => {
  const root = friendsRoot();
  denied(write(root, `invites/${CARL}/${ALICE}`, invite, auth(ALICE)), 'Carl no es amigo de Alice');
  denied(write(root, `invites/${BOB}/${ALICE}`, invite, auth(CARL)), 'Carl invita en nombre de Alice');
  denied(write(root, `invites/${ALICE}/${BOB}`, invite, auth(BOB)), 'Bob invita a una sala que no es suya');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, code: 'ZZZZZ' }, auth(ALICE)), 'sala inexistente');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, code: 'abc' }, auth(ALICE)), 'código mal formado');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, code: 'ABCD0' }, auth(ALICE)), 'código con 0');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, bet: 3 }, auth(ALICE)), 'apuesta de 3');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, bet: -1 }, auth(ALICE)), 'apuesta negativa');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, at: NOW - 60_000 }, auth(ALICE)), 'hora falsificada');
  denied(write(root, `invites/${BOB}/${ALICE}`, { code: 'ABCDE', bet: 0 }, auth(ALICE)), 'sin hora');
  denied(write(root, `invites/${BOB}/${ALICE}`, { ...invite, extra: 'x' }, auth(ALICE)), 'campo desconocido');
  denied(write(root, `invites/${BOB}/${ALICE}`, 'ABCDE', auth(ALICE)), 'texto en vez de objeto');
  denied(write(root, `invites/${BOB}/${ALICE}`, invite, null), 'sin sesión');
  const stranger = world({ rooms: { ABCDE: { status: 'waiting', hostId: playerId(CARL) } }, friends: { [ALICE]: { [BOB]: NOW } } });
  denied(write(stranger, `invites/${BOB}/${ALICE}`, invite, auth(ALICE)), 'sala de otro anfitrión');
});

test('INVITACIONES: solo las lee el invitado; el invitado puede rechazarlas y el que invita cancelarlas', () => {
  const root = world({ ...friendsRoot(), invites: { [BOB]: { [ALICE]: invite } } });
  assert.equal(read(root, `invites/${BOB}`, auth(BOB)), true);
  assert.equal(read(root, `invites/${BOB}`, auth(ALICE)), false, 'quien invita no lee la bandeja del otro');
  assert.equal(read(root, `invites/${BOB}`, auth(CARL)), false);
  assert.equal(read(root, 'invites', auth(BOB)), false, 'no se puede listar todo');
  allowed(write(root, `invites/${BOB}/${ALICE}`, null, auth(BOB)), 'Bob rechaza');
  allowed(write(root, `invites/${BOB}/${ALICE}`, null, auth(ALICE)), 'Alice cancela');
  denied(write(root, `invites/${BOB}/${ALICE}`, null, auth(CARL)), 'Carl borra la invitación de otros');
  denied(write(root, `invites/${BOB}`, null, auth(CARL)), 'Carl vacía la bandeja');
});

test('INVITACIONES: si dejan de ser amigos (aunque sea solo por uno de los lados) no se puede seguir invitando', () => {
  const root = friendsRoot();
  const unfriended = applyUpdate(root, { [`friends/${ALICE}/${BOB}`]: null, [`friends/${BOB}/${ALICE}`]: null });
  denied(write(unfriended, `invites/${BOB}/${ALICE}`, invite, auth(ALICE)), 'tras romper la amistad');
  const onlyAlice = world({ friends: { [ALICE]: { [BOB]: NOW } } });
  denied(write(onlyAlice, `invites/${BOB}/${ALICE}`, invite, auth(ALICE)), 'Bob ya no la tiene en su lista');
  const onlyBob = world({ friends: { [BOB]: { [ALICE]: NOW } } });
  denied(write(onlyBob, `invites/${BOB}/${ALICE}`, invite, auth(ALICE)), 'Alice ya no lo tiene en la suya');
  allowed(write(root, `invites/${BOB}/${ALICE}`, invite, auth(ALICE)), 'con la amistad completa sí');
});

test('FOTOS: cualquiera con sesión las lee, solo su dueño las escribe y solo valen JPEG pequeños', () => {
  const root = world({ avatars: { [ALICE]: JPEG } });
  assert.equal(read(root, `avatars/${ALICE}`, auth(BOB)), true, 'la foto es pública para los jugadores');
  assert.equal(read(root, `avatars/${ALICE}`, null), false, 'sin sesión no se ve');
  assert.equal(read(root, 'avatars', auth(BOB)), false, 'no se puede listar todo');
  allowed(write(root, `avatars/${ALICE}`, JPEG, auth(ALICE)), 'Alice cambia su foto');
  allowed(write(root, `avatars/${ALICE}`, null, auth(ALICE)), 'Alice quita su foto');
  denied(write(root, `avatars/${ALICE}`, JPEG, auth(BOB)), 'Bob cambia la foto de Alice');
  denied(write(root, `avatars/${ALICE}`, null, auth(BOB)), 'Bob borra la foto de Alice');
  denied(write(root, `avatars/${ALICE}`, JPEG, null), 'sin sesión');
  denied(write(root, `avatars/${ALICE}`, 'data:image/png;base64,AAAA', auth(ALICE)), 'PNG');
  denied(write(root, `avatars/${ALICE}`, 'data:image/svg+xml;base64,PHN2Zz4=', auth(ALICE)), 'SVG con scripts');
  denied(write(root, `avatars/${ALICE}`, 'javascript:alert(1)', auth(ALICE)), 'javascript:');
  denied(write(root, `avatars/${ALICE}`, `${JPEG}" onerror="x`, auth(ALICE)), 'inyección de atributos');
  denied(write(root, `avatars/${ALICE}`, `data:image/jpeg;base64,${'A'.repeat(20_000)}`, auth(ALICE)), 'demasiado grande');
  denied(write(root, `avatars/${ALICE}`, 12345, auth(ALICE)), 'un número');
  denied(write(root, `avatars/${ALICE}`, { a: JPEG }, auth(ALICE)), 'un objeto');
  allowed(write(root, `avatars/${ALICE}`, `data:image/jpeg;base64,${'A'.repeat(19_000)}`, auth(ALICE)), 'una foto grande pero dentro del límite');
});

test('NO SE ROMPE LO ANTERIOR: perfil, nombre, colección y salas siguen con sus reglas', () => {
  const root = world();
  allowed(write(root, `users/${ALICE}`, { owned: { '25': 1 }, meta: '{}', at: NOW }, auth(ALICE)), 'su colección');
  denied(write(root, `users/${ALICE}`, { owned: { '25': 1 }, meta: '{}', at: NOW }, auth(BOB)), 'la colección de otro');
  denied(write(root, `profiles/${ALICE}`, { ...profile('Alice'), wins: 5, name: 'Otro' }, auth(ALICE)), 'cambiar el nombre fijado');
  denied(write(root, `profiles/${BOB}`, profile('Bobby'), auth(ALICE)), 'el perfil de otro');
  allowed(write(root, `profiles/${ALICE}`, { ...profile('Alice'), wins: 5 }, auth(ALICE)), 'sus cifras');
  denied(write(root, 'names/zeta', ALICE, auth(ALICE)), 'reservar un nombre cuando ya tiene perfil');
  allowed(write(root, 'rooms/KKKKK', { status: 'waiting', hostId: playerId(BOB) }, auth(BOB)), 'crear una sala propia');
  denied(write(root, 'rooms/KKKKK', { status: 'waiting', hostId: playerId(ALICE) }, auth(BOB)), 'crear una sala a nombre de otro');
});

test('SOBRE DIARIO: packAt solo cambia con la hora del servidor, pasadas 8 horas, y no se puede quitar', () => {
  const H8 = 8 * 60 * 60 * 1000;
  const account = (packAt?: number) => world({ users: { [ALICE]: { owned: { '25': 1 }, meta: '{}', at: NOW, ...(packAt === undefined ? {} : { packAt }) } } });
  const path = `users/${ALICE}/packAt`;
  allowed(write(account(), path, NOW, auth(ALICE)), 'el primer sobre');
  allowed(write(account(NOW - H8), path, NOW, auth(ALICE)), 'justo a las 8 horas');
  denied(write(account(NOW - H8 + 1), path, NOW, auth(ALICE)), 'falta un milisegundo');
  denied(write(account(NOW - H8), path, NOW - 1, auth(ALICE)), 'una hora que no es la del servidor');
  denied(write(account(NOW - H8), path, NOW + 1000, auth(ALICE)), 'una hora del futuro');
  denied(write(account(NOW - 1000), path, NOW - 500, auth(ALICE)), 'cambiarla sin esperar');
  denied(write(account(NOW - 1000), path, null, auth(ALICE)), 'borrar la hora del sobre');
  denied(write(account(NOW - 1000), `users/${ALICE}`, { owned: { '25': 1 }, meta: '{}', at: NOW }, auth(ALICE)), 'reescribir la cuenta sin la hora del sobre');
  allowed(write(account(NOW - 1000), `users/${ALICE}`, { owned: { '25': 2 }, meta: '{}', packAt: NOW - 1000, at: NOW }, auth(ALICE)), 'guardar la colección repitiendo la hora');
  denied(write(account(), path, NOW, auth(BOB)), 'abrir el sobre de otro');
  denied(write(account(), path, 'ahora', auth(ALICE)), 'una hora que no es un número');
  const open = { [`users/${ALICE}/owned`]: { '25': 2 }, [`users/${ALICE}/meta`]: '{}', [`users/${ALICE}/packAt`]: NOW, [`users/${ALICE}/at`]: NOW };
  multi(account(NOW - H8), open, auth(ALICE)).forEach((verdict, index) => allowed(verdict, `abrir el sobre (ruta ${index})`));
  assert.ok(multi(account(NOW - H8 + 1), open, auth(ALICE)).some((verdict) => !verdict.ok), 'abrirlo antes de tiempo se rechaza');
});

test('SOBRE DIARIO (admin): solo la cuenta dueña del nombre «admin» se salta las 8 horas, y solo para su propio sobre', () => {
  const H8 = 8 * 60 * 60 * 1000;
  const account = (uid: string, packAt: number | undefined, names: Record<string, string>) =>
    world({ names: { alice: ALICE, bobby: BOB, carlos: CARL, ...names }, users: { [uid]: { owned: { '25': 1 }, meta: '{}', at: NOW, ...(packAt === undefined ? {} : { packAt }) } } });
  const path = (uid: string): string => `users/${uid}/packAt`;
  const adminIsAlice = { admin: ALICE };

  allowed(write(account(ALICE, NOW - 1000, adminIsAlice), path(ALICE), NOW, auth(ALICE)), 'el admin abre otro sobre un segundo después');
  allowed(write(account(ALICE, NOW - 1, adminIsAlice), path(ALICE), NOW, auth(ALICE)), 'el admin abre otro sobre al instante');
  allowed(write(account(ALICE, NOW - H8 + 1, adminIsAlice), path(ALICE), NOW, auth(ALICE)), 'el admin abre otro sobre sin esperar las 8 horas');
  const open = { [`users/${ALICE}/owned`]: { '25': 2 }, [`users/${ALICE}/meta`]: '{}', [`users/${ALICE}/packAt`]: NOW, [`users/${ALICE}/at`]: NOW };
  multi(account(ALICE, NOW - 1000, adminIsAlice), open, auth(ALICE)).forEach((verdict, index) => allowed(verdict, `el admin abre el sobre completo (ruta ${index})`));

  denied(write(account(BOB, NOW - 1000, adminIsAlice), path(BOB), NOW, auth(BOB)), 'otra cuenta, aunque exista un admin');
  denied(write(account(CARL, NOW - H8 + 1, adminIsAlice), path(CARL), NOW, auth(CARL)), 'otra cuenta a falta de un milisegundo');
  denied(write(account(ALICE, NOW - 1000, {}), path(ALICE), NOW, auth(ALICE)), 'sin nadie que tenga reservado el nombre admin, nadie se salta la espera');
  denied(write(account(ALICE, NOW - 1000, { admin: BOB }), path(ALICE), NOW, auth(ALICE)), 'el admin es otra cuenta: Alice no se lo salta');
  denied(write(account(BOB, NOW - 1000, adminIsAlice), path(ALICE), NOW, auth(ALICE)), 'Alice (admin) no puede tocar la cuenta de Bob');
  denied(write(account(BOB, NOW - 1000, adminIsAlice), path(BOB), NOW, auth(ALICE)), 'el admin tampoco abre el sobre de otro');
  denied(write(account(ALICE, NOW - 1000, adminIsAlice), path(ALICE), NOW + 60000, auth(ALICE)), 'ni siquiera el admin puede poner una hora que no sea la del servidor');
  denied(write(account(ALICE, NOW - 1000, adminIsAlice), path(ALICE), NOW - 500, auth(ALICE)), 'ni cambiarla a una hora pasada inventada');
  denied(write(account(ALICE, NOW - 1000, adminIsAlice), path(ALICE), null, auth(ALICE)), 'ni borrar la hora del sobre');
});

test('NOMBRE «admin»: una vez reservado nadie más puede quedarse con él ni quitarle el nombre a su dueño', () => {
  const taken = world({ names: { alice: ALICE, bobby: BOB, carlos: CARL, admin: ALICE } });
  denied(write(taken, 'names/admin', BOB, auth(BOB)), 'robar el nombre admin');
  denied(write(taken, 'names/admin', null, auth(ALICE)), 'soltar el nombre admin');
  denied(write(taken, 'names/admin', CARL, auth(ALICE)), 'regalar el nombre admin');
  denied(write(taken, `profiles/${BOB}`, profile('admin'), auth(BOB)), 'un perfil que se llame admin sin tener el nombre');
});
