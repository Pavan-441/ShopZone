/**
 * Shrinks a picture in the browser so it fits the server's 100 KB limit: the staff member picks any ordinary photo, and
 * it is scaled down and re-encoded as JPEG (a little less quality first, then smaller dimensions) until it fits.
 */
export const MAX_IMAGE_BYTES = 100 * 1024;

const LONGEST_SIDE_START = 800;
const SHORTEST_ALLOWED_SIDE = 160;
const QUALITY_STEPS: readonly number[] = [0.86, 0.76, 0.66, 0.56, 0.46, 0.38];
const SHRINK_FACTOR = 0.8;
const ACCEPTED_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export interface PreparedImage {
  /** Base64 text without a `data:` prefix, as the API expects. */
  readonly base64: string;
  /** A `data:` URL for showing a preview before the upload. */
  readonly previewUrl: string;
  readonly sizeBytes: number;
}

export const isAcceptedImageType = (type: string): boolean => ACCEPTED_TYPES.includes(type);

/** The size to draw at: no larger than `longestSide` on the long edge, never enlarged. Pure, so it is easy to reason about. */
export function fitWithin(width: number, height: number, longestSide: number): { width: number; height: number } {
  const scale = Math.min(1, longestSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const encode = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the image'));
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.readAsDataURL(blob);
  });

async function drawn(bitmap: ImageBitmap, longestSide: number): Promise<HTMLCanvasElement> {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, longestSide);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot resize pictures');
  // JPEG has no transparency, so a transparent PNG would turn black without a white background first.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

/** Tries each quality at this size, best first, and returns the first encoding that fits. */
async function firstThatFits(canvas: HTMLCanvasElement, maxBytes: number): Promise<Blob | null> {
  for (const quality of QUALITY_STEPS) {
    const blob = await encode(canvas, quality);
    if (blob && blob.size <= maxBytes) return blob;
  }
  return null;
}

/** The long-edge sizes to try, largest first (800, 640, 512, ...), never larger than the picture itself, no repeats. */
export function sizeSteps(longestSideOfPicture: number): number[] {
  const steps: number[] = [];
  for (let side = LONGEST_SIDE_START; side >= SHORTEST_ALLOWED_SIDE; side = Math.round(side * SHRINK_FACTOR)) {
    const size = Math.min(side, longestSideOfPicture);
    if (steps[steps.length - 1] !== size) steps.push(size);
  }
  return steps;
}

export async function prepareImageUpload(file: File, maxBytes: number = MAX_IMAGE_BYTES): Promise<PreparedImage> {
  if (!isAcceptedImageType(file.type)) throw new Error('Please choose a JPEG, PNG, WebP or GIF picture');
  const bitmap = await createImageBitmap(file);
  try {
    for (const side of sizeSteps(Math.max(bitmap.width, bitmap.height))) {
      const blob = await firstThatFits(await drawn(bitmap, side), maxBytes);
      if (blob) {
        const previewUrl = await readAsDataUrl(blob);
        return { base64: previewUrl.slice(previewUrl.indexOf(',') + 1), previewUrl, sizeBytes: blob.size };
      }
    }
    throw new Error('This picture is too detailed to fit in 100 KB. Please choose a simpler or smaller one');
  } finally {
    bitmap.close();
  }
}
