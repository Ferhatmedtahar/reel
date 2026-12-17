import {
  ASSISTANT_IMAGE_MAX_SIDE,
  ASSISTANT_IMAGE_TYPES,
  ASSISTANT_MAX_ATTACHMENTS,
  ASSISTANT_MAX_IMAGE_BYTES,
  ASSISTANT_MAX_TEXT_FILE_BYTES,
  ASSISTANT_TEXT_EXTENSIONS,
  type AssistantAttachment,
} from '@app/shared';

export interface PendingFile {
  id: string;
  attachment: AssistantAttachment;
  /** Object URL for image previews; revoke when removed. */
  preview?: string;
}

/** What the file picker offers. */
export const ACCEPT = [...ASSISTANT_IMAGE_TYPES, ...ASSISTANT_TEXT_EXTENSIONS].join(',');

const kb = (n: number) => `${Math.round(n / 1024)} kB`;

/** Text attachment type from the file name; null when not allowed. Pure, tested. */
export function textTypeOf(name: string): 'text/plain' | 'application/json' | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.txt') || lower.endsWith('.log')) return 'text/plain';
  return null;
}

/** Scales a size down so the longer side is at most `max`. Pure, tested. */
export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Re-encodes an image: at most 2048 px on the long side, WebP (JPEG where WebP encoding is missing). This also
 * drops metadata such as GPS and keeps uploads small. Throws a message safe to show.
 */
async function encodeImage(file: File): Promise<{ blob: Blob; type: 'image/webp' | 'image/jpeg' }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} could not be read as an image`);
  }
  const { w, h } = fitWithin(bitmap.width, bitmap.height, ASSISTANT_IMAGE_MAX_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot prepare images');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  for (const quality of [0.9, 0.75, 0.6]) {
    const webp = await encode('image/webp', quality);
    const blob = webp?.type === 'image/webp' ? webp : await encode('image/jpeg', quality);
    if (blob && blob.size <= ASSISTANT_MAX_IMAGE_BYTES) {
      return { blob, type: blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg' };
    }
  }
  throw new Error(`${file.name} is still larger than 2 MB after resizing`);
}

let seq = 0;

/** Turns picked or pasted files into attachments, checking the same limits the server enforces. */
export async function prepareFiles(files: File[], already: number): Promise<PendingFile[]> {
  if (already + files.length > ASSISTANT_MAX_ATTACHMENTS) {
    throw new Error(`At most ${ASSISTANT_MAX_ATTACHMENTS} attachments per message`);
  }
  const out: PendingFile[] = [];
  for (const file of files) {
    const id = `f${++seq}`;
    if (file.type.startsWith('image/')) {
      if (!(ASSISTANT_IMAGE_TYPES as readonly string[]).includes(file.type)) {
        throw new Error(`${file.name}: only PNG, JPEG and WebP images`);
      }
      const { blob, type } = await encodeImage(file);
      out.push({
        id,
        attachment: {
          name: file.name || 'screenshot',
          type,
          data: toBase64(await blob.arrayBuffer()),
        },
        preview: URL.createObjectURL(blob),
      });
      continue;
    }
    const type = textTypeOf(file.name);
    if (!type) throw new Error(`${file.name}: attach images, .txt, .log or .json files`);
    if (file.size > ASSISTANT_MAX_TEXT_FILE_BYTES) {
      throw new Error(`${file.name} is larger than ${kb(ASSISTANT_MAX_TEXT_FILE_BYTES)}`);
    }
    out.push({
      id,
      attachment: { name: file.name, type, data: toBase64(await file.arrayBuffer()) },
    });
  }
  return out;
}
