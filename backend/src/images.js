import sharp from 'sharp';

// Every uploaded photo is re-encoded before it is stored:
// - turned upright using the camera's orientation tag
// - shrunk to at most 1280 px on the long side (phone photos are often 3-5 MB)
// - saved as JPEG without metadata, so EXIF data such as the GPS location where it was taken is removed
// Throws a user-facing error if the file is not an image sharp can read.
export async function prepareImage(buffer) {
  try {
    return await sharp(buffer, { failOn: 'error' })
      .rotate()
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
  } catch {
    const err = new Error('That photo could not be read. Please use a JPG or PNG image.');
    err.status = 400;
    throw err;
  }
}
