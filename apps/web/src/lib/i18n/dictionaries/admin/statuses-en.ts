import type { StatusDictionary } from "./statuses-fr";

/** Business status labels — English. */
export const statusesEn: StatusDictionary = {
  shipment: {
    PENDING: "Registered",
    CONFIRMED: "Confirmed",
    PICKED_UP: "Collected",
    IN_TRANSIT: "In transit",
    OUT_FOR_DELIVERY: "Out for delivery",
    DELIVERED: "Delivered",
    RETURNED: "Returned",
    CANCELLED: "Cancelled",
  },
  priority: {
    STANDARD: "Standard",
    EXPRESS: "Express",
    SAME_DAY: "Same day",
  },
  payment: {
    UNPAID: "Unpaid",
    PARTIALLY_PAID: "Partially paid",
    PAID: "Paid",
    REFUNDED: "Refunded",
  },
  quote: {
    NEW: "New request",
    IN_PROGRESS: "Being processed",
    QUOTED: "Quote sent",
    WON: "Deal won",
    LOST: "Deal lost",
    CANCELLED: "Cancelled",
  },
  deliveryRequest: {
    PENDING: "Submitted",
    REVIEWING: "Under review",
    QUOTED: "Quote sent",
    ACCEPTED: "Accepted",
    REJECTED: "Declined",
    COMPLETED: "Handled",
  },
  support: {
    OPEN: "Open",
    PENDING: "Waiting for the customer",
    RESOLVED: "Resolved",
  },
  severity: {
    LOW: "Low",
    NORMAL: "Normal",
    HIGH: "High",
  },
  whatsapp: {
    PENDING: "Pending",
    SENDING: "Sending",
    ACCEPTED: "Sent to provider",
    DELIVERED: "Delivered",
    READ: "Read",
    FAILED: "Failed",
    RETRY: "Retry scheduled",
    SKIPPED: "Not sent",
  },
  audit: {
    "shipment.update": "Shipment corrected",
    "shipment.status": "Status changed",
    "customer.update": "Customer record changed",
    "user.create": "Team member created",
    "user.update": "Team member changed",
    "site.update": "Site information updated",
    "agency.delete": "Agency deleted",
  },
};
