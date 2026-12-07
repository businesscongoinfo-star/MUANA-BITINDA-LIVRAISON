import qrcode from 'qrcode-generator';

/**
 * QR code du reçu.
 *
 * On s'appuie sur `qrcode-generator` (MIT, 130 Ko, zéro dépendance) plutôt que
 * sur un encodeur maison : une erreur d'un seul module rend un QR illisible, et
 * ce code part chez des clients. La bibliothèque fournit la matrice ; le PDF
 * dessine les modules en rectangles noirs.
 */

export type QrMatrix = { size: number; modules: boolean[][] };

export function encodeQr(text: string): QrMatrix {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const size = qr.getModuleCount();
  const modules: boolean[][] = [];
  for (let row = 0; row < size; row += 1) {
    const line: boolean[] = [];
    for (let column = 0; column < size; column += 1) {
      line.push(qr.isDark(row, column));
    }
    modules.push(line);
  }

  return { size, modules };
}
