import type { StatusDictionary } from "./statuses-fr";

/** Estados do negócio — português. */
export const statusesPt: StatusDictionary = {
  shipment: {
    PENDING: "Registada",
    CONFIRMED: "Confirmada",
    PICKED_UP: "Recolhida",
    IN_TRANSIT: "Em trânsito",
    OUT_FOR_DELIVERY: "Em entrega",
    DELIVERED: "Entregue",
    RETURNED: "Devolvida",
    CANCELLED: "Anulada",
  },
  priority: {
    STANDARD: "Normal",
    EXPRESS: "Expresso",
    SAME_DAY: "Mesmo dia",
  },
  payment: {
    UNPAID: "Não pago",
    PARTIALLY_PAID: "Parcialmente pago",
    PAID: "Pago",
    REFUNDED: "Reembolsado",
  },
  quote: {
    NEW: "Novo pedido",
    IN_PROGRESS: "Em processamento",
    QUOTED: "Orçamento enviado",
    WON: "Negócio ganho",
    LOST: "Negócio perdido",
    CANCELLED: "Anulado",
  },
  deliveryRequest: {
    PENDING: "Submetido",
    REVIEWING: "Em análise",
    QUOTED: "Orçamento enviado",
    ACCEPTED: "Aceite",
    REJECTED: "Recusado",
    COMPLETED: "Tratado",
  },
  support: {
    OPEN: "Aberto",
    PENDING: "A aguardar o cliente",
    RESOLVED: "Resolvido",
  },
  severity: {
    LOW: "Baixa",
    NORMAL: "Normal",
    HIGH: "Alta",
  },
  whatsapp: {
    PENDING: "Em espera",
    SENDING: "A enviar",
    ACCEPTED: "Enviado ao fornecedor",
    DELIVERED: "Entregue",
    READ: "Lido",
    FAILED: "Falhou",
    RETRY: "Nova tentativa agendada",
    SKIPPED: "Não enviado",
  },
  audit: {
    "shipment.update": "Expedição corrigida",
    "shipment.status": "Estado alterado",
    "customer.update": "Ficha de cliente alterada",
    "user.create": "Membro da equipa criado",
    "user.update": "Membro da equipa alterado",
    "site.update": "Informações do site atualizadas",
    "agency.delete": "Agência eliminada",
  },
};
