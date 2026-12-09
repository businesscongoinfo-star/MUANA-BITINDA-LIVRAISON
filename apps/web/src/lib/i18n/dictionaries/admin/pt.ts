import type { AdminDictionary } from "./fr";

/** Administração — português. */
export const adminPt: AdminDictionary = {
  nav: {
    sections: {
      dashboard: "Gestão",
      operations: "Operações",
      clients: "Clientes e pedidos",
      communication: "Comunicação",
      network: "Rede e equipa",
      site: "Site público",
      administration: "Administração",
    },
    links: {
      dashboard: "Painel",
      shipments: "Expedições",
      incoming: "Entradas",
      containers: "Contentores",
      incidents: "Incidentes",
      messages: "Mensagens",
      notifications: "Envios",
      whatsapp: "WhatsApp",
      deliveryRequests: "Pedidos",
      support: "Apoio",
      quotes: "Orçamentos",
      faq: "FAQ do site",
      customers: "Clientes",
      newsletter: "Newsletter",
      history: "Histórico",
      team: "Equipa",
      agencies: "Agências",
      network: "Rede",
      settings: "Configurações",
    },
    newShipment: "+ Nova expedição",
    shortcuts: "Atalhos",
    clientSpace: "Área do cliente ↗",
    publicTracking: "Rastreio público ↗",
    signedIn: "Sessão iniciada",
    accountSettings: "Configurações da conta",
    courierHome: "As minhas entregas",
    deniedScreens: {
      whatsapp: "WhatsApp",
      settings: "Configurações",
      agencies: "Agências",
      team: "Equipa",
      newsletter: "Newsletter",
      history: "Histórico",
      deliveryRequests: "Pedidos de entrega",
      customers: "Clientes",
    },
    access: {
      checkingTitle: "A verificar as suas permissões…",
      checkingText:
        "O servidor não conseguiu confirmar a sua função. Recarregue a página; se a mensagem persistir, inicie sessão novamente.",
      reconnect: "Iniciar sessão novamente",
      backToSite: "Voltar ao site",
      deniedTitle: "Ecrã reservado",
      deniedText:
        "A sua conta não tem acesso a «{screen}». Peça a um administrador que lhe conceda a permissão correspondente, se o seu cargo o exigir.",
      myShipments: "As minhas expedições",
      backToDashboard: "Voltar ao painel",
    },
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
