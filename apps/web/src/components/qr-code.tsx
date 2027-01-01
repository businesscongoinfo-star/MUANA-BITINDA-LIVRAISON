import qrcode from "qrcode-generator";

/** QR code dessiné au rendu, sans image ni script : il s'imprime net. */
export function QrCode({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  }

  // Marge blanche de 4 modules : sans elle, beaucoup de lecteurs échouent.
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      shapeRendering="crispEdges"
      className={`bg-white ${className ?? ""}`}
    >
      <path d={path} fill="#000" />
    </svg>
  );
}
