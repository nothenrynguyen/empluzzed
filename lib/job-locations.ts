export const JOB_REGIONS = [
  ["us", "United States"],
  ["canada", "Canada"],
  ["uk", "United Kingdom"],
] as const;

export type JobRegion = (typeof JOB_REGIONS)[number][0];
type DetectedJobRegion = JobRegion | "europe" | "asia" | "australia_nz" | "latin_america" | "other_unknown";

export const JOB_METROS = [
  ["sf-bay-area", "SF Bay Area"],
  ["new-york-city", "New York City"],
  ["seattle", "Seattle"],
  ["boston", "Boston"],
  ["los-angeles", "Los Angeles / Orange County"],
  ["austin", "Austin"],
  ["chicago", "Chicago"],
  ["washington-dc", "Washington, DC"],
  ["dallas-fort-worth", "Dallas"],
  ["atlanta", "Atlanta"],
  ["denver-boulder", "Denver / Boulder"],
  ["raleigh-durham", "Raleigh–Durham"],
  ["toronto", "Toronto"],
  ["vancouver", "Vancouver"],
  ["london", "London"],
] as const;

export type JobMetro = (typeof JOB_METROS)[number][0];

const METRO_PATTERNS: ReadonlyArray<readonly [JobMetro, RegExp]> = [
  ["sf-bay-area", /\b(san francisco|south san francisco|oakland|berkeley|emeryville|san jose|santa clara|sunnyvale|mountain view|palo alto|redwood city|menlo park|cupertino|fremont|san mateo|foster city|pleasanton),?\s*(?:ca|california)?\b/i],
  ["new-york-city", /\b(new york(?: city)?|nyc|manhattan|brooklyn|queens|bronx|staten island),?\s*(?:ny|new york)?\b|\b(jersey city|newark|hoboken),?\s*(?:nj|new jersey)?\b/i],
  ["seattle", /\b(seattle|bellevue|redmond|kirkland|renton),?\s*(?:wa|washington)?\b/i],
  ["boston", /\b(boston|cambridge|somerville|waltham|needham|tewksbury|dedham),?\s*(?:ma|massachusetts)?\b/i],
  ["los-angeles", /\b(los angeles|long beach|burbank|santa monica|culver city|pasadena|el segundo|hawthorne|irvine|costa mesa|newport beach|anaheim|santa ana),?\s*(?:ca|california)?\b/i],
  ["austin", /\b(austin|round rock|bastrop),?\s*(?:tx|texas)?\b/i],
  ["chicago", /\b(chicago|evanston),?\s*(?:il|illinois)?\b/i],
  ["washington-dc", /\bwashington,?\s*(?:dc|d\.c\.|district of columbia)\b|\b(arlington|alexandria|mclean|reston|herndon|fairfax|falls church|tysons),?\s*(?:va|virginia)\b|\b(bethesda|rockville|silver spring),?\s*(?:md|maryland)\b/i],
  ["dallas-fort-worth", /\b(dallas|fort worth|plano|frisco|irving|richardson),?\s*(?:tx|texas)?\b/i],
  ["atlanta", /\b(atlanta|alpharetta|sandy springs),?\s*(?:ga|georgia)?\b/i],
  ["denver-boulder", /\b(denver|boulder|broomfield),?\s*(?:co|colorado)?\b|\baurora,?\s*(?:co|colorado)\b/i],
  ["raleigh-durham", /\b(raleigh|durham|cary|research triangle park),?\s*(?:nc|north carolina)?\b/i],
  ["toronto", /\b(toronto|mississauga|markham|brampton),?\s*(?:on|ontario)(?:,?\s*canada)?\b/i],
  ["vancouver", /\b(vancouver|burnaby|richmond),?\s*(?:bc|british columbia)(?:,?\s*canada)?\b/i],
  ["london", /\blondon,?\s*(?:united kingdom|england|uk)(?=\s*[,;]|$)/i],
];

const US_STATE_CODES = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
]);

const STATE_NAMES: Record<string, string> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
};

const CITY_NORMALIZATIONS: Array<[RegExp, string]> = [
  [/^in,\s*in$/i, "India"],
  [/^il,\s*il$/i, "Israel"],
  [/^chicago$/i, "Chicago, IL"],
  [/^dallas$/i, "Dallas, TX"],
  [/^austin(?:, texas)?$/i, "Austin, TX"],
  [/^seattle$/i, "Seattle, WA"],
  [/^(?:new york|nyc)$/i, "New York, NY"],
  [/^san francisco$/i, "San Francisco, CA"],
  [/^sf$/i, "San Francisco, CA"],
  [/^la$/i, "Los Angeles, CA"],
  [/^palo alto$/i, "Palo Alto, CA"],
  [/^mountain view$/i, "Mountain View, CA"],
  [/^toronto$/i, "Toronto, ON, Canada"],
  [/^montreal$/i, "Montreal, QC, Canada"],
  [/^vancouver$/i, "Vancouver, BC, Canada"],
  [/^(?:london|gb[- ]london)$/i, "London, United Kingdom"],
  // Bare city names employers use on their own boards. Only cities with one
  // likely meaning belong here; Manchester, Bristol or Dublin need a country.
  [/^pittsburgh$/i, "Pittsburgh, PA"],
  [/^philadelphia$/i, "Philadelphia, PA"],
  [/^houston$/i, "Houston, TX"],
  [/^san diego$/i, "San Diego, CA"],
  [/^indianapolis$/i, "Indianapolis, IN"],
  [/^cincinnati$/i, "Cincinnati, OH"],
  [/^los altos$/i, "Los Altos, CA"],
  [/^scotts valley$/i, "Scotts Valley, CA"],
  [/^oxnard$/i, "Oxnard, CA"],
  [/^west palm beach$/i, "West Palm Beach, FL"],
  [/^reston$/i, "Reston, VA"],
  [/^washington,? d\.?c\.?$/i, "Washington, DC"],
  [/^(?:sf |san francisco )?bay area$/i, "San Francisco Bay Area, CA"],
  [/^burnaby$/i, "Burnaby, BC, Canada"],
  [/^leeds$/i, "Leeds, United Kingdom"],
  [/^belfast$/i, "Belfast, United Kingdom"],
  [/^amsterdam$/i, "Amsterdam, Netherlands"],
  [/^auckland(?:, nz)?$/i, "Auckland, New Zealand"],
];

const REGION_PATTERNS: Array<[DetectedJobRegion, RegExp]> = [
  ["canada", /\b(canada|canadian|toronto|montreal|vancouver|ottawa|calgary|edmonton|quebec|ontario)\b/i],
  ["uk", /\b(united kingdom|uk|great britain|england|scotland|(?<!new south )wales|northern ireland)\b/i],
  ["europe", /\b(europe|germany|france|spain|italy|netherlands|switzerland|sweden|norway|denmark|finland|poland|portugal|belgium|austria|czechia|czech republic|romania|greece|amsterdam|berlin|paris|dublin|madrid|barcelona|munich|zurich|stockholm|oslo|copenhagen|helsinki|warsaw|lisbon|brussels|vienna|prague)\b|(?<!northern )\bireland\b/i],
  ["asia", /\b(india|singapore|china|shanghai|beijing|shenzhen|japan|south korea|korea|taiwan|hong kong|indonesia|malaysia|philippines|thailand|vietnam|israel|uae|united arab emirates|bangalore|bengaluru|hyderabad|mumbai|delhi|tokyo|seoul|tel aviv|dubai)\b/i],
  ["australia_nz", /\b(australia|australian|new zealand|auckland|wellington|sydney|melbourne|brisbane|perth)\b|\bNZ\b/i],
  ["latin_america", /\b(mexico|brazil|argentina|chile|colombia|peru|costa rica|panama|uruguay|guatemala|mexico city|sao paulo|rio de janeiro|buenos aires|bogota|santiago)\b/i],
];

export function normalizeJobLocation(location: string): string {
  const clean = location
    .replace(/^\d+\s+locations?/i, "")
    .replace(/^NYC(?=(?:Brooklyn|Queens|Bronx|Manhattan|Staten Island)\b)/i, "")
    .replace(/\bRemote in USA(?=[A-Z][a-z])/gi, "Remote, United States; ")
    .replace(/^LA(?=[A-Z][a-z])/, "Los Angeles, CA; ")
    .replace(/^SF(?=[A-Z][a-z])/, "San Francisco, CA; ")
    .replace(/\bCanada(?=[A-Z][a-z])/g, "Canada; ")
    .replace(/,\s*([A-Z]{2})\s*:\s*/g, ", $1; ")
    .replace(/,\s*([A-Z]{2})(?=[A-Z][a-z])/g, ", $1; ")
    .replace(/\s+/g, " ")
    .replace(/\s*-?\s+(?:HQ|Headquarters)$/i, "")
    .trim() || "Location not stated";
  for (const [pattern, replacement] of CITY_NORMALIZATIONS) {
    if (pattern.test(clean)) return replacement;
  }
  return clean
    .replace(/,\s*(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)$/i, (match, state: string) => {
      const entry = Object.entries(STATE_NAMES).find(([name]) => name.toLowerCase() === state.toLowerCase());
      return entry ? `, ${entry[1]}` : match;
    });
}

// Presentation only: keep source strings intact for eligibility, identity and filtering.
export function formatJobLocation(location: string): string {
  const titleCase = (city: string) => city === city.toUpperCase()
    ? city.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    : city;
  return location.split(/\s*[;|]\s*/).map((raw) => {
    let part = raw.trim().replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ");
    const coded = part.match(/^(US|CA)[-_]([A-Z]{2})[-_]([A-Za-z .'-]+)(?:[-_].*)?$/i);
    if (coded && (coded[1].toUpperCase() === "US" ? US_STATE_CODES.has(coded[2].toUpperCase()) : /^(AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)$/i.test(coded[2]))) {
      const mode = part.match(/\s*\((?:Hybrid|Remote)\)\s*$/i)?.[0] ?? "";
      return `${titleCase(coded[3].trim())}, ${coded[2].toUpperCase()}${coded[1].toUpperCase() === "CA" ? ", Canada" : ""}${mode}`;
    }
    const reversed = part.match(/^(?:US|USA|United States), ([A-Z]{2}), ([^,]+)$/i);
    if (reversed && US_STATE_CODES.has(reversed[1].toUpperCase())) {
      part = `${titleCase(reversed[2])}, ${reversed[1].toUpperCase()}`;
    }
    // Recognizable postal addresses may carry a ZIP and building description.
    const postal = part.match(/^([^,]+?)\s+([A-Z]{2}), \d{5}(?:-\d{4})?(?:,.*)?$/);
    if (postal && US_STATE_CODES.has(postal[2])) {
      const mode = part.match(/\s*\((?:Hybrid|Remote)\)\s*$/i)?.[0] ?? "";
      part = `${postal[1]}, ${postal[2]}${mode}`;
    }
    const remoteState = part.match(/^Remote \(([A-Z]{2}), Working at Home - ([A-Za-z ]+)\)$/i);
    if (remoteState && STATE_NAMES[remoteState[2]] === remoteState[1].toUpperCase()) {
      return `Remote (${remoteState[1].toUpperCase()})`;
    }
    if (/^San Jose$/i.test(part)) return "San Jose, CA";
    return normalizeJobLocation(part);
  }).filter(Boolean).join("; ");
}

export function classifyJobRegions(location: string): DetectedJobRegion[] {
  const regions = new Set<DetectedJobRegion>();
  // A country suffix cannot override a foreign city in the same location.
  // Separate locations may still legitimately span more than one country.
  for (const rawPart of location.split(/\s*[;|/]\s*/)) {
    const part = normalizeJobLocation(rawPart);
    // These US cities share names with overseas cities or Canadian places.
    // Require their state, rather than treating the city name alone as foreign.
    if (/^(?:paris,\s*TX|berlin,\s*(?:NJ|CT|NH|WI)|melbourne,\s*(?:FL|Florida)|vienna,\s*VA|dublin,\s*(?:OH|CA|GA)|vancouver,\s*WA|london,\s*(?:KY|OH)|ontario,\s*CA)(?:\s*,?\s*\d{5}(?:-\d{4})?)?(?:,?\s*(?:United States(?: of America)?|USA|US))?$/i.test(part)) {
      regions.add("us");
      continue;
    }
    // Employer location codes such as CA-QC-LONGUEUIL use CA as the
    // country, not California. Site/building suffixes can also resemble US states.
    if (/^CA[-_](?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)(?=[-_\s,]|$)/i.test(part)) {
      regions.add("canada");
      continue;
    }
    const foreign = REGION_PATTERNS.filter(([, pattern]) => pattern.test(part));
    for (const [region] of foreign) regions.add(region);
    // "London, Paris" is one opening offered in several cities.
    if (foreign.length > 0 && !regions.has("canada") && /(?:^|,\s*)london(?=\s*(?:,|$))(?!,\s*(?:ON|KY|OH|Ontario|Kentucky|Ohio)\b)/i.test(part)) regions.add("uk");
    if (foreign.length > 0) continue;
    if (/,\s*(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)\b/.test(part)) {
      regions.add("canada");
      continue;
    }
    // "US - Remote", "Remote (US)" and a bare "US" are uppercase country codes.
    const hasCountry = /(?:^|[\s,(-])US(?=$|[\s,)-])/.test(rawPart) || /\b(united states(?: of america)?|usa|u\.s\.|remote\s*(?:-|in)?\s*us)\b/i.test(rawPart);
    const hasState = (part.match(/\b[A-Z]{2}\b/g) ?? []).some((code) => US_STATE_CODES.has(code));
    const hasStateName = Object.keys(STATE_NAMES).some((name) => new RegExp(`(?:^|,\\s*)${name}(?=\\s*(?:,|\\d|$))`, "i").test(part));
    // "Wisconsin - Madison", "Remote - Arizona". Georgia is also a country.
    const hasDashedState = Object.keys(STATE_NAMES).some((name) => name !== "Georgia"
      && new RegExp(`^${name}\\s*-\\s|^remote\\s*-\\s*${name}$`, "i").test(part));
    const hasUsMetro = classifyJobMetros(part).some((metro) => !["toronto", "vancouver", "london"].includes(metro));
    if (hasCountry || hasState || hasStateName || hasDashedState || hasUsMetro) regions.add("us");
  }
  if (regions.size === 0) regions.add("other_unknown");
  return [...regions];
}

export function getSupportedJobRegions(location: string): JobRegion[] {
  return classifyJobRegions(location).filter((region): region is JobRegion => region === "us" || region === "canada" || region === "uk");
}

export function classifyJobMetros(location: string): JobMetro[] {
  const normalized = normalizeJobLocation(location);
  return METRO_PATTERNS.filter(([, pattern]) => pattern.test(normalized)).map(([metro]) => metro);
}

export function formatSnapshotAge(generatedAt: string, now = new Date()): string {
  const elapsed = now.getTime() - new Date(generatedAt).getTime();
  if (!Number.isFinite(elapsed) || elapsed < 60_000) return "0 minutes ago";
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
