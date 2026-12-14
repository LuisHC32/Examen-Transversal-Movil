import crypto from 'crypto';
import { decodeEncryptionKey } from '../../config';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

function requireKey(): Buffer {
  const key = decodeEncryptionKey();
  if (!key) {
    throw new Error('TOKEN_ENCRYPTION_KEY inválida o ausente.');
  }
  return key;
}

export function encryptToken(plaintext: string): string {
  const key = requireKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptToken(encoded: string): string {
  const key = requireKey();
  const parts = encoded.split(':');
  if (parts.length !== 3) {
    throw new Error('Formato de token cifrado inválido.');
  }
  const [ivB64, tagB64, cipherB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(cipherB64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}
