/**
 * Rules for an uploaded product picture. Pure functions, so the limits are defined in one place.
 *
 * A picture is JPEG, PNG or WebP and at most 100 KB. The type is read from the file's own first bytes, never from what
 * the client says it is, and SVG is refused (it can carry scripts).
 */
export const MAX_IMAGE_BYTES = 100 * 1024;

/**
 * Requests carrying more base64 text than this (about 750 KB of picture) are refused without being decoded. It is far
 * above the 100 KB limit on purpose: a picture that is only a little too big reaches `decodeImageUpload`, which can tell
 * the person exactly how big it was.
 */
export const MAX_IMAGE_BASE64_CHARS = 1_000_000;

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export type DecodedImage = {
  readonly mimeType: ImageMime;
  readonly data: Uint8Array<ArrayBuffer>;
};

export type DecodeFailure =
  'EMPTY' | 'NOT_BASE64' | 'TOO_LARGE' | 'UNSUPPORTED_TYPE';

export type DecodeResult =
  | { readonly ok: true; readonly image: DecodedImage }
  | {
      readonly ok: false;
      readonly reason: DecodeFailure;
      readonly sizeBytes: number;
    };

const startsWith = (
  bytes: Uint8Array,
  signature: readonly number[],
  offset = 0,
): boolean =>
  signature.every((value, index) => bytes[offset + index] === value);

export function detectImageMime(bytes: Uint8Array): ImageMime | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png';
  // WebP is a RIFF container: "RIFF", 4 size bytes, then "WEBP".
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  )
    return 'image/webp';
  return null;
}

const DATA_URL_PREFIX = /^data:[^;,]*;base64,/i;
const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/;

export function decodeImageUpload(input: string): DecodeResult {
  const text = input.trim().replace(DATA_URL_PREFIX, '');
  if (text.length === 0) return { ok: false, reason: 'EMPTY', sizeBytes: 0 };
  if (!BASE64_BODY.test(text))
    return { ok: false, reason: 'NOT_BASE64', sizeBytes: 0 };
  const data = new Uint8Array(Buffer.from(text, 'base64'));
  if (data.length === 0) return { ok: false, reason: 'EMPTY', sizeBytes: 0 };
  if (data.length > MAX_IMAGE_BYTES)
    return { ok: false, reason: 'TOO_LARGE', sizeBytes: data.length };
  const mimeType = detectImageMime(data);
  if (mimeType === null)
    return { ok: false, reason: 'UNSUPPORTED_TYPE', sizeBytes: data.length };
  return { ok: true, image: { mimeType, data } };
}

/** The path the storefront and admin screens use; `version` changes with every new upload so browsers refetch. */
export const imagePathFor = (productId: number, version: string): string =>
  `/products/${productId}/image?v=${version}`;

export const kilobytes = (bytes: number): string =>
  `${Math.ceil(bytes / 1024)} KB`;
