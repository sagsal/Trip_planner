import path from 'path';

/** Members' own trip photos (from the app), kept on the server outside the code folder so deploys never touch them. */
export const PHOTO_DIR = process.env.PHOTO_DIR || '/var/lib/tripshare/photos';
export const PHOTO_NAME = /^[a-z0-9]{20,40}\.jpg$/;
export const photoPath = (name: string) => path.join(PHOTO_DIR, name);
