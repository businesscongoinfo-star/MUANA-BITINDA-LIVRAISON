import { deflateSync } from 'node:zlib';
import { encodeQr } from './qr.js';

/**
 * QR code en PNG, pour l'affichage **dans le corps** de l'e-mail.
 *
 * Les clients de messagerie (Gmail, Outlook) n'acceptent ni SVG ni zone
 * générée : il faut une image raster réellement jointe, référencée par
 * `cid:`. On encode donc un PNG noir et blanc minimal (1 bit par pixel) sans
 * dépendance graphique : en-tête IHDR, pixels filtrés « 0 », CRC maison.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/** PNG noir et blanc : `scale` pixels par module, marge blanche de `quiet`. */
export function encodeQrPng(
  text: string,
  options: { scale?: number; quiet?: number } = {},
): Buffer {
  const { modules } = encodeQr(text);
  const scale = options.scale ?? 8;
  const quiet = options.quiet ?? 4;
  const side = (modules.length + quiet * 2) * scale;
  const rowBytes = Math.ceil(side / 8);

  // Chaque ligne commence par l'octet de filtre 0 (aucun filtre).
  const pixels = Buffer.alloc((rowBytes + 1) * side, 0xff);
  for (let y = 0; y < side; y += 1) {
    pixels[y * (rowBytes + 1)] = 0;
  }

  modules.forEach((row, moduleY) => {
    row.forEach((dark, moduleX) => {
      if (!dark) return;
      for (let dy = 0; dy < scale; dy += 1) {
        const y = (moduleY + quiet) * scale + dy;
        for (let dx = 0; dx < scale; dx += 1) {
          const x = (moduleX + quiet) * scale + dx;
          const offset = y * (rowBytes + 1) + 1 + (x >> 3);
          pixels[offset] &= ~(0x80 >> (x & 7));
        }
      }
    });
  });

  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header[8] = 1; // profondeur 1 bit
  header[9] = 0; // niveaux de gris
  header[10] = 0; // compression deflate
  header[11] = 0; // filtre standard
  header[12] = 0; // pas d'entrelacement

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
