"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useState, useTransition } from "react";
import { dialCode, getCountry, isSameParty } from "@mb/shared";
import { CountrySelect } from "@/components/country-select";
import { PhotoField } from "@/components/photo-field";
import { flag } from "@/lib/flag";
import { CURRENCY_OPTIONS, type Agency, type Courier, type Customer } from "@/lib/api";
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
 * Bloc expéditeur / destinataire.
 *
 * Deux modes explicites : choisir une fiche existante (recherche par nom ou
 * téléphone dans la liste chargée) ou saisir un nouveau client. En saisie
 * libre, les champs alimentent `sender[...]`/`recipient[...]` ; l'API crée la
 * fiche et renvoie ses identifiants.
 */
function PartyFields({
  kind,
  title,
  mode,
  onMode,
  customers,
  selectedId,
  onSelect,
  fullName,
  onFullName,
  phone,
  onPhone,
}: {
  kind: "sender" | "recipient";
  title: string;
  mode: "existing" | "new";
  onMode: (mode: "existing" | "new") => void;
  customers: Customer[];
  selectedId: string;
  onSelect: (id: string) => void;
  fullName: string;
  onFullName: (value: string) => void;
  phone: string;
  onPhone: (value: string) => void;
}) {
  const [search, setSearch] = useState("");

  const needle = search.trim().toLowerCase();
  const visible = needle
    ? customers.filter(
        (customer) =>
          customer.fullName.toLowerCase().includes(needle) ||
          customer.phone.replace(/\s/g, "").includes(needle.replace(/\s/g, "")),
      )
    : customers;

  const selected = customers.find((customer) => customer.id === selectedId);

  // Saisie libre : si le numéro tapé correspond déjà à une fiche, on le dit et
  // on propose de la choisir. Avant, l'API réutilisait cette fiche en silence,
  // et l'agent ne comprenait pas pourquoi deux parties « distinctes » à
  // l'écran se retrouvaient sur la même personne.
  const matching = customers.filter((customer) =>
    isSameParty({ phone }, { fullName: customer.fullName, phone: customer.phone }),
  );

  return (
    <div className="mt-4 rounded-lg border border-line/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
          {title}
        </h3>
        <div className="flex gap-1 rounded-lg bg-black/[0.04] p-0.5">
          {(
            [
              ["existing", "Fiche existante"],
              ["new", "Nouveau client"],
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

      {fullName.trim() !== "" && phone.trim() !== "" && matching.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
          <p>
            Ce numéro appartient déjà à{" "}
            <strong>{matching.map((c) => c.fullName).join(", ")}</strong>. La
            fiche sera réutilisée si le nom est identique, sinon une fiche
            distincte est créée pour ne pas mélanger deux clients.
          </p>
        </div>
      )}

      {mode === "existing" ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${kind}Search`}>Rechercher</Label>
            <input
              id={`${kind}Search`}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nom ou téléphone"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor={`${kind}Id`}>{title}</Label>
            <select
              id={`${kind}Id`}
              name={`${kind}Id`}
              value={selectedId}
              onChange={(event) => onSelect(event.target.value)}
              className={inputClass}
            >
              {visible.length === 0 && (
                <option value="">Aucune fiche trouvée</option>
              )}
              {visible.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.fullName} — {customer.phone}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`${kind}Email`}>
              E-mail du client (reçoit le message automatique)
            </Label>
            <input
              id={`${kind}Email`}
              name={`${kind}Email`}
              type="email"
              key={`${kind}-${selectedId}`}
              defaultValue={selected?.email ?? ""}
              placeholder="client@exemple.com"
              className={inputClass}
            />
            <p className="mt-1 text-[11px] text-muted">
              {selected?.email
                ? "Adresse déjà au dossier : modifiez-la pour l’envoyer ailleurs, elle sera enregistrée sur la fiche."
                : "Aucun e-mail au dossier : saisissez-le ici, il sera ajouté à la fiche client."}
            </p>
          </div>
          {selected && (selected.address || selected.city) && (
            <p className="text-[11px] text-muted sm:col-span-2">
              {[selected.address, selected.city].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${kind}FullName`}>Nom complet</Label>
            <input
              id={`${kind}FullName`}
              name={`${kind}FullName`}
              value={fullName}
              onChange={(event) => onFullName(event.target.value)}
              placeholder="Ex. Sarah Ilunga"
              className={inputClass}
              required
            />
          </div>
          <div>
            <Label htmlFor={`${kind}Phone`}>Téléphone</Label>
            <input
              id={`${kind}Phone`}
              name={`${kind}Phone`}
              type="tel"
              value={phone}
              onChange={(event) => onPhone(event.target.value)}
              placeholder="+242 06 000 00 00"
              className={inputClass}
              required
            />
          </div>
          <div>
            <Label htmlFor={`${kind}Email`}>E-mail (optionnel)</Label>
            <input
              id={`${kind}Email`}
              name={`${kind}Email`}
              type="email"
              placeholder="client@exemple.com"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor={`${kind}City`}>Ville (optionnel)</Label>
            <input
              id={`${kind}City`}
              name={`${kind}City`}
              placeholder="Brazzaville"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`${kind}Address`}>Adresse (optionnel)</Label>
            <input
              id={`${kind}Address`}
              name={`${kind}Address`}
              placeholder="Quartier, rue, numéro"
              className={inputClass}
            />
          </div>
          <p className="text-[11px] text-muted sm:col-span-2">
            Une fiche est créée automatiquement. Si le numéro existe déjà, la
            fiche existante est réutilisée et complétée (sans écraser ses
            informations).
          </p>
        </div>
      )}
    </div>
  );
}

export function ShipmentForm({
  customers,
  agencies,
  couriers,
  ownAgencyId = null,
}: {
  customers: Customer[];
  agencies: Agency[];
  couriers: Courier[];
  /** Agence de l'agent : bureau de départ proposé par défaut. */
  ownAgencyId?: string | null;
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

  // Chaque partie peut être une fiche existante ou une saisie libre. La saisie
  // libre est le cas courant au guichet : beaucoup de clients n'ont pas encore
  // de fiche, et l'API la crée (ou retrouve par téléphone) à l'enregistrement.
  const [senderMode, setSenderMode] = useState<"existing" | "new">(
    customers.length >= 2 ? "existing" : "new",
  );
  const [recipientMode, setRecipientMode] = useState<"existing" | "new">(
    customers.length >= 2 ? "existing" : "new",
  );
  const [senderId, setSenderId] = useState(customers[0]?.id ?? "");
  const [recipientId, setRecipientId] = useState(customers[1]?.id ?? "");
  const [senderName, setSenderName] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [price, setPrice] = useState("");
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
  const [quote, setQuote] = useState<RateQuote | null>(null);
  const [quoting, startQuote] = useTransition();

  const askQuote = () => {
    startQuote(async () => {
      const answer = await quoteShipment({
        fromCountry: originCountry,
        toCountry: destinationCountry,
        weightKg: Number(weight.replace(",", ".")) || 0,
        volumeM3: Number(volume.replace(",", ".")) || 0,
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
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {state.error}
        </div>
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">1. Parties</h2>
        <p className="mt-1 text-xs text-muted">
          Le nom, le téléphone, l&apos;e-mail et l&apos;adresse sont enregistrés
          sur la fiche client à l&apos;enregistrement du colis.
        </p>

        <PartyFields
          kind="sender"
          title={text("shipments-new/expediteur")}
          mode={senderMode}
          onMode={setSenderMode}
          customers={customers}
          selectedId={senderId}
          onSelect={setSenderId}
          fullName={senderName}
          onFullName={setSenderName}
          phone={senderPhone}
          onPhone={setSenderPhone}
        />

        <PartyFields
          kind="recipient"
          title="Destinataire"
          mode={recipientMode}
          onMode={setRecipientMode}
          customers={customers}
          selectedId={recipientId}
          onSelect={setRecipientId}
          fullName={recipientName}
          onFullName={setRecipientName}
          phone={recipientPhone}
          onPhone={setRecipientPhone}
        />

        <div className="mt-4 rounded-lg border border-line/70 bg-black/[0.015] p-3">
          <Label htmlFor="ownerEmail">
            E-mail du propriétaire du colis (reçoit le reçu)
          </Label>
          <input
            id="ownerEmail"
            name="ownerEmail"
            type="email"
            value={ownerEmail}
            onChange={(event) => setOwnerEmail(event.target.value)}
            placeholder="client@exemple.com"
            className={inputClass}
          />
          <p className="mt-1 text-[11px] text-muted">
            Le reçu de dépôt (PDF) part à cette adresse. Laissez vide pour
            utiliser l&apos;e-mail du destinataire, ou celui de
            l&apos;expéditeur s&apos;il est renseigné.
          </p>
        </div>

        {senderMode === "existing" &&
          recipientMode === "existing" &&
          senderId !== "" &&
          senderId === recipientId && (
            <p className="mt-2 text-xs text-rose-700">
              L&apos;expéditeur et le destinataire désignent la même fiche
              client : choisissez deux fiches différentes.
            </p>
          )}
        {(senderMode === "new" || recipientMode === "new") &&
          isSameParty(
            { fullName: senderName, phone: senderPhone },
            { fullName: recipientName, phone: recipientPhone },
          ) && (
            <p className="mt-2 text-xs text-rose-700">
              Même nom et même numéro : l&apos;expéditeur et le destinataire
              seraient la même personne. Si le numéro est partagé (famille,
              bureau), indiquez le nom de l&apos;autre personne.
            </p>
          )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">2. Trajet international</h2>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
              international
                ? "bg-sky-50 text-sky-700"
                : "bg-slate-100 text-slate-600"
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
            <Label htmlFor="destinationCountry">Pays d&apos;arrivée</Label>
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
            <Label htmlFor="destinationCity">
              Ville / dépôt d&apos;arrivée
            </Label>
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
            <Label htmlFor="originAgencyId">Agence de départ (votre service)</Label>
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
            <p className="mt-1 text-[11px] text-muted">
              Le colis est automatiquement rattaché à ce bureau : seuls les
              agents de ce service (et le bureau d&apos;arrivée) le voient.
            </p>
          </div>
          <div>
            <Label htmlFor="destinationAgencyId">
              Bureau de destination (obligatoire)
            </Label>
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
              <option value="">— Choisir le bureau d&apos;arrivée —</option>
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
            <Label htmlFor="itinerary">Bureaux de transit (facultatif)</Label>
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
            <p className="mt-1 text-[11px] text-muted">
              Maintenez Ctrl (Cmd) pour choisir plusieurs étapes, dans l&apos;ordre
              du trajet.
            </p>
          </div>
          <div>
            <Label htmlFor="transportMode">Mode de transport</Label>
            <select
              id="transportMode"
              name="transportMode"
              className={inputClass}
              defaultValue="SEA"
            >
              <option value="SEA">Maritime</option>
              <option value="AIR">{text("shipments-new/aerien")}</option>
              <option value="ROAD">Routier</option>
              <option value="RAIL">Ferroviaire</option>
            </select>
          </div>
          <div>
            <Label htmlFor="serviceLevel">Niveau de service</Label>
            <select
              id="serviceLevel"
              name="serviceLevel"
              className={inputClass}
              defaultValue="STANDARD"
            >
              <option value="STANDARD">Standard</option>
              <option value="EXPRESS">Express</option>
            </select>
          </div>
          <div>
            <Label htmlFor="supplier">Fournisseur</Label>
            <input
              id="supplier"
              name="supplier"
              placeholder="Atelier / usine d'achat"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="clientRef">{text("shipments-new/reference-client")}</Label>
            <input
              id="clientRef"
              name="clientRef"
              placeholder="N° de commande"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="volumeM3">Volume (m³)</Label>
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
              <option value="STANDARD">Standard</option>
              <option value="EXPRESS">Express</option>
              <option value="SAME_DAY">{text("shipments-new/jour-meme")}</option>
            </select>
          </div>
          <div>
            <Label htmlFor="courierId">Livreur (optionnel)</Label>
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
        <h2 className="text-sm font-semibold">3. Colis</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Label htmlFor="description">Contenu</Label>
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
            <Label htmlFor="weightKg">Poids (kg)</Label>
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
        <h2 className="text-sm font-semibold">4. Paiement</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="price">Prix</Label>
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
              {quoting ? "Calcul…" : "Prix de la grille"}
            </button>
            {estimate && (
              <button
                type="button"
                onClick={() => setPrice(estimate)}
                className="text-[11px] text-muted underline hover:text-brand-dark"
              >
                Utiliser {estimate} {estimateCurrency}
                {quote?.available && quote.leadTime ? ` · ${quote.leadTime}` : ""}
              </button>
            )}
            {quote?.available === false && (
              <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                {quote.reason}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="currency">Devise</Label>
            <select id="currency" name="currency" className={inputClass}>
              {CURRENCY_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="paymentStatus">Statut</Label>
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
            <Label htmlFor="paymentMethod">Moyen</Label>
            <select
              id="paymentMethod"
              name="paymentMethod"
              className={inputClass}
            >
              <option value="">—</option>
              <option value="CASH">{text("shipments-new/especes")}</option>
              <option value="MOBILE_MONEY">Mobile money</option>
              <option value="BANK_TRANSFER">Virement</option>
              <option value="CARD">Carte</option>
            </select>
          </div>
        </div>
        <div className="mt-4">
          <Label htmlFor="notes">Notes internes</Label>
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
          <span className="block text-sm font-medium">
            Prévenir le client à l&apos;enregistrement
          </span>
          <span className="text-muted">
            Un e-mail avec le numéro de suivi et le reçu PDF part au
            propriétaire du colis (ou au destinataire). SMS si activé.
          </span>
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={
            pending ||
            (senderMode === "existing" &&
              recipientMode === "existing" &&
              (!senderId || !recipientId || senderId === recipientId))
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
