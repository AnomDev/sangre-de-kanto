import { t } from '../i18n/index.ts';

/** Lado de la foto de perfil guardada (cuadrada): suficiente para un círculo pequeño y muy ligera (el ranking descarga la de cada jugador). */
export const AVATAR_SIZE = 96;
/** Una foto original más grande que esto se rechaza antes de procesarla. */
export const AVATAR_MAX_INPUT_BYTES = 10 * 1024 * 1024;
/** Largo máximo del texto de la foto guardada (las reglas de Firebase lo comprueban igual). */
export const AVATAR_MAX_LENGTH = 20000;

const AVATAR_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

/** Una foto de perfil guardada es válida: un JPEG en base64 que cabe en el límite. Lo que venga de fuera se valida siempre con esto antes de pintarlo. */
export const isAvatar = (value: unknown): value is string => typeof value === 'string' && value.length <= AVATAR_MAX_LENGTH && AVATAR_PATTERN.test(value);

/** Error con un mensaje apto para enseñarse al jugador. */
export class AvatarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarError';
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new AvatarError(t('No se pudo leer esa imagen. Prueba con otra (JPG o PNG).')));
    image.src = url;
  });
}

/** Recorta la imagen al cuadrado central, la reduce a `AVATAR_SIZE` y la convierte en un JPEG en base64. Lanza `AvatarError` si no es una imagen válida. */
export async function fileToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new AvatarError(t('Elige un archivo de imagen.'));
  if (file.size > AVATAR_MAX_INPUT_BYTES) throw new AvatarError(t('Esa imagen pesa demasiado. Elige una de menos de 10 MB.'));
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (side <= 0) throw new AvatarError(t('No se pudo leer esa imagen. Prueba con otra (JPG o PNG).'));
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const context = canvas.getContext('2d');
    if (context === null) throw new AvatarError(t('Tu navegador no puede procesar la imagen.'));
    context.fillStyle = '#0f172a';
    context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    for (const quality of [0.85, 0.7, 0.55]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (isAvatar(data)) return data;
    }
    throw new AvatarError(t('No se pudo reducir esa imagen lo bastante. Prueba con otra.'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
