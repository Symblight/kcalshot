import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { MAX_PHOTO_BYTES, PhotoError, preparePhoto } from '../server/core/image-prep.js';

/** @param {number} width @param {number} height */
const picture = (width, height) => sharp({ create: { width, height, channels: 3, background: '#c84' } });

/** @param {Uint8Array} bytes @param {string} message */
const rejects = (bytes, message) =>
  assert.rejects(preparePhoto(bytes), (error) => {
    assert.ok(error instanceof PhotoError, String(error));
    assert.equal(error.message, message);
    return true;
  });

test('F2.7 rejects an empty photo with the reason', () => rejects(Buffer.alloc(0), 'The photo is empty.'));

test('F2.7 rejects an unreadable photo with the reason', async () => {
  const unreadable = 'The photo cannot be read: the file is damaged or is not a photo.';
  await rejects(Buffer.from('not a photo'), unreadable);
  const noise = sharp({
    create: {
      width: 400,
      height: 400,
      channels: 3,
      background: '#000',
      noise: { type: 'gaussian', mean: 128, sigma: 50 },
    },
  });
  for (const bytes of [
    await noise.clone().jpeg().toBuffer(),
    await noise.clone().png().toBuffer(),
    await noise.clone().webp().toBuffer(),
  ]) {
    await rejects(bytes.subarray(0, bytes.length / 2), unreadable);
  }
});

test('F2.7 rejects a photo that is not JPEG, PNG or WebP with the reason', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
  for (const bytes of [
    await picture(20, 20).gif().toBuffer(),
    await picture(20, 20).avif().toBuffer(),
    Buffer.from(svg),
  ]) {
    await rejects(bytes, 'The photo is not a JPEG, PNG or WebP file.');
  }
});

test('F2.7 rejects a photo over 10 MB with the reason, accepts exactly 10 MB', async () => {
  assert.equal(MAX_PHOTO_BYTES, 10 * 1024 * 1024);
  const jpeg = await picture(20, 20).jpeg().toBuffer();
  const padded = Buffer.concat([jpeg, Buffer.alloc(MAX_PHOTO_BYTES + 1 - jpeg.length)]);
  await rejects(padded, 'The photo is larger than 10 MB.');
  assert.ok(await preparePhoto(padded.subarray(0, MAX_PHOTO_BYTES)));
});

test('F2.7 accepts JPEG, PNG and WebP and returns a JPEG', async () => {
  for (const bytes of [
    await picture(300, 200).jpeg().toBuffer(),
    await picture(300, 200).png().toBuffer(),
    await picture(300, 200).webp().toBuffer(),
  ]) {
    const { format, width, height } = await sharp(await preparePhoto(bytes)).metadata();
    assert.deepEqual({ format, width, height }, { format: 'jpeg', width: 300, height: 200 });
  }
});

test('T3 turns the photo upright, limits the long edge to 1,568 px and drops its metadata', async () => {
  const bytes = await picture(3136, 1000)
    .withExif({ IFD0: { Copyright: 'private' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(bytes).metadata()).exif);
  const { width, height, exif, orientation } = await sharp(await preparePhoto(bytes)).metadata();
  assert.deepEqual(
    { width, height, exif, orientation },
    { width: 500, height: 1568, exif: undefined, orientation: undefined },
  );
});
