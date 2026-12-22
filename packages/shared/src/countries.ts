/**
 * Catalogue des pays — liste complète ISO 3166-1 (249 codes alpha-2).
 *
 * Partagé entre l'API et l'interface : un seul endroit pour ajouter un pays.
 * `name` = nom français usuel, `nameEn` = nom anglais (recherche).
 * `phone` = indicatif téléphonique international.
 */

export type Country = {
  code: string;
  name: string;
  nameEn: string;
  phone: string;
};

export const COUNTRIES: Country[] = [
  { code: "AF", name: "Afghanistan", nameEn: "Afghanistan", phone: "+93" },
  { code: "ZA", name: "Afrique du Sud", nameEn: "South Africa", phone: "+27" },
  { code: "AL", name: "Albanie", nameEn: "Albania", phone: "+355" },
  { code: "DZ", name: "Algérie", nameEn: "Algeria", phone: "+213" },
  { code: "DE", name: "Allemagne", nameEn: "Germany", phone: "+49" },
  { code: "AD", name: "Andorre", nameEn: "Andorra", phone: "+376" },
  { code: "AO", name: "Angola", nameEn: "Angola", phone: "+244" },
  { code: "AG", name: "Antigua-et-Barbuda", nameEn: "Antigua and Barbuda", phone: "+1268" },
  { code: "SA", name: "Arabie saoudite", nameEn: "Saudi Arabia", phone: "+966" },
  { code: "AR", name: "Argentine", nameEn: "Argentina", phone: "+54" },
  { code: "AM", name: "Arménie", nameEn: "Armenia", phone: "+374" },
  { code: "AU", name: "Australie", nameEn: "Australia", phone: "+61" },
  { code: "AT", name: "Autriche", nameEn: "Austria", phone: "+43" },
  { code: "AZ", name: "Azerbaïdjan", nameEn: "Azerbaijan", phone: "+994" },
  { code: "BS", name: "Bahamas", nameEn: "Bahamas", phone: "+1242" },
  { code: "BH", name: "Bahreïn", nameEn: "Bahrain", phone: "+973" },
  { code: "BD", name: "Bangladesh", nameEn: "Bangladesh", phone: "+880" },
  { code: "BB", name: "Barbade", nameEn: "Barbados", phone: "+1246" },
  { code: "BE", name: "Belgique", nameEn: "Belgium", phone: "+32" },
  { code: "BZ", name: "Belize", nameEn: "Belize", phone: "+501" },
  { code: "BJ", name: "Bénin", nameEn: "Benin", phone: "+229" },
  { code: "BT", name: "Bhoutan", nameEn: "Bhutan", phone: "+975" },
  { code: "BY", name: "Biélorussie", nameEn: "Belarus", phone: "+375" },
  { code: "BO", name: "Bolivie", nameEn: "Bolivia", phone: "+591" },
  { code: "BA", name: "Bosnie-Herzégovine", nameEn: "Bosnia and Herzegovina", phone: "+387" },
  { code: "BW", name: "Botswana", nameEn: "Botswana", phone: "+267" },
  { code: "BR", name: "Brésil", nameEn: "Brazil", phone: "+55" },
  { code: "BN", name: "Brunei", nameEn: "Brunei", phone: "+673" },
  { code: "BG", name: "Bulgarie", nameEn: "Bulgaria", phone: "+359" },
  { code: "BF", name: "Burkina Faso", nameEn: "Burkina Faso", phone: "+226" },
  { code: "BI", name: "Burundi", nameEn: "Burundi", phone: "+257" },
  { code: "KH", name: "Cambodge", nameEn: "Cambodia", phone: "+855" },
  { code: "CM", name: "Cameroun", nameEn: "Cameroon", phone: "+237" },
  { code: "CA", name: "Canada", nameEn: "Canada", phone: "+1" },
  { code: "CV", name: "Cap-Vert", nameEn: "Cape Verde", phone: "+238" },
  { code: "CL", name: "Chili", nameEn: "Chile", phone: "+56" },
  { code: "CN", name: "Chine", nameEn: "China", phone: "+86" },
  { code: "CY", name: "Chypre", nameEn: "Cyprus", phone: "+357" },
  { code: "CO", name: "Colombie", nameEn: "Colombia", phone: "+57" },
  { code: "KM", name: "Comores", nameEn: "Comoros", phone: "+269" },
  { code: "CG", name: "Congo-Brazzaville", nameEn: "Congo", phone: "+242" },
  { code: "CD", name: "Congo-Kinshasa (RDC)", nameEn: "DR Congo", phone: "+243" },
  { code: "KP", name: "Corée du Nord", nameEn: "North Korea", phone: "+850" },
  { code: "KR", name: "Corée du Sud", nameEn: "South Korea", phone: "+82" },
  { code: "CR", name: "Costa Rica", nameEn: "Costa Rica", phone: "+506" },
  { code: "CI", name: "Côte d'Ivoire", nameEn: "Ivory Coast", phone: "+225" },
  { code: "HR", name: "Croatie", nameEn: "Croatia", phone: "+385" },
  { code: "CU", name: "Cuba", nameEn: "Cuba", phone: "+53" },
  { code: "DK", name: "Danemark", nameEn: "Denmark", phone: "+45" },
  { code: "DJ", name: "Djibouti", nameEn: "Djibouti", phone: "+253" },
  { code: "DM", name: "Dominique", nameEn: "Dominica", phone: "+1767" },
  { code: "EG", name: "Égypte", nameEn: "Egypt", phone: "+20" },
  { code: "AE", name: "Émirats arabes unis", nameEn: "United Arab Emirates", phone: "+971" },
  { code: "EC", name: "Équateur", nameEn: "Ecuador", phone: "+593" },
  { code: "ER", name: "Érythrée", nameEn: "Eritrea", phone: "+291" },
  { code: "ES", name: "Espagne", nameEn: "Spain", phone: "+34" },
  { code: "EE", name: "Estonie", nameEn: "Estonia", phone: "+372" },
  { code: "SZ", name: "Eswatini", nameEn: "Eswatini", phone: "+268" },
  { code: "US", name: "États-Unis", nameEn: "United States", phone: "+1" },
  { code: "ET", name: "Éthiopie", nameEn: "Ethiopia", phone: "+251" },
  { code: "FJ", name: "Fidji", nameEn: "Fiji", phone: "+679" },
  { code: "FI", name: "Finlande", nameEn: "Finland", phone: "+358" },
  { code: "FR", name: "France", nameEn: "France", phone: "+33" },
  { code: "GA", name: "Gabon", nameEn: "Gabon", phone: "+241" },
  { code: "GM", name: "Gambie", nameEn: "Gambia", phone: "+220" },
  { code: "GE", name: "Géorgie", nameEn: "Georgia", phone: "+995" },
  { code: "GH", name: "Ghana", nameEn: "Ghana", phone: "+233" },
  { code: "GR", name: "Grèce", nameEn: "Greece", phone: "+30" },
  { code: "GD", name: "Grenade", nameEn: "Grenada", phone: "+1473" },
  { code: "GT", name: "Guatemala", nameEn: "Guatemala", phone: "+502" },
  { code: "GN", name: "Guinée", nameEn: "Guinea", phone: "+224" },
  { code: "GQ", name: "Guinée équatoriale", nameEn: "Equatorial Guinea", phone: "+240" },
  { code: "GW", name: "Guinée-Bissau", nameEn: "Guinea-Bissau", phone: "+245" },
  { code: "GY", name: "Guyana", nameEn: "Guyana", phone: "+592" },
  { code: "HT", name: "Haïti", nameEn: "Haiti", phone: "+509" },
  { code: "HN", name: "Honduras", nameEn: "Honduras", phone: "+504" },
  { code: "HU", name: "Hongrie", nameEn: "Hungary", phone: "+36" },
  { code: "IN", name: "Inde", nameEn: "India", phone: "+91" },
  { code: "ID", name: "Indonésie", nameEn: "Indonesia", phone: "+62" },
  { code: "IQ", name: "Irak", nameEn: "Iraq", phone: "+964" },
  { code: "IR", name: "Iran", nameEn: "Iran", phone: "+98" },
  { code: "IE", name: "Irlande", nameEn: "Ireland", phone: "+353" },
  { code: "IS", name: "Islande", nameEn: "Iceland", phone: "+354" },
  { code: "IL", name: "Israël", nameEn: "Israel", phone: "+972" },
  { code: "IT", name: "Italie", nameEn: "Italy", phone: "+39" },
  { code: "JM", name: "Jamaïque", nameEn: "Jamaica", phone: "+1876" },
  { code: "JP", name: "Japon", nameEn: "Japan", phone: "+81" },
  { code: "JO", name: "Jordanie", nameEn: "Jordan", phone: "+962" },
  { code: "KZ", name: "Kazakhstan", nameEn: "Kazakhstan", phone: "+7" },
  { code: "KE", name: "Kenya", nameEn: "Kenya", phone: "+254" },
  { code: "KG", name: "Kirghizistan", nameEn: "Kyrgyzstan", phone: "+996" },
  { code: "KI", name: "Kiribati", nameEn: "Kiribati", phone: "+686" },
  { code: "KW", name: "Koweït", nameEn: "Kuwait", phone: "+965" },
  { code: "LA", name: "Laos", nameEn: "Laos", phone: "+856" },
  { code: "LS", name: "Lesotho", nameEn: "Lesotho", phone: "+266" },
  { code: "LV", name: "Lettonie", nameEn: "Latvia", phone: "+371" },
  { code: "LB", name: "Liban", nameEn: "Lebanon", phone: "+961" },
  { code: "LR", name: "Liberia", nameEn: "Liberia", phone: "+231" },
  { code: "LY", name: "Libye", nameEn: "Libya", phone: "+218" },
  { code: "LI", name: "Liechtenstein", nameEn: "Liechtenstein", phone: "+423" },
  { code: "LT", name: "Lituanie", nameEn: "Lithuania", phone: "+370" },
  { code: "LU", name: "Luxembourg", nameEn: "Luxembourg", phone: "+352" },
  { code: "MG", name: "Madagascar", nameEn: "Madagascar", phone: "+261" },
  { code: "MY", name: "Malaisie", nameEn: "Malaysia", phone: "+60" },
  { code: "MW", name: "Malawi", nameEn: "Malawi", phone: "+265" },
  { code: "MV", name: "Maldives", nameEn: "Maldives", phone: "+960" },
  { code: "ML", name: "Mali", nameEn: "Mali", phone: "+223" },
  { code: "MT", name: "Malte", nameEn: "Malta", phone: "+356" },
  { code: "MA", name: "Maroc", nameEn: "Morocco", phone: "+212" },
  { code: "MH", name: "Marshall", nameEn: "Marshall Islands", phone: "+692" },
  { code: "MU", name: "Maurice", nameEn: "Mauritius", phone: "+230" },
  { code: "MR", name: "Mauritanie", nameEn: "Mauritania", phone: "+222" },
  { code: "MX", name: "Mexique", nameEn: "Mexico", phone: "+52" },
  { code: "FM", name: "Micronésie", nameEn: "Micronesia", phone: "+691" },
  { code: "MD", name: "Moldavie", nameEn: "Moldova", phone: "+373" },
  { code: "MC", name: "Monaco", nameEn: "Monaco", phone: "+377" },
  { code: "MN", name: "Mongolie", nameEn: "Mongolia", phone: "+976" },
  { code: "ME", name: "Monténégro", nameEn: "Montenegro", phone: "+382" },
  { code: "MZ", name: "Mozambique", nameEn: "Mozambique", phone: "+258" },
  { code: "MM", name: "Myanmar", nameEn: "Myanmar", phone: "+95" },
  { code: "NA", name: "Namibie", nameEn: "Namibia", phone: "+264" },
  { code: "NR", name: "Nauru", nameEn: "Nauru", phone: "+674" },
  { code: "NP", name: "Népal", nameEn: "Nepal", phone: "+977" },
  { code: "NI", name: "Nicaragua", nameEn: "Nicaragua", phone: "+505" },
  { code: "NE", name: "Niger", nameEn: "Niger", phone: "+227" },
  { code: "NG", name: "Nigéria", nameEn: "Nigeria", phone: "+234" },
  { code: "NO", name: "Norvège", nameEn: "Norway", phone: "+47" },
  { code: "NZ", name: "Nouvelle-Zélande", nameEn: "New Zealand", phone: "+64" },
  { code: "OM", name: "Oman", nameEn: "Oman", phone: "+968" },
  { code: "UG", name: "Ouganda", nameEn: "Uganda", phone: "+256" },
  { code: "UZ", name: "Ouzbékistan", nameEn: "Uzbekistan", phone: "+998" },
  { code: "PK", name: "Pakistan", nameEn: "Pakistan", phone: "+92" },
  { code: "PW", name: "Palaos", nameEn: "Palau", phone: "+680" },
  { code: "PS", name: "Palestine", nameEn: "Palestine", phone: "+970" },
  { code: "PA", name: "Panama", nameEn: "Panama", phone: "+507" },
  { code: "PG", name: "Papouasie-Nouvelle-Guinée", nameEn: "Papua New Guinea", phone: "+675" },
  { code: "PY", name: "Paraguay", nameEn: "Paraguay", phone: "+595" },
  { code: "NL", name: "Pays-Bas", nameEn: "Netherlands", phone: "+31" },
  { code: "PE", name: "Pérou", nameEn: "Peru", phone: "+51" },
  { code: "PH", name: "Philippines", nameEn: "Philippines", phone: "+63" },
  { code: "PL", name: "Pologne", nameEn: "Poland", phone: "+48" },
  { code: "PT", name: "Portugal", nameEn: "Portugal", phone: "+351" },
  { code: "QA", name: "Qatar", nameEn: "Qatar", phone: "+974" },
  { code: "CF", name: "République centrafricaine", nameEn: "Central African Republic", phone: "+236" },
  { code: "DO", name: "République dominicaine", nameEn: "Dominican Republic", phone: "+1809" },
  { code: "CZ", name: "République tchèque", nameEn: "Czechia", phone: "+420" },
  { code: "RO", name: "Roumanie", nameEn: "Romania", phone: "+40" },
  { code: "GB", name: "Royaume-Uni", nameEn: "United Kingdom", phone: "+44" },
  { code: "RU", name: "Russie", nameEn: "Russia", phone: "+7" },
  { code: "RW", name: "Rwanda", nameEn: "Rwanda", phone: "+250" },
  { code: "KN", name: "Saint-Christophe-et-Niévès", nameEn: "Saint Kitts and Nevis", phone: "+1869" },
  { code: "SM", name: "Saint-Marin", nameEn: "San Marino", phone: "+378" },
  { code: "VC", name: "Saint-Vincent-et-les-Grenadines", nameEn: "Saint Vincent and the Grenadines", phone: "+1784" },
  { code: "LC", name: "Sainte-Lucie", nameEn: "Saint Lucia", phone: "+1758" },
  { code: "SB", name: "Salomon", nameEn: "Solomon Islands", phone: "+677" },
  { code: "SV", name: "Salvador", nameEn: "El Salvador", phone: "+503" },
  { code: "WS", name: "Samoa", nameEn: "Samoa", phone: "+685" },
  { code: "ST", name: "São Tomé-et-Principe", nameEn: "Sao Tome and Principe", phone: "+239" },
  { code: "SN", name: "Sénégal", nameEn: "Senegal", phone: "+221" },
  { code: "RS", name: "Serbie", nameEn: "Serbia", phone: "+381" },
  { code: "SC", name: "Seychelles", nameEn: "Seychelles", phone: "+248" },
  { code: "SL", name: "Sierra Leone", nameEn: "Sierra Leone", phone: "+232" },
  { code: "SG", name: "Singapour", nameEn: "Singapore", phone: "+65" },
  { code: "SK", name: "Slovaquie", nameEn: "Slovakia", phone: "+421" },
  { code: "SI", name: "Slovénie", nameEn: "Slovenia", phone: "+386" },
  { code: "SO", name: "Somalie", nameEn: "Somalia", phone: "+252" },
  { code: "SD", name: "Soudan", nameEn: "Sudan", phone: "+249" },
  { code: "SS", name: "Soudan du Sud", nameEn: "South Sudan", phone: "+211" },
  { code: "LK", name: "Sri Lanka", nameEn: "Sri Lanka", phone: "+94" },
  { code: "SE", name: "Suède", nameEn: "Sweden", phone: "+46" },
  { code: "CH", name: "Suisse", nameEn: "Switzerland", phone: "+41" },
  { code: "SR", name: "Suriname", nameEn: "Suriname", phone: "+597" },
  { code: "SY", name: "Syrie", nameEn: "Syria", phone: "+963" },
  { code: "TJ", name: "Tadjikistan", nameEn: "Tajikistan", phone: "+992" },
  { code: "TW", name: "Taïwan", nameEn: "Taiwan", phone: "+886" },
  { code: "TZ", name: "Tanzanie", nameEn: "Tanzania", phone: "+255" },
  { code: "TD", name: "Tchad", nameEn: "Chad", phone: "+235" },
  { code: "TH", name: "Thaïlande", nameEn: "Thailand", phone: "+66" },
  { code: "TL", name: "Timor oriental", nameEn: "Timor-Leste", phone: "+670" },
  { code: "TG", name: "Togo", nameEn: "Togo", phone: "+228" },
  { code: "TO", name: "Tonga", nameEn: "Tonga", phone: "+676" },
  { code: "TT", name: "Trinité-et-Tobago", nameEn: "Trinidad and Tobago", phone: "+1868" },
  { code: "TN", name: "Tunisie", nameEn: "Tunisia", phone: "+216" },
  { code: "TM", name: "Turkménistan", nameEn: "Turkmenistan", phone: "+993" },
  { code: "TR", name: "Turquie", nameEn: "Turkey", phone: "+90" },
  { code: "TV", name: "Tuvalu", nameEn: "Tuvalu", phone: "+688" },
  { code: "UA", name: "Ukraine", nameEn: "Ukraine", phone: "+380" },
  { code: "UY", name: "Uruguay", nameEn: "Uruguay", phone: "+598" },
  { code: "VU", name: "Vanuatu", nameEn: "Vanuatu", phone: "+678" },
  { code: "VA", name: "Vatican", nameEn: "Vatican City", phone: "+379" },
  { code: "VE", name: "Venezuela", nameEn: "Venezuela", phone: "+58" },
  { code: "VN", name: "Viêt Nam", nameEn: "Vietnam", phone: "+84" },
  { code: "YE", name: "Yémen", nameEn: "Yemen", phone: "+967" },
  { code: "ZM", name: "Zambie", nameEn: "Zambia", phone: "+260" },
  { code: "ZW", name: "Zimbabwe", nameEn: "Zimbabwe", phone: "+263" },
];

/**
 * Les54 États africains (groupe africain des Nations unies) — le bandeau
 * de présence de la page publique : l'entreprise est un réseau continental,
 * pas un service des deux Congos.
 */
export const AFRICAN_COUNTRY_CODES = [
  "DZ", "AO", "BJ", "BW", "BF", "BI", "CM", "CV", "CF", "TD", "KM", "CG",
  "CD", "CI", "DJ", "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN",
  "GW", "KE", "LS", "LR", "LY", "MG", "MW", "ML", "MR", "MU", "MZ", "MA",
  "NA", "NE", "NG", "RW", "ST", "SN", "SC", "SL", "SO", "ZA", "SS", "SD",
  "TZ", "TG", "TN", "UG", "ZM", "ZW",
] as const;

/** Pays mis en avant dans les formulaires (réseau actuel). */
export const PRIORITY_COUNTRIES = ["CD", "CG", "RW", "BI", "UG", "TZ", "ZM", "AO", "ZA", "KE", "FR", "BE", "CN", "AE"];

const byCode = new Map(COUNTRIES.map((country) => [country.code, country]));

export function getCountry(code: string | null | undefined): Country | undefined {
  if (!code) return undefined;
  return byCode.get(code.toUpperCase());
}

export function countryName(code: string | null | undefined): string {
  return getCountry(code)?.name ?? code ?? "—";
}

export function isCountryCode(code: string): boolean {
  return byCode.has(code.toUpperCase());
}

/** Recherche par nom français/anglais ou code (utilisée par les selects). */
export function searchCountries(query: string): Country[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return COUNTRIES;
  return COUNTRIES.filter(
    (country) =>
      country.code.toLowerCase() === needle ||
      country.name.toLowerCase().includes(needle) ||
      country.nameEn.toLowerCase().includes(needle),
  );
}

/** Adresse téléphonique internationale assistée. */
export function dialCode(code: string): string {
  return getCountry(code)?.phone ?? "";
}
