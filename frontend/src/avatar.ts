import { fileSize, MAX_PROOF_BYTES } from './proofs';

const SIDE = 256;

/** Crops a photo to a small square. Throws a message for the person when it cannot be used. */
export async function makeAvatar(file: File): Promise<Blob> {
  if (file.size > MAX_PROOF_BYTES) throw new Error(`That photo is ${fileSize(file.size)}. The limit is ${fileSize(MAX_PROOF_BYTES)}.`);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('That file could not be read as a photo. Try a JPG or PNG.');
  });
  const crop = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, SIDE, SIDE);
  context.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, SIDE, SIDE);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('That photo could not be used.'))), 'image/jpeg', 0.85));
}
