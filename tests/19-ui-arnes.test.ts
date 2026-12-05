import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { installBrowser, loadModule } from './_ui.ts';

test('ARNÉS (SSR): carga un componente real, lo renderiza a HTML y distingue móvil de PC', async () => {
  const { FullscreenButton } = await loadModule<{ FullscreenButton: () => unknown }>('src/components/FullscreenButton.tsx');
  const pc = installBrowser({ touch: false, width: 1280 });
  const onPc = renderToStaticMarkup(createElement(FullscreenButton as never));
  pc.uninstall();
  const phone = installBrowser({ touch: true, width: 390 });
  const onPhone = renderToStaticMarkup(createElement(FullscreenButton as never));
  phone.uninstall();
  assert.ok(onPc.includes('<button'), `en PC debe salir el botón: ${onPc}`);
  assert.equal(onPhone, '', 'en móvil no debe salir');
});

test('ARNÉS (hooks): el mini runtime mantiene estado, ejecuta efectos y limpia al desmontar', async () => {
  const browser = installBrowser();
  const module = await loadModule<{ useRejection: (key: string) => { message: string | null; show(text: string): void; clear(): void } }>('src/hooks/useRejection.ts', { hooks: true });
  assert.equal(typeof module.__mount, 'function');
  const hook = module.__mount((props: { key: string }) => module.useRejection(props.key), { key: 'a' });
  assert.equal(hook.result.message, null);
  hook.act(() => hook.result.show('hola'));
  assert.equal(hook.result.message, 'hola');
  hook.rerender({ key: 'b' });
  assert.equal(hook.result.message, null, 'al cambiar la clave el aviso se borra');
  hook.unmount();
  browser.uninstall();
});
