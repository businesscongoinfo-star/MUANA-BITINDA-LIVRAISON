import type { AdminDictionary } from "./fr";

/** Administration — English. */
export const adminEn: AdminDictionary = {
  nav: {
    sections: {
      dashboard: "Overview",
      operations: "Operations",
      moto: "Motorbike delivery",
      clients: "Customers and requests",
      communication: "Communication",
      network: "Network and staff",
      site: "Public site",
      administration: "Administration",
    },
    links: {
      motoBoard: "Motorbike centre",
      motoLive: "Live map",
      motoRides: "Rides",
      motoClosing: "Closing",
      motoRiders: "Riders",
      motoMerchants: "Merchants",
      motoAreas: "Countries and managers",
      motoCash: "Cash desk",
      motoRates: "Rates and commissions",
      platform: "Identity and modules",
      gateways: "Gateways",
      dashboard: "Dashboard",
      shipments: "Shipments",
      scan: "Scan a parcel",
      incoming: "Inbound",
      containers: "Containers",
      incidents: "Incidents",
      messages: "Messages",
      notifications: "Sends",
      whatsapp: "WhatsApp",
      emails: "Emails",
      deliveryRequests: "Requests",
      support: "Support",
      quotes: "Quotes",
      shop: "Shop",
      vendors: "Vendor shops",
      faq: "Site FAQ",
      customers: "Customers",
      subscription: "Subscription",
      partners: "Partners",
      newsletter: "Newsletter",
      history: "History",
      team: "Staff",
      agencies: "Agencies",
      network: "Network",
      rates: "Shipping rates",
      settings: "Settings",
      contents: "Site content",
      finance: "Financial management",
      payouts: "Payouts",
      countryPayments: "Payments by country",
    },
    newShipment: "+ New shipment",
    shortcuts: "Shortcuts",
    clientSpace: "Customer area ↗",
    publicTracking: "Public tracking ↗",
    signedIn: "Signed in",
    accountSettings: "Account settings",
    courierHome: "My deliveries",
    deniedScreens: {
      other: "This screen",
      moto: "Motorbike delivery",
      whatsapp: "WhatsApp",
      settings: "Settings",
      contents: "Site content",
      finance: "Financial management",
      agencies: "Agencies",
      team: "Staff",
      subscription: "Subscription",
      partners: "Partners",
      newsletter: "Newsletter",
      history: "History",
      emails: "Emails",
      deliveryRequests: "Delivery requests",
      customers: "Customers",
    },
    access: {
      checkingTitle: "Checking your access…",
      checkingText:
        "The server could not confirm your role. Retrying automatically; if the message persists, sign in again.",
      retry: "Try again",
      reconnect: "Sign in again",
      backToSite: "Back to the site",
      deniedTitle: "Restricted screen",
      deniedText:
        "Your account does not have access to “{screen}”. Ask an administrator to grant you the matching permission if your role requires it.",
      myShipments: "My shipments",
      backToDashboard: "Back to the dashboard",
    },
  },

  dashboard: {
    views: {
      ADMIN: {
        title: "Dashboard",
        subtitle: "Overview of operations and quick access.",
        hints: ["in total", "to process", "completed", "excluding cancelled"],
      },
      MANAGER: {
        title: "Dashboard",
        subtitle: "Shipments and team across your assigned countries.",
        hints: ["in your countries", "to process", "completed", "in your countries"],
      },
      AGENT: {
        title: "My agency",
        subtitle: "Your agency's parcels, and the ones you registered.",
        hints: ["in your scope", "to move forward", "delivered", "revenue tracked"],
      },
      COURIER: {
        title: "My deliveries",
        subtitle: "The parcels assigned to you, to deliver and close.",
        hints: ["assigned", "in progress", "delivered", "value tracked"],
      },
    },
    cards: {
      shipments: "Shipments",
      active: "In progress",
      delivered: "Delivered",
      revenue: "Revenue",
    },
    byStatus: "Breakdown by status",
    customers: "Customers",
    manageCustomers: "Manage customers →",
    team: "Staff",
    rolesAndCountries: "Roles and countries →",
    agencies: "Agencies",
    viewNetwork: "View the network →",
    byCountry: "Destinations by country",
    filterShipments: "Filter shipments →",
    latestShipments: "Latest shipments",
    seeAll: "See all →",
    columns: {
      number: "Number",
      recipient: "Recipient",
      status: "Status",
      price: "Price",
      created: "Created",
    },
    apiError: "The API answered {status}: {message}",
    apiUnreachable: "Cannot reach the API.",
  },

  roles: {
    SUPER_ADMIN: "Super administrator",
    ADMIN: "Administrator",
    COUNTRY_ADMIN: "Country administrator",
    MANAGER: "Manager",
    LOGISTICS_MANAGER: "Logistics manager",
    IMPORT_EXPORT_MANAGER: "Import-export manager",
    WAREHOUSE_MANAGER: "Warehouse manager",
    DELIVERY_MANAGER: "Delivery manager",
    MOTO_MANAGER: "Motorbike delivery manager",
    FINANCE_MANAGER: "Finance manager",
    SALES_MANAGER: "Sales manager",
    AGENT: "Agent",
    TRACKING_AGENT: "Tracking agent",
    CUSTOMER_SERVICE: "Customer service",
    STOCK_KEEPER: "Stock clerk",
    DRIVER: "Driver",
    COURIER: "Courier",
    PARTNER: "Partner",
    CUSTOMER_COMPANY: "Business customer",
    CUSTOMER_INDIVIDUAL: "Individual customer",
  },

  /** Description de chaque rôle, pour le sélecteur d'équipe. */
  roleDescriptions: {
    SUPER_ADMIN:
      "Full control over every country, agency and module.",
    ADMIN:
      "Full control of the company: staff, roles, countries, agencies and settings.",
    COUNTRY_ADMIN:
      "Administers one or more countries: their agencies, staff and operations.",
    MANAGER:
      "Runs shipments and their team within their scope.",
    LOGISTICS_MANAGER:
      "Oversees operations: departures, transit, deliveries and incidents.",
    IMPORT_EXPORT_MANAGER:
      "Handles import and export files, suppliers and customs.",
    WAREHOUSE_MANAGER:
      "Manages warehouses, inbound/outbound flows and stock counts.",
    DELIVERY_MANAGER:
      "Assigns couriers and tracks the day's deliveries.",
    MOTO_MANAGER:
      "Runs motorbike delivery in their countries or cities: rides, riders, merchants and cash desk.",
    FINANCE_MANAGER:
      "Invoices, payments received, expenses, currencies and reports.",
    SALES_MANAGER:
      "Customers, partners, negotiated rates and quotes.",
    AGENT:
      "Registers parcels and moves their agency's parcels forward.",
    TRACKING_AGENT:
      "Moves parcel tracking forward: scans, statuses, locations.",
    CUSTOMER_SERVICE:
      "Answers customers and handles complaints.",
    STOCK_KEEPER:
      "Receives, stores and issues goods from stock.",
    DRIVER:
      "Drives the rounds and moves assigned parcels forward.",
    COURIER:
      "Delivers the parcels assigned to them.",
    PARTNER:
      "Business area: the company's orders, pickups and deliveries.",
    CUSTOMER_COMPANY:
      "Business customer area: shipments, invoices and tracking.",
    CUSTOMER_INDIVIDUAL:
      "Individual customer area: track parcels and requests.",
  },
};
