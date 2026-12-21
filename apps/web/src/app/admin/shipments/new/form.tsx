"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState, useTransition } from "react";
import {
  CARGO_CATEGORIES,
  CARGO_LABELS,
  dialCode,
  getCountry,
  isSameParty,
  samePhone,
  type CargoCategory,
} from "@mb/shared";
import { CountrySelect } from "@/components/country-select";
import { PhotoField } from "@/components/photo-field";
import { flag } from "@/lib/flag";
import {
  CURRENCY_OPTIONS,
  type Agency,
  type Courier,
  type Customer,
  type TeamMember,
} from "@/lib/api";
import { submitShipment, type FormState } from "./actions";
import { quoteShipment, type RateQuote } from "./rate-quote";

const initial: FormState = { error: null };

function Label({ children, htmlFor }: { children: string; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="text-xs font-medium text-muted">
      {children}
    </label>
  );
}

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Bloc « expéditeur » : agent de l'agence ou saisie libre.
 *
 * Pourquoi pas la liste des clients : au guichet, l'expéditeur est **celui qui
 * dépose le colis**, presque toujours un agent du bureau. Proposer le carnet
 * clients faisait choisir un destinataire par erreur, et le système
 * réutilisait la fiche d'un client comme expéditeur — d'où des dossiers où le
 * même nom apparaissait des deux côtés. Un client ne peut donc plus être pris
 * pour l'expéditeur : soit un collègue de l'équipe, soit un nom saisi à la main.
 */
function SenderFields({
  staff,
  mode,
  onMode,
  memberId,
  onMember,
  fullName,
  onFullName,
  phone,
  onPhone,
}: {
  staff: TeamMember[];
  mode: "staff" | "new";
  onMode: (mode: "staff" | "new") => void;
  memberId: string;
  onMember: (id: string) => void;
  fullName: string;
  onFullName: (value: string) => void;
  phone: string;
  onPhone: (value: string) => void;
}) {
  const text = useAdminText();
  const [search, setSearch] = useState("");

  const needle = search.trim().toLowerCase();
  const visible = needle
    ? staff.filter(
        (member) =>
          member.fullName.toLowerCase().includes(needle) ||
          (member.phone ?? "").replace(/\s/g, "").includes(needle.replace(/\s/g, "")),
      )
    : staff;

  const selected = staff.find((member) => member.id === memberId);

  return (
    <div className="mt-4 rounded-lg border border-line/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{text("shipments-new/expediteur-titre")}</h3>
        <div className="flex gap-1 rounded-lg bg-black/[0.04] p-0.5">
          {(
            [
              ["staff", text("shipments-new/agent-de-l-agence")],
              ["new", text("shipments-new/saisie-libre")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => onMode(value)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                mode === value
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === "staff" ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="senderSearch">{text("shipments-new/rechercher-agent")}</Label>
            <input
              id="senderSearch"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={text("shipments-new/nom-ou-telephone-agent")}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="senderMemberId">{text("shipments-new/agent-expediteur")}</Label>
            {/* `senderId` n'est pas envoyé : c'est un membre du personnel, pas
                une fiche client. L'API reçoit ses coordonnées et crée (ou
                retrouve) la fiche expéditeur correspondante. */}
            <select
              id="senderMemberId"
              value={memberId}
              onChange={(event) => onMember(event.target.value)}
              className={inputClass}
            >
              {visible.length === 0 && <option value="">{text("shipments-new/aucun-agent")}</option>}
              {visible.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.fullName}
                  {member.phone ? ` — ${member.phone}` : ""}
                  {member.agency ? ` (${member.agency.city})` : ""}
                </option>
              ))}
            </select>
          </div>
          {selected && !selected.phone && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/15 p-2 text-[11px] text-amber-200 sm:col-span-2">{text("shipments-new/aide-tel-agent")}</p>
          )}
          {selected && (
            <p className="text-[11px] text-muted sm:col-span-2">
              {[selected.agency?.name, selected.agency?.city]
                .filter(Boolean)
                .join(" · ") || text("shipments-new/aucune-agence")}
              {selected.phone ? ` · ${selected.phone}` : ""}
            </p>
          )}
          {/* Champs transmis au serveur : les coordonnées de l'agent choisi. */}
          <input type="hidden" name="senderFullName" value={selected?.fullName ?? ""} />
          <input type="hidden" name="senderPhone" value={selected?.phone ?? ""} />
          <input type="hidden" name="senderEmail" value={selected?.email ?? ""} />
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="senderFullName">{text("shipments-new/nom-complet")}</Label>
            <input
              id="senderFullName"
              name="senderFullName"
              value={fullName}
              onChange={(event) => onFullName(event.target.value)}
              placeholder="Ex. Sarah Ilunga"
              className={inputClass}
              required
            />
          </div>
          <div>
            <Label htmlFor="senderPhone">{text("shipments-new/telephone")}</Label>
            <input
              id="senderPhone"
              name="senderPhone"
              type="tel"
              value={phone}
              onChange={(event) => onPhone(event.target.value)}
              placeholder="+242 06 000 00 00"
              className={inputClass}
              required
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="senderEmail">{text("shipments-new/email-optionnel")}</Label>
            <input
              id="senderEmail"
              name="senderEmail"
              type="email"
              placeholder="agent@nataphil.com"
              className={inputClass}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Bloc « destinataire » : saisie libre uniquement.
 *
 * Le destinataire est le client qui reçoit le colis. Il est saisi à la main :
 * le carnet clients peut contenir plusieurs homonymes, et choisir dans une
 * liste ne faisait que ralentir le guichet. Si le numéro correspond déjà à une
 * fiche, on le signale et l'API la complète sans l'écraser.
 */
function RecipientFields({
  customers,
  fullName,
  onFullName,
  phone,
  onPhone,
}: {
  customers: Customer[];
  fullName: string;
  onFullName: (value: string) => void;
  phone: string;
  onPhone: (value: string) => void;
}) {
  const text = useAdminText();
  // Numéro déjà au carnet — avec le même nom ou non. On compare les numéros
  // seuls (`samePhone`) : `isSameParty` exige aussi le même nom, ce qui ne
  // signalait jamais un numéro connu saisi sous un autre nom.
  const matching = customers.filter((customer) =>
    samePhone(phone, customer.phone),
  );

  return (
    <div className="mt-4 rounded-lg border border-line/70 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{text("shipments-new/destinataire-titre")}</h3>

      {phone.trim() !== "" && matching.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/15 p-3 text-[11px] text-amber-200">
          <p>{text("shipments-new/numero-existant")}<strong>{matching.map((c) => c.fullName).join(", ")}</strong>{text("shipments-new/aide-fiche-reutilisee")}</p>
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="recipientFullName">{text("shipments-new/nom-complet")}</Label>
          <input
            id="recipientFullName"
            name="recipientFullName"
            value={fullName}
            onChange={(event) => onFullName(event.target.value)}
            placeholder="Ex. Jean Mbemba"
            className={inputClass}
            required
          />
        </div>
        <div>
          <Label htmlFor="recipientPhone">{text("shipments-new/telephone")}</Label>
          <input
            id="recipientPhone"
            name="recipientPhone"
            type="tel"
            value={phone}
            onChange={(event) => onPhone(event.target.value)}
            placeholder="+242 06 000 00 00"
            className={inputClass}
            required
          />
        </div>
        <div>
          <Label htmlFor="recipientEmail">{text("shipments-new/email-optionnel")}</Label>
          <input
            id="recipientEmail"
            name="recipientEmail"
            type="email"
            placeholder="client@exemple.com"
            className={inputClass}
          />
        </div>
        <div>
          <Label htmlFor="recipientCity">{text("shipments-new/ville-optionnel")}</Label>
          <input
            id="recipientCity"
            name="recipientCity"
            placeholder="Brazzaville"
            className={inputClass}
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="recipientAddress">{text("shipments-new/adresse-optionnel")}</Label>
          <input
            id="recipientAddress"
            name="recipientAddress"
            placeholder={text("shipments-new/quartier-rue")}
            className={inputClass}
          />
        </div>
        <p className="text-[11px] text-muted sm:col-span-2">{text("shipments-new/aide-fiche-client")}</p>
      </div>
    </div>
  );
}

export function ShipmentForm({
  customers,
  staff,
  agencies,
  couriers,
  ownAgencyId = null,
  ownMemberId = null,
}: {
  customers: Customer[];
  /** Agents qui peuvent déposer un colis (équipe de l'agence, actifs). */
  staff: TeamMember[];
  agencies: Agency[];
  couriers: Courier[];
  /** Agence de l'agent : bureau de départ proposé par défaut. */
  ownAgencyId?: string | null;
  /** Fiche équipe du compte connecté : expéditeur proposé par défaut. */
  ownMemberId?: string | null;
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(submitShipment, initial);

  // Le colis part du service de l'agent. On le pré-remplit (il reste
  // modifiable) : sans cela, un colis saisi sans bureau de départ n'était
  // visible que de son auteur — ses collègues du même guichet ne le voyaient
  // pas.
  const ownAgency = agencies.find((agency) => agency.id === ownAgencyId) ?? null;

  // Un dépôt fermé n'accepte plus de colis (l'API le refuse). Il disparaît donc
  // des choix — sauf s'il est déjà sélectionné : retirer silencieusement la
  // valeur d'un champ sous les yeux de l'agent serait pire que la laisser.
  const openAgencies = agencies.filter((agency) => agency.isActive);

  // Identifiant de brouillon pour la photo : le colis n'a pas encore d'identifiant
  // au moment où l'agent photographie la marchandise. Il est stable pendant la
  // saisie (aucun rechargement) et sert de rangement dans le stockage.
  const [photoDraftId] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `draft-${crypto.randomUUID()}`
      : `draft-${Date.now()}`,
  );

  // Expéditeur : un **agent du bureau** (par défaut) ou une saisie libre. Le
  // carnet clients n'est plus proposé ici : un client n'est pas l'expéditeur
  // d'un colis qu'il n'a pas déposé.
  //
  // Destinataire : toujours saisi à la main. Le carnet clients reste consulté
  // pour signaler un numéro déjà connu, mais il n'alimente plus le choix.
  const [senderMode, setSenderMode] = useState<"staff" | "new">(
    staff.length > 0 ? "staff" : "new",
  );
  // L'agent connecté d'abord : au guichet, c'est le plus souvent lui qui
  // dépose le colis. À défaut (fiche absente de la liste), le premier collègue.
  const [senderMemberId, setSenderMemberId] = useState(
    (ownMemberId && staff.some((member) => member.id === ownMemberId)
      ? ownMemberId
      : staff[0]?.id) ?? "",
  );
  const [senderName, setSenderName] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [price, setPrice] = useState("");
  // Frais additionnels (taxes, manutention, kilos…) : le prix saisi reste la
  // BASE, le total affiché et envoyé au serveur vaut base + somme des lignes.
  const [extras, setExtras] = useState<
    { id: string; label: string; amount: string }[]
  >([]);
  const [extraSeq, setExtraSeq] = useState(0);
  const [currency, setCurrency] = useState("USD");
  const extrasTotal = extras.reduce(
    (sum, line) => sum + (Number(line.amount.replace(",", ".")) || 0),
    0,
  );
  const totalToCollect =
    (Number(price.replace(",", ".")) || 0) + extrasTotal;
  const [weight, setWeight] = useState("");
  // Volume saisi (m³) : la grille facture la base la plus chère entre le poids
  // réel et le poids volumétrique, il lui faut donc les deux.
  const [volume, setVolume] = useState("");
  const [priority, setPriority] = useState("STANDARD");
  const [originCountry, setOriginCountry] = useState(
    ownAgency?.country ?? agencies[0]?.country ?? "CD",
  );
  const [destinationCountry, setDestinationCountry] = useState(
    agencies[1]?.country ?? "CD",
  );
  const [originCity, setOriginCity] = useState(
    ownAgency?.city ?? agencies[0]?.city ?? "",
  );
  const [originAgencyId, setOriginAgencyId] = useState(ownAgency?.id ?? "");
  const [destinationAgencyId, setDestinationAgencyId] = useState("");
  const [destinationCity, setDestinationCity] = useState(
    agencies[1]?.city ?? "",
  );

  const international = originCountry !== destinationCountry;

  // Prix indicatif : demandé à la grille tarifaire, pas recalculé ici.
  // Nature de la marchandise : elle change le prix (cosmétiques, médicaments,
  // vivres…). Le supplément est réglé dans Tarifs d'expédition, pas ici.
  const [cargoCategory, setCargoCategory] = useState<CargoCategory | "">("");
  const [quote, setQuote] = useState<RateQuote | null>(null);
  const [quoting, startQuote] = useTransition();

  const askQuote = () => {
    startQuote(async () => {
      const answer = await quoteShipment({
        fromCountry: originCountry,
        toCountry: destinationCountry,
        weightKg: Number(weight.replace(",", ".")) || 0,
        volumeM3: Number(volume.replace(",", ".")) || 0,
        category: cargoCategory,
      });
      setQuote(answer);
    });
  };

  const estimate =
    quote?.available === true
      ? (quote.totalCents / 100).toFixed(2)
      : quote?.available === false
        ? null
        : undefined;
  const estimateCurrency = quote?.available ? quote.currency : undefined;

  return (
    <form action={action} className="space-y-5">
      {state.error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-sm text-rose-300">
          {state.error}
        </div>
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{text("shipments-new/parties-titre")}</h2>
        <p className="mt-1 text-xs text-muted">{text("shipments-new/aide-expediteur-destinataire")}</p>

        <SenderFields
          staff={staff}
          mode={senderMode}
          onMode={setSenderMode}
          memberId={senderMemberId}
          onMember={setSenderMemberId}
          fullName={senderName}
          onFullName={setSenderName}
          phone={senderPhone}
          onPhone={setSenderPhone}
        />

        <RecipientFields
          customers={customers}
          fullName={recipientName}
          onFullName={setRecipientName}
          phone={recipientPhone}
          onPhone={setRecipientPhone}
        />

        <div className="mt-4 rounded-lg border border-line/70 bg-black/[0.015] p-3">
          <Label htmlFor="ownerEmail">{text("shipments-new/email-proprietaire")}</Label>
          <input
            id="ownerEmail"
            name="ownerEmail"
            type="email"
            value={ownerEmail}
            onChange={(event) => setOwnerEmail(event.target.value)}
            placeholder="client@exemple.com"
            className={inputClass}
          />
          <p className="mt-1 text-[11px] text-muted">{text("shipments-new/aide-email-recu")}</p>
        </div>

        {isSameParty(
          { fullName: senderName, phone: senderPhone },
          { fullName: recipientName, phone: recipientPhone },
        ) && (
            <p className="mt-2 text-xs text-rose-300">{text("shipments-new/aide-meme-personne")}</p>
          )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{text("shipments-new/trajet-titre")}</h2>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
              international
                ? "bg-sky-50 text-sky-700"
                : "bg-surface-2 text-muted"
            }`}
          >
            {international ? "International" : "National"}
          </span>
        </div>

        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="originCountry">{text("shipments-new/pays-de-depart")}</Label>
            <CountrySelect
              name="originCountry"
              value={originCountry}
              label={text("shipments-new/pays-de-depart")}
              onChange={(code) => {
                setOriginCountry(code);
                const agency = agencies.find(
                  (a) => a.country === code && a.isActive,
                );
                if (agency) setOriginCity(agency.city);
                // Le bureau retenu n'est plus dans ce pays : on le vide plutôt
                // que de laisser un départ incohérent avec le pays affiché.
                const kept = agencies.find(
                  (a) => a.id === originAgencyId && a.country === code,
                );
                if (!kept) setOriginAgencyId("");
              }}
              required
            />
          </div>
          <div>
            <Label htmlFor="destinationCountry">{text("shipments-new/pays-arrivee")}</Label>
            <CountrySelect
              name="destinationCountry"
              value={destinationCountry}
              label={text("shipments-new/pays-d-arrivee")}
              onChange={(code) => {
                setDestinationCountry(code);
                const agency = agencies.find((a) => a.country === code);
                if (agency) setDestinationCity(agency.city);
              }}
              required
            />
          </div>
          <div>
            <Label htmlFor="originCity">{text("shipments-new/ville-depot-de-depart")}</Label>
            <input
              id="originCity"
              name="originCity"
              value={originCity}
              onChange={(event) => setOriginCity(event.target.value)}
              placeholder="Kinshasa"
              className={inputClass}
            />
            <div className="mt-1 flex flex-wrap gap-1">
              {agencies
                .filter((agency) => agency.country === originCountry)
                .map((agency) => (
                  <button
                    key={agency.id}
                    type="button"
                    onClick={() => setOriginCity(agency.city)}
                    className="rounded bg-black/[0.04] px-1.5 py-0.5 text-[10px] text-muted hover:bg-brand/10 hover:text-brand-dark"
                  >
                    {agency.city}
                  </button>
                ))}
            </div>
          </div>
          <div>
            <Label htmlFor="destinationCity">{text("shipments-new/ville-depot")}</Label>
            <input
              id="destinationCity"
              name="destinationCity"
              value={destinationCity}
              onChange={(event) => setDestinationCity(event.target.value)}
              placeholder="Paris"
              className={inputClass}
            />
            <div className="mt-1 flex flex-wrap gap-1">
              {agencies
                .filter((agency) => agency.country === destinationCountry)
                .map((agency) => (
                  <button
                    key={agency.id}
                    type="button"
                    onClick={() => setDestinationCity(agency.city)}
                    className="rounded bg-black/[0.04] px-1.5 py-0.5 text-[10px] text-muted hover:bg-brand/10 hover:text-brand-dark"
                  >
                    {agency.city}
                  </button>
                ))}
            </div>
          </div>
          <div>
            <Label htmlFor="originAgencyId">{text("shipments-new/agence-depart")}</Label>
            <select
              id="originAgencyId"
              name="originAgencyId"
              value={originAgencyId}
              onChange={(event) => {
                // Choisir le bureau de départ fixe aussi le pays et la ville :
                // un colis qui part de Brazzaville ne peut pas être déclaré
                // parti de Kinshasa, et l'agent n'a pas à le répéter.
                const id = event.target.value;
                setOriginAgencyId(id);
                const agency = agencies.find((item) => item.id === id);
                if (agency) {
                  setOriginCountry(agency.country);
                  setOriginCity(agency.city);
                }
              }}
              className={inputClass}
            >
              <option value="">{text("shipments-new/hors-reseau")}</option>
              {openAgencies
                .filter(
                  (agency) =>
                    agency.country === originCountry ||
                    agency.id === ownAgency?.id,
                )
                .map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {agency.code} — {agency.city}
                  </option>
                ))}
            </select>
            <p className="mt-1 text-[11px] text-muted">{text("shipments-new/aide-bureau-attache")}</p>
          </div>
          <div>
            <Label htmlFor="destinationAgencyId">{text("shipments-new/bureau-destination")}</Label>
            <select
              id="destinationAgencyId"
              name="destinationAgencyId"
              required
              value={destinationAgencyId}
              onChange={(event) => {
                setDestinationAgencyId(event.target.value);
                const agency = agencies.find((a) => a.id === event.target.value);
                if (agency) {
                  setDestinationCity(agency.city);
                  setDestinationCountry(agency.country);
                }
              }}
              className={inputClass}
            >
              <option value="">{text("shipments-new/choisir-bureau")}</option>
              {openAgencies
                .filter((agency) => agency.country === destinationCountry)
                .map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {agency.code} — {agency.city} ({agency.name})
                  </option>
                ))}
            </select>
            <p className="mt-1 text-[11px] text-muted">
              {text("shipments-new/le-dossier-devient-immediatement-visible-dans")}
            </p>
          </div>
          <div>
            <Label htmlFor="itinerary">{text("shipments-new/bureaux-transit")}</Label>
            <select
              id="itinerary"
              name="itinerary"
              multiple
              size={3}
              className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
            >
              {openAgencies
                .filter(
                  (agency) =>
                    agency.id !== destinationAgencyId &&
                    agency.country !== destinationCountry,
                )
                .map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {agency.code} — {agency.city} ({agency.country})
                  </option>
                ))}
            </select>
            <p className="mt-1 text-[11px] text-muted">{text("shipments-new/aide-transit-ordre")}</p>
          </div>
          <div>
            <Label htmlFor="transportMode">{text("shipments-new/mode-transport")}</Label>
            <select
              id="transportMode"
              name="transportMode"
              className={inputClass}
              defaultValue="SEA"
            >
              <option value="SEA">{text("shipments-new/maritime")}</option>
              <option value="AIR">{text("shipments-new/aerien")}</option>
              <option value="ROAD">{text("shipments-new/routier")}</option>
              <option value="RAIL">{text("shipments-new/ferroviaire")}</option>
            </select>
          </div>
          <div>
            <Label htmlFor="serviceLevel">{text("shipments-new/niveau-service")}</Label>
            <select
              id="serviceLevel"
              name="serviceLevel"
              className={inputClass}
              defaultValue="STANDARD"
            >
              <option value="STANDARD">{text("shipments-new/standard")}</option>
              <option value="EXPRESS">{text("shipments-new/express")}</option>
            </select>
          </div>
          <div>
            <Label htmlFor="supplier">{text("shipments-new/fournisseur")}</Label>
            <input
              id="supplier"
              name="supplier"
              placeholder={text("shipments-new/atelier-usine")}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="clientRef">{text("shipments-new/reference-client")}</Label>
            <input
              id="clientRef"
              name="clientRef"
              placeholder={text("shipments-new/n-commande")}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="volumeM3">{text("shipments-new/volume")}</Label>
            <input
              id="volumeM3"
              name="volumeM3"
              value={volume}
              onChange={(event) => {
                setVolume(event.target.value);
                setQuote(null);
              }}
              inputMode="decimal"
              placeholder="0.45"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-3">
            {/* Photo choisie dans l'appareil ou la galerie : plus aucun lien à
                coller. Le champ caché `photoUrl` part avec le formulaire. */}
            <PhotoField folder="shipments" draftId={photoDraftId} />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-black/[0.02] px-3 py-2 text-xs">
          <span aria-hidden>{flag(originCountry)}</span>
          <span className="font-medium">{getCountry(originCountry)?.name}</span>
          <span className="text-muted">→</span>
          <span aria-hidden>{flag(destinationCountry)}</span>
          <span className="font-medium">
            {getCountry(destinationCountry)?.name}
          </span>
          {international && (
            <span className="ml-auto text-[11px] text-muted">
              Indicatifs : {dialCode(originCountry)} /{" "}
              {dialCode(destinationCountry)}
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="priority">{text("shipments-new/priorite")}</Label>
            <select
              id="priority"
              name="priority"
              className={inputClass}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            >
              <option value="STANDARD">{text("shipments-new/standard")}</option>
              <option value="EXPRESS">{text("shipments-new/express")}</option>
              <option value="SAME_DAY">{text("shipments-new/jour-meme")}</option>
            </select>
          </div>
          <div>
            <Label htmlFor="courierId">{text("shipments-new/livreur-optionnel")}</Label>
            <select id="courierId" name="courierId" className={inputClass}>
              <option value="">{text("shipments-new/non-affecte")}</option>
              {couriers.map((courier) => (
                <option key={courier.id} value={courier.id}>
                  {courier.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="expectedAt">{text("shipments-new/livraison-prevue")}</Label>
            <input
              id="expectedAt"
              name="expectedAt"
              type="datetime-local"
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{text("shipments-new/colis-titre")}</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Label htmlFor="description">{text("shipments-new/contenu")}</Label>
            <input
              id="description"
              name="description"
              placeholder={text("shipments-new/ex-2-cartons-de-pieces-detachees")}
              className={inputClass}
              required
            />
          </div>
          <div>
            <Label htmlFor="quantity">{text("shipments-new/quantite")}</Label>
            <input
              id="quantity"
              name="quantity"
              type="number"
              min={1}
              defaultValue={1}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="weightKg">{text("shipments-new/poids")}</Label>
            <input
              id="weightKg"
              name="weightKg"
              type="number"
              step="0.1"
              min={0}
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              placeholder="3.5"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="cargoCategory">{text("shipments-new/nature-marchandise")}</Label>
            <select
              id="cargoCategory"
              name="cargoCategory"
              value={cargoCategory}
              onChange={(event) => {
                setCargoCategory(event.target.value as CargoCategory | "");
                // Le prix déjà calculé ne vaut plus : le supplément change.
                setQuote(null);
              }}
              className={inputClass}
            >
              <option value="">{text("shipments-new/non-precisee")}</option>
              {CARGO_CATEGORIES.map((code) => (
                <option key={code} value={code}>
                  {CARGO_LABELS[code]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-muted">{text("shipments-new/aide-supplement")}</p>
          </div>
          <div>
            <Label htmlFor="declaredValue">{text("shipments-new/valeur-declaree")}</Label>
            <input
              id="declaredValue"
              name="declaredValue"
              type="number"
              step="0.01"
              min={0}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{text("shipments-new/paiement-titre")}</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="price">{text("shipments-new/prix-base")}</Label>
            <input
              id="price"
              name="price"
              type="number"
              step="0.01"
              min={0}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              placeholder={estimate ? estimate : undefined}
              className={inputClass}
            />
            <button
              type="button"
              onClick={askQuote}
              disabled={quoting}
              className="mt-1 block text-[11px] font-medium text-brand hover:text-brand-dark disabled:opacity-60"
            >
              {quoting ? text("shipments-new/calcul") : text("shipments-new/prix-grille")}
            </button>
            {estimate && (
              <button
                type="button"
                onClick={() => setPrice(estimate)}
                className="text-[11px] text-muted underline hover:text-brand-dark"
              >
                {text("shipments-new/utiliser")} {estimate} {estimateCurrency}
                {quote?.available && quote.leadTime ? ` · ${quote.leadTime}` : ""}
                {quote?.available && quote.categoryFeeCents > 0
                  ? text("shipments-new/dont-categorie")
                      .replace("{amount}", (quote.categoryFeeCents / 100).toFixed(2))
                      .replace("{currency}", quote.currency)
                  : ""}
              </button>
            )}
            {quote?.available === false && (
              <p className="mt-1 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] text-amber-200">
                {quote.reason}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="currency">{text("shipments-new/devise")}</Label>
            <select
              id="currency"
              name="currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className={inputClass}
            >
              {CURRENCY_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="paymentStatus">{text("shipments-new/statut")}</Label>
            <select
              id="paymentStatus"
              name="paymentStatus"
              className={inputClass}
              defaultValue="UNPAID"
            >
              <option value="UNPAID">{text("shipments-new/non-paye")}</option>
              <option value="PARTIALLY_PAID">{text("shipments-new/partiellement-paye")}</option>
              <option value="PAID">{text("shipments-new/paye")}</option>
            </select>
          </div>
          <div>
            <Label htmlFor="paymentMethod">{text("shipments-new/moyen")}</Label>
            <select
              id="paymentMethod"
              name="paymentMethod"
              className={inputClass}
            >
              <option value="">—</option>
              <option value="CASH">{text("shipments-new/especes")}</option>
              <option value="MOBILE_MONEY">{text("shipments-new/mobile-money")}</option>
              <option value="BANK_TRANSFER">{text("shipments-new/virement")}</option>
              <option value="CARD">{text("shipments-new/carte")}</option>
            </select>
          </div>
        </div>

        {/* ————— Frais additionnels : calcul automatique du total ————— */}
        <div className="mt-4 rounded-xl border border-line bg-background/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {text("shipments-new/frais-titre")}
            </p>
            <button
              type="button"
              onClick={() => {
                const id = `x${extraSeq}`;
                setExtraSeq((value) => value + 1);
                setExtras((current) => [
                  ...current,
                  { id, label: "", amount: "" },
                ]);
              }}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-brand hover:text-brand-dark"
            >
              {text("shipments-new/ajouter-frais")}
            </button>
          </div>

          {extras.length > 0 && (
            <ul className="mt-3 space-y-2">
              {extras.map((line) => (
                <li
                  key={line.id}
                  className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]"
                >
                  <input
                    name={`extras-${line.id}-label`}
                    value={line.label}
                    onChange={(event) =>
                      setExtras((current) =>
                        current.map((item) =>
                          item.id === line.id
                            ? { ...item, label: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder={text("shipments-new/frais-libelle")}
                    aria-label={text("shipments-new/libelle-frais")}
                    className={inputClass}
                  />
                  <input
                    name={`extras-${line.id}-amount`}
                    value={line.amount}
                    onChange={(event) =>
                      setExtras((current) =>
                        current.map((item) =>
                          item.id === line.id
                            ? { ...item, amount: event.target.value }
                            : item,
                        ),
                      )
                    }
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={text("shipments-new/montant")}
                    aria-label={text("shipments-new/montant-frais")}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setExtras((current) =>
                        current.filter((item) => item.id !== line.id),
                      )
                    }
                    aria-label={text("shipments-new/retirer")}
                    className="h-10 rounded-lg border border-line px-3 text-xs text-muted transition hover:border-accent-red hover:text-accent-red"
                  >
                    {text("shipments-new/retirer")}
                  </button>
                  <input type="hidden" name="extras-order" value={line.id} />
                </li>
              ))}
            </ul>
          )}

          <p className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-sm">
            <span className="text-muted">
              {text("shipments-new/total-libelle")}
            </span>
            <span className="font-semibold text-brand-dark">
              {totalToCollect.toFixed(2)} {currency}
            </span>
          </p>
        </div>

        <div className="mt-4">
          <Label htmlFor="notes">{text("shipments-new/notes-internes")}</Label>
          <textarea
            id="notes"
            name="notes"
            rows={2}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </div>
      </section>

      <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-brand/25 bg-brand/5 p-3.5">
        <input
          type="checkbox"
          name="notifyClient"
          defaultChecked
          className="mt-0.5 size-4 rounded border-line accent-[var(--brand)]"
        />
        <span className="text-xs leading-relaxed">
          <span className="block text-sm font-medium">{text("shipments-new/prevenir-client")}</span>
          <span className="text-muted">{text("shipments-new/aide-email-suivi")}</span>
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={
            pending ||
            // Agent expéditeur : il en faut un de choisi, et sa fiche doit
            // porter un téléphone (l'API refuse un expéditeur sans coordonnées).
            // La saisie libre est contrôlée par les champs `required` et par le
            // serveur.
            (senderMode === "staff"
              ? !staff.find((member) => member.id === senderMemberId)?.phone
              : false)
          }
          className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : text("shipments-new/enregistrer-l-expedition")}
        </button>
        <span className="text-xs text-muted">
          {text("shipments-new/un-numero-de-suivi")} <code className="font-mono">MB-…</code>{" "}
          {text("shipments-new/est-genere-automatiquement")}
        </span>
      </div>
    </form>
  );
}
