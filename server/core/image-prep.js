import sharp from 'sharp';

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const LONG_EDGE_PX = 1568;
const FORMATS = ['jpeg', 'png', 'webp'];

/** The photo cannot be used; the message is the reason for the user. */
export class PhotoError extends Error {}

/**
 * Checks a photo and makes the copy for the model: upright, small, a JPEG without metadata. Nothing is written to disk.
 * @param {Uint8Array} bytes
 * @returns {Promise<Buffer>}
 */
export async function preparePhoto(bytes) {
  if (bytes.length === 0) throw new PhotoError('The photo is empty.');
  if (bytes.length > MAX_PHOTO_BYTES) throw new PhotoError('The photo is larger than 10 MB.');
  try {
    // 'error' rejects cut-off files but not the harmless warnings that some phone cameras cause.
    const image = sharp(bytes, { failOn: 'error' });
    const { format } = await image.metadata();
    if (!FORMATS.includes(format)) throw new PhotoError('The photo is not a JPEG, PNG or WebP file.');
    return await image
      .autoOrient()
      .resize({ width: LONG_EDGE_PX, height: LONG_EDGE_PX, fit: 'inside', withoutEnlargement: true })
      .jpeg()
      .toBuffer();
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError('The photo cannot be read: the file is damaged or is not a photo.', { cause: error });
  }
}
