/** Champs communs au retrait d'un vendeur et au décaissement de la direction. */
export function payoutBody(formData: FormData): Record<string, unknown> {
  const field = (name: string) => String(formData.get(name) ?? "").trim();
  return {
    amount: Number(field("amount").replace(/\D/g, "")),
    recipientName: field("recipientName"),
    currency: field("currency") || "XAF",
    ...(field("method") === "BANK"
      ? {
          method: "BANK",
          bankName: field("bankName"),
          accountNumber: field("accountNumber"),
        }
      : { method: "MOBILE", phone: field("phone"), operator: field("operator") }),
    clientKey: field("clientKey"),
  };
}
