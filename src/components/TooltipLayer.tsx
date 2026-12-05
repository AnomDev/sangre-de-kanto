import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface TooltipLayerProps {
  /** Contenido para la clave `data-tip` del elemento señalado, o null si no hay nada que mostrar. */
  readonly resolve: (key: string) => ReactNode | null;
  /** No mostrar tooltips de las cartas del tablero (mientras se tiene una carta elegida o se arrastra: estorbarían a la previsualización). */
  readonly suspendBoard: boolean;
  /** Con el dedo, un toque corto sobre una carta del tablero abre su ficha (y otro toque sobre la misma, o fuera, la cierra). Falso cuando el toque ya significa otra cosa (jugar, elegir objetivo de Ditto o forma de evolución). */
  readonly tapInspect?: boolean;
}

interface Shown {
  readonly node: ReactNode;
  readonly rect: DOMRect;
  readonly key: string;
}

/** Tiempo que hay que mantener el dedo quieto sobre una carta para ver su ficha, y lo que se puede mover sin que cuente como arrastre (px). */
export const LONG_PRESS_MS = 450;
const LONG_PRESS_SLOP = 10;

/**
 * Capa de tooltips. Cualquier elemento con `data-tip="clave"` muestra al pasar el ratón (o al enfocarlo con el teclado) la ficha que
 * devuelva `resolve(clave)`, colocada encima del elemento o debajo si no cabe, siempre dentro de la ventana. No intercepta el ratón.
 * Con el dedo no hay "pasar por encima": se mantiene pulsado (`LONG_PRESS_MS`) y la ficha queda abierta hasta el siguiente toque; ese pulso largo no
 * cuenta como un clic (no añade la carta al mazo ni la coloca). Si `tapInspect` está activo, en el tablero basta con tocar la carta una vez: la ficha se abre,
 * y se cierra al tocar la misma carta otra vez o cualquier otro sitio. Los elementos con `data-tip-no-hold` (la mano, que ya se arrastra) quedan fuera.
 * Los elementos con `data-tip-tap` (la tienda) van, con el dedo, en dos toques: el primero enseña la ficha y NO hace la acción del elemento; el segundo, sobre
 * la misma carta, sí la hace. Con ratón o teclado se comportan como siempre.
 */
export function TooltipLayer({ resolve, suspendBoard, tapInspect = false }: TooltipLayerProps) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const shownKey = useRef<string | null>(null);
  const latest = useRef({ resolve, suspendBoard, tapInspect });
  latest.current = { resolve, suspendBoard, tapInspect };

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    shownKey.current = null;
    setShown(null);
    setPos(null);
  }, []);

  useEffect(() => {
    const find = (target: EventTarget | null): HTMLElement | null => (target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null);
    const schedule = (element: HTMLElement, delay: number): void => {
      const key = element.dataset.tip;
      if (key === undefined || key === shownKey.current) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!element.isConnected) return;
        if (latest.current.suspendBoard && key.startsWith('cell:')) return;
        const node = latest.current.resolve(key);
        if (node === null) return;
        shownKey.current = key;
        setPos(null);
        setShown({ node, rect: element.getBoundingClientRect(), key });
      }, delay);
    };
    const onOver = (event: PointerEvent): void => {
      if (event.pointerType !== 'mouse') return;
      const element = find(event.target);
      if (element === null) {
        if (shownKey.current !== null) hide();
        return;
      }
      schedule(element, 140);
    };
    const onOut = (event: PointerEvent): void => {
      const element = find(event.target);
      if (element !== null && find(event.relatedTarget) !== element) hide();
    };
    const onFocusIn = (event: FocusEvent): void => {
      const element = find(event.target);
      if (element !== null && element.matches(':focus-visible')) schedule(element, 0);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide();
    };
    let pressTimer: number | undefined;
    let pressStart: { readonly x: number; readonly y: number } | null = null;
    let swallowClickUntil = 0;
    let lastDown: { readonly type: string; readonly shownBefore: string | null } = { type: 'mouse', shownBefore: null };
    const cancelPress = (): void => {
      window.clearTimeout(pressTimer);
      pressStart = null;
    };
    const onDown = (event: PointerEvent): void => {
      lastDown = { type: event.pointerType, shownBefore: shownKey.current };
      hide();
      cancelPress();
      if (event.pointerType !== 'touch') return;
      const element = find(event.target);
      if (element === null || element.dataset.tip === undefined || element.closest('[data-tip-no-hold]') !== null) return;
      const key = element.dataset.tip;
      pressStart = { x: event.clientX, y: event.clientY };
      pressTimer = window.setTimeout(() => {
        pressStart = null;
        if (!element.isConnected || (latest.current.suspendBoard && key.startsWith('cell:'))) return;
        const node = latest.current.resolve(key);
        if (node === null) return;
        swallowClickUntil = Date.now() + 1500;
        shownKey.current = key;
        setPos(null);
        setShown({ node, rect: element.getBoundingClientRect(), key });
      }, LONG_PRESS_MS);
    };
    const onPressEnd = (event: PointerEvent): void => {
      const tapped = pressStart !== null && event.pointerType === 'touch';
      cancelPress();
      if (!tapped || !latest.current.tapInspect || latest.current.suspendBoard) return;
      const element = find(event.target);
      const key = element?.dataset.tip;
      if (element === null || key === undefined || !key.startsWith('cell:') || lastDown.shownBefore === key) return;
      const node = latest.current.resolve(key);
      if (node === null) return;
      shownKey.current = key;
      setPos(null);
      setShown({ node, rect: element.getBoundingClientRect(), key });
    };
    const onPressMove = (event: PointerEvent): void => {
      if (pressStart !== null && Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > LONG_PRESS_SLOP) cancelPress();
    };
    const onClickCapture = (event: MouseEvent): void => {
      if (Date.now() < swallowClickUntil) {
        swallowClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (lastDown.type !== 'touch' || event.detail === 0) return;
      const element = find(event.target);
      const key = element?.dataset.tip;
      if (element === null || key === undefined || !element.hasAttribute('data-tip-tap')) return;
      const node = latest.current.resolve(key);
      if (node === null) return;
      shownKey.current = key;
      setPos(null);
      setShown({ node, rect: element.getBoundingClientRect(), key });
      if (lastDown.shownBefore === key) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointermove', onPressMove);
    document.addEventListener('pointerup', onPressEnd);
    document.addEventListener('pointercancel', cancelPress);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', onKey);
    window.addEventListener('blur', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(pressTimer);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointermove', onPressMove);
      document.removeEventListener('pointerup', onPressEnd);
      document.removeEventListener('pointercancel', cancelPress);
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, [hide]);

  useEffect(() => {
    if (suspendBoard && shownKey.current?.startsWith('cell:') === true) hide();
  }, [suspendBoard, hide]);

  useEffect(() => {
    const key = shownKey.current;
    if (key === null) return;
    const node = resolve(key);
    if (node === null) hide();
    else setShown((current) => (current === null ? current : { ...current, node }));
  }, [resolve, hide]);

  useLayoutEffect(() => {
    if (shown === null || box.current === null) return;
    const width = box.current.offsetWidth;
    const height = box.current.offsetHeight;
    const viewW = document.documentElement.clientWidth;
    const viewH = document.documentElement.clientHeight;
    const { rect } = shown;
    let top = rect.top - height - 8;
    if (top < 4) top = Math.min(rect.bottom + 8, viewH - height - 4);
    const left = Math.min(Math.max(4, rect.left + rect.width / 2 - width / 2), Math.max(4, viewW - width - 4));
    setPos({ left, top: Math.max(4, top) });
  }, [shown]);

  if (shown === null) return null;
  return (
    <div ref={box} role="tooltip" data-tooltip className="pointer-events-none fixed z-50" style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos === null ? 'hidden' : 'visible' }}>
      {shown.node}
    </div>
  );
}
