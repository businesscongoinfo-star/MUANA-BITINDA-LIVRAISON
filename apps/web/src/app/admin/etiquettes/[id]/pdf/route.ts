import { ApiError, getShipment } from "@/lib/api";
import { labelsPdf } from "@/lib/reports/pdf";
import { pdfResponse } from "@/lib/reports/respond";
import { reportTools } from "@/lib/reports/tools";
import { readSession } from "@/lib/server-api";
import { absoluteUrl } from "@/lib/site-url";

/** Les talons en PDF, aux mêmes formats que la page d'impression. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { t } = await reportTools();
  const session = await readSession();
  if (!session.token) return new Response(t("expire"), { status: 401 });
  const query = new URL(request.url).searchParams;
  try {
    const shipment = await getShipment((await params).id, session);
    if (!shipment) return new Response(t("introuvable"), { status: 404 });
    const bytes = await labelsPdf(shipment, {
      format: query.get("format") === "a4" ? "a4" : "label",
      copies: Math.min(30, Math.max(1, Math.trunc(Number(query.get("copies"))) || shipment.quantity || 1)),
      link: absoluteUrl(`/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}`),
      text: {
        carton: t("carton"),
        tracking: t("numero-suivi"),
        from: t("de"),
        to: t("a"),
        phone: t("tel-dest"),
        parcels: t("colis-minuscule"),
        scan: t("scanner"),
      },
    });
    return pdfResponse(bytes, `talons-${shipment.trackingNumber}`, query.has("voir"));
  } catch (cause) {
    const status = cause instanceof ApiError && [401, 403, 404].includes(cause.status) ? cause.status : 502;
    return new Response(t(status === 401 ? "expire" : "introuvable"), { status });
  }
}
