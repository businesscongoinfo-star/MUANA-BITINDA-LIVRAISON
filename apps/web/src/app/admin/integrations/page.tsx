import Link from "next/link";
import { IconMail, IconReceipt, IconWhatsapp } from "@/components/icons";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { card, ghost } from "@/app/fournisseur/styles";
import { ApiError, getGateway, getIntegrations, type GatewayStatus, type IntegrationsStatus } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { readSession } from "@/lib/server-api";
import { GatewayForm } from "./gateway-form";
import { MailService } from "./mail-service";
import { SmsService } from "./sms-service";

export const instant = false;
export const metadata = { title: "Passerelles" };

const TABS = ["paiement", "email", "sms"] as const;
type Tab = (typeof TABS)[number];

const ICONS = { paiement: IconReceipt, email: IconMail, sms: IconMail, whatsapp: IconWhatsapp };

/** Adresse publique de l'API : c'est elle que MonéRails appelle, pas le site. */
const webhookUrl = () =>
  `${(process.env.API_PROXY_TARGET ?? "http://127.0.0.1:3001").trim().replace(/\/+$/, "")}/api/payments/monerails/webhook`;

/** Paiement, e-mail et SMS, réglés sans toucher au serveur. */
export default async function GatewaysPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const { service } = await searchParams;
  const tab: Tab = TABS.find((item) => item === service) ?? "paiement";
  const text = adminText(await currentLocale());
  const session = await readSession();

  let integrations: IntegrationsStatus | null = null;
  let gateway: GatewayStatus | null = null;
  let problem: AdminApiProblem | null = null;
  try {
    [integrations, gateway] = await Promise.all([
      getIntegrations(session),
      // 403 : un administrateur ordinaire ne règle pas le compte qui encaisse.
      getGateway(session).catch((cause: unknown) => {
        if (cause instanceof ApiError && cause.status === 403) return null;
        throw cause;
      }),
    ]);
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  const on = { label: text("passerelles/actif"), style: "text-ok" };
  const off = { label: text("passerelles/coupe"), style: "text-warn" };
  const missing = { label: text("passerelles/a-brancher"), style: "text-warn" };
  const state = {
    paiement: !gateway
      ? { label: text("passerelles/reserve"), style: "text-muted" }
      : !gateway.configured
        ? missing
        : gateway.enabled
          ? on
          : off,
    email: integrations?.email.configured ? on : missing,
    sms: !integrations?.sms.configured ? missing : integrations.sms.enabled ? on : off,
  };

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{text("passerelles/titre")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">{text("passerelles/intro")}</p>
      {problem && <ApiErrorPanel problem={problem} />}

      {integrations && (
        <>
          <nav aria-label={text("passerelles/titre")} className="mt-6 grid gap-3 sm:grid-cols-3">
            {TABS.map((item) => {
              const Icon = ICONS[item];
              const active = item === tab;
              return (
                <Link
                  key={item}
                  href={`/admin/integrations?service=${item}`}
                  aria-current={active ? "page" : undefined}
                  scroll={false}
                  className={`flex items-center gap-3 rounded-xl border p-4 ${
                    active ? "border-brand bg-brand-soft" : "border-line bg-surface hover:border-foreground"
                  }`}
                >
                  <Icon className="size-5 shrink-0 text-brand-dark" />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold">{text(`passerelles/${item}`)}</span>
                    <span className={`block text-sm ${state[item].style}`}>{state[item].label}</span>
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-6">
            {tab === "paiement" &&
              (gateway ? (
                <GatewayForm status={gateway} webhook={webhookUrl()} />
              ) : (
                <p className={`${card} p-6 text-[15px] text-muted`}>{text("passerelles/super")}</p>
              ))}
            {tab === "email" && (
              <>
                <MailService status={integrations.email} />
                <Link href="/admin/emails" className={`${ghost} mt-4`}>
                  {text("passerelles/journal")}
                </Link>
              </>
            )}
            {tab === "sms" && <SmsService sms={integrations.sms} />}
          </div>

          <p className="mt-6 text-sm text-muted">
            {text("passerelles/whatsapp-aide")}{" "}
            <Link href="/admin/whatsapp" className="font-medium text-brand-dark underline">
              {text("passerelles/whatsapp")}
            </Link>
          </p>
        </>
      )}
    </>
  );
}
