import { test } from 'node:test';
import assert from 'node:assert/strict';

const config = await import(new URL('../src/online/firebaseConfig.ts', import.meta.url));
const { readFirebaseSettings, missingFirebaseSettings, isFirebaseConfigured, firebaseConfig, PLACEHOLDER } = config;

const complete = {
  VITE_FIREBASE_API_KEY: 'AIzaSyEjemplo',
  VITE_FIREBASE_AUTH_DOMAIN: 'kanto.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://kanto-default-rtdb.europe-west1.firebasedatabase.app',
  VITE_FIREBASE_PROJECT_ID: 'kanto',
  VITE_FIREBASE_STORAGE_BUCKET: 'kanto.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '1234567890',
  VITE_FIREBASE_APP_ID: '1:1234567890:web:abcdef',
};

test('sin variables de entorno todos los campos quedan con el placeholder y no se considera configurado', () => {
  const settings = readFirebaseSettings({});
  assert.ok(Object.values(settings).every(value => value === PLACEHOLDER));
  assert.equal(isFirebaseConfigured(settings), false);
  assert.deepEqual(missingFirebaseSettings(settings), ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_DATABASE_URL', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID']);
});

test('con las variables completas se lee la configuración y se considera configurado', () => {
  const settings = readFirebaseSettings(complete);
  assert.equal(settings.apiKey, 'AIzaSyEjemplo');
  assert.equal(settings.databaseURL, complete.VITE_FIREBASE_DATABASE_URL);
  assert.equal(settings.appId, '1:1234567890:web:abcdef');
  assert.deepEqual(missingFirebaseSettings(settings), []);
  assert.equal(isFirebaseConfigured(settings), true);
});

test('los valores vacíos o con espacios cuentan como ausentes y se recortan los demás', () => {
  const settings = readFirebaseSettings({ ...complete, VITE_FIREBASE_API_KEY: '   ', VITE_FIREBASE_PROJECT_ID: ' kanto ' });
  assert.equal(settings.apiKey, PLACEHOLDER);
  assert.equal(settings.projectId, 'kanto');
  assert.deepEqual(missingFirebaseSettings(settings), ['VITE_FIREBASE_API_KEY']);
});

test('solo se aceptan URLs https de Realtime Database de Firebase', () => {
  for (const url of ['http://kanto-default-rtdb.firebaseio.com', 'https://example.com', 'kanto', 'https://evil.com/kanto.firebaseio.com']) {
    const settings = readFirebaseSettings({ ...complete, VITE_FIREBASE_DATABASE_URL: url });
    assert.deepEqual(missingFirebaseSettings(settings), ['VITE_FIREBASE_DATABASE_URL'], url);
  }
  for (const url of ['https://kanto-default-rtdb.firebaseio.com', 'https://kanto-default-rtdb.europe-west1.firebasedatabase.app/']) {
    assert.deepEqual(missingFirebaseSettings(readFirebaseSettings({ ...complete, VITE_FIREBASE_DATABASE_URL: url })), [], url);
  }
});

test('fuera de Vite (Node) importar el módulo no falla y la configuración activa queda sin rellenar', () => {
  assert.equal(isFirebaseConfigured(firebaseConfig), false);
});
