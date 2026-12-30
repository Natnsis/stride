import type { Entry } from './types';

const MAX_SIDE = 1600;
/** Keep in step with MAX_PROOF_BYTES in api/files.go. */
export const MAX_PROOF_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt'];
export const PROOF_ACCEPT = ['image/*', ...FILE_TYPES.map((type) => `.${type}`)].join(',');

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.0', '')} MB`);

/** Checks a chosen file. Photos are shrunk, documents are kept as they are. Throws a message for the person. */
export async function prepareProof(file: File): Promise<Blob> {
  if (file.size > MAX_PROOF_BYTES) throw new Error(`That file is ${fileSize(file.size)}. The limit is ${fileSize(MAX_PROOF_BYTES)}.`);
  if (file.size === 0) throw new Error('That file is empty.');
  if (!file.type.startsWith('image/')) {
    if (FILE_TYPES.includes(file.name.split('.').pop()!.toLowerCase())) return file;
    throw new Error('That file type is not supported. Use an image, PDF, Word, Excel, CSV or text file.');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('That file could not be read as an image. Try a JPG or PNG.');
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read image'))), 'image/jpeg', 0.82));
}

export interface Proof {
  url: string;
  isImage: boolean;
  size: number;
}

export function proofOf({ id, proof }: Entry): Proof | null {
  // The size makes the address change when the file is replaced, so an old picture is not shown again.
  return proof && { url: `/api/entries/${id}/proof?v=${proof.size}`, isImage: proof.isImage, size: proof.size };
}
