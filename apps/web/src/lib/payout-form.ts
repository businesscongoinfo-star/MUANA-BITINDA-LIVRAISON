/** Champs communs au retrait d'un vendeur et au décaissement de la direction. */
export function payoutBody(formData: FormData): Record<string, unknown> {
  const field = (name: string) => String(formData.get(name) ?? "").trim();
  return {
    amount: Number(field("amount").replace(/\D/g, "")),
    phone: field("phone"),
    recipientName: field("recipientName"),
    operator: field("operator"),
    clientKey: field("clientKey"),
  };
}
