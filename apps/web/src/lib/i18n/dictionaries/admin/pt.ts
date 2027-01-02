import type { AdminDictionary } from "./fr";

/** Administração — português. */
export const adminPt: AdminDictionary = {
  nav: {
    sections: {
      dashboard: "Gestão",
      operations: "Operações",
      moto: "Entrega de mota",
      clients: "Clientes e pedidos",
      communication: "Comunicação",
      network: "Rede e equipa",
      site: "Site público",
      administration: "Administração",
    },
    links: {
      motoBoard: "Centro de motas",
      motoLive: "Mapa em direto",
      motoRides: "Entregas",
      motoClosing: "Closing",
      motoRiders: "Estafetas",
      motoMerchants: "Comerciantes",
      motoAreas: "Países e responsáveis",
      motoCash: "Caixa",
      motoRates: "Tarifas e comissões",
      platform: "Identidade e módulos",
      gateways: "Gateways",
      dashboard: "Painel",
      shipments: "Expedições",
      scan: "Ler uma encomenda",
      incoming: "Entradas",
      containers: "Contentores",
      incidents: "Incidentes",
      messages: "Mensagens",
      notifications: "Envios",
      whatsapp: "WhatsApp",
      emails: "E-mails",
      deliveryRequests: "Pedidos",
      support: "Apoio",
      quotes: "Orçamentos",
      shop: "Loja",
      vendors: "Lojas dos fornecedores",
      faq: "FAQ do site",
      customers: "Clientes",
      subscription: "Assinatura",
      partners: "Parceiros",
      newsletter: "Newsletter",
      history: "Histórico",
      team: "Equipa",
      agencies: "Agências",
      network: "Rede",
      rates: "Tarifas de envio",
      settings: "Configurações",
      contents: "Conteúdos do site",
      finance: "Gestão financeira",
      payouts: "Pagamentos",
      countryPayments: "Pagamentos por país",
    },
    newShipment: "+ Nova expedição",
    shortcuts: "Atalhos",
    clientSpace: "Área do cliente ↗",
    publicTracking: "Rastreio público ↗",
    signedIn: "Sessão iniciada",
    accountSettings: "Configurações da conta",
    courierHome: "As minhas entregas",
    deniedScreens: {
      other: "Este ecrã",
      moto: "Entrega de mota",
      whatsapp: "WhatsApp",
      settings: "Configurações",
      contents: "Conteúdos do site",
      finance: "Gestão financeira",
      agencies: "Agências",
      team: "Equipa",
      subscription: "Assinatura",
      partners: "Parceiros",
      newsletter: "Newsletter",
      history: "Histórico",
      emails: "E-mails",
      deliveryRequests: "Pedidos de entrega",
      customers: "Clientes",
    },
    access: {
      checkingTitle: "A verificar as suas permissões…",
      checkingText:
        "O servidor não conseguiu confirmar a sua função. A tentar novamente automaticamente; se a mensagem persistir, inicie sessão novamente.",
      retry: "Tentar de novo",
      reconnect: "Iniciar sessão novamente",
      backToSite: "Voltar ao site",
      deniedTitle: "Ecrã reservado",
      deniedText:
        "A sua conta não tem acesso a «{screen}». Peça a um administrador que lhe conceda a permissão correspondente, se o seu cargo o exigir.",
      myShipments: "As minhas expedições",
      backToDashboard: "Voltar ao painel",
    },
  },

  dashboard: {
    views: {
      ADMIN: {
        title: "Painel",
        subtitle: "Visão geral das operações e acessos rápidos.",
        hints: ["no total", "por tratar", "concluídas", "excluindo anuladas"],
      },
      MANAGER: {
        title: "Painel",
        subtitle: "Gestão das expedições e da equipa nos países que lhe estão atribuídos.",
        hints: ["nos seus países", "por tratar", "concluídas", "nos seus países"],
      },
      AGENT: {
        title: "A minha agência",
        subtitle: "As encomendas da sua agência e as que registou.",
        hints: ["no seu âmbito", "por fazer avançar", "entregues", "receitas acompanhadas"],
      },
      COURIER: {
        title: "As minhas entregas",
        subtitle: "As encomendas que lhe estão atribuídas, a entregar e a fechar.",
        hints: ["atribuídas", "em curso", "entregues", "valor acompanhado"],
      },
    },
    cards: {
      shipments: "Expedições",
      active: "Em curso",
      delivered: "Entregues",
      revenue: "Receitas",
    },
    byStatus: "Distribuição por estado",
    customers: "Clientes",
    manageCustomers: "Gerir os clientes →",
    team: "Equipa",
    rolesAndCountries: "Funções e países →",
    agencies: "Agências",
    viewNetwork: "Ver a rede →",
    byCountry: "Destinos por país",
    filterShipments: "Filtrar as expedições →",
    latestShipments: "Últimas expedições",
    seeAll: "Ver tudo →",
    columns: {
      number: "Número",
      recipient: "Destinatário",
      status: "Estado",
      price: "Preço",
      created: "Criada",
    },
    apiError: "A API respondeu {status}: {message}",
    apiUnreachable: "Não é possível contactar a API.",
  },

  roles: {
    SUPER_ADMIN: "Superadministrador",
    ADMIN: "Administrador",
    COUNTRY_ADMIN: "Administrador de país",
    MANAGER: "Responsável",
    LOGISTICS_MANAGER: "Resp. logística",
    IMPORT_EXPORT_MANAGER: "Resp. importação-exportação",
    WAREHOUSE_MANAGER: "Resp. armazém",
    DELIVERY_MANAGER: "Resp. entregas",
    MOTO_MANAGER: "Resp. entrega de mota",
    FINANCE_MANAGER: "Resp. financeiro",
    SALES_MANAGER: "Resp. comercial",
    AGENT: "Agente",
    TRACKING_AGENT: "Agente de rastreio",
    CUSTOMER_SERVICE: "Apoio ao cliente",
    STOCK_KEEPER: "Gestão de stock",
    DRIVER: "Motorista",
    COURIER: "Estafeta",
    PARTNER: "Parceiro",
    CUSTOMER_COMPANY: "Cliente empresa",
    CUSTOMER_INDIVIDUAL: "Cliente particular",
  },

  /** Description de chaque rôle, pour le sélecteur d'équipe. */
  roleDescriptions: {
    SUPER_ADMIN:
      "Controlo total sobre todos os países, agências e módulos.",
    ADMIN:
      "Controlo total da empresa: equipa, funções, países, agências e configurações.",
    COUNTRY_ADMIN:
      "Administra um ou mais países: agências, equipa e operações desses países.",
    MANAGER:
      "Dirige as expedições e a sua equipa no seu âmbito.",
    LOGISTICS_MANAGER:
      "Supervisiona as operações: partidas, trânsitos, entregas e incidentes.",
    IMPORT_EXPORT_MANAGER:
      "Trata dos processos de importação e exportação, fornecedores e alfândega.",
    WAREHOUSE_MANAGER:
      "Gere os armazéns, as entradas e saídas e os inventários.",
    DELIVERY_MANAGER:
      "Atribui estafetas e acompanha as entregas do dia.",
    MOTO_MANAGER:
      "Dirige a entrega de mota nos seus países ou cidades: entregas, estafetas, comerciantes e caixa.",
    FINANCE_MANAGER:
      "Faturas, recebimentos, despesas, moedas e relatórios.",
    SALES_MANAGER:
      "Clientes, parceiros, tarifas negociadas e orçamentos.",
    AGENT:
      "Regista e faz avançar as encomendas da sua agência.",
    TRACKING_AGENT:
      "Faz avançar o rastreio das encomendas: leituras, estados, localizações.",
    CUSTOMER_SERVICE:
      "Responde aos clientes e trata das reclamações.",
    STOCK_KEEPER:
      "Recebe, arruma e retira mercadorias do stock.",
    DRIVER:
      "Conduz as rondas e faz avançar as encomendas atribuídas.",
    COURIER:
      "Entrega as encomendas que lhe são atribuídas.",
    PARTNER:
      "Área profissional: encomendas, recolhas e entregas da empresa.",
    CUSTOMER_COMPANY:
      "Área do cliente empresa: expedições, faturas e rastreio.",
    CUSTOMER_INDIVIDUAL:
      "Área do cliente particular: seguir encomendas e pedidos.",
  },
};
