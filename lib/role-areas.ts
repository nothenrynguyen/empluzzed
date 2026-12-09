import type { PublicJob } from "./jobs";
import { isProcessManufacturingRole } from "./process-manufacturing";

export type RoleFamily = "all" | "software" | "data" | "engineering" | "product" | "design" | "operations" | "marketing" | "finance-quant" | "it-security";

export type RoleTag =
  | "software-engineering"
  | "ai-ml-engineering"
  | "cloud-infrastructure"
  | "solutions-support"
  | "data-science"
  | "data-engineering"
  | "analytics"
  | "hardware-electrical"
  | "process-manufacturing"
  | "mechanical"
  | "civil-infrastructure"
  | "systems-test"
  | "materials-chemical"
  | "quality-reliability"
  | "product"
  | "technical-program"
  | "program-management"
  | "ux-research"
  | "visual-design"
  | "industrial-design"
  | "business-analyst"
  | "operations-supply-chain"
  | "marketing-sales"
  | "design"
  | "finance"
  | "quant"
  | "it-support-network"
  | "cybersecurity"
  | "general-engineering";

export type RoleSelection = { family: RoleFamily; specialty: RoleTag | null };

type RoleDefinition = { value: RoleTag; label: string; family: Exclude<RoleFamily, "all"> };
type RoleClassificationCandidate = Pick<PublicJob, "title" | "category"> & { rawText?: string };
type RoleCandidate = RoleClassificationCandidate & { roleTags?: readonly string[] };

export const ROLE_FAMILIES: Array<{ value: RoleFamily; label: string }> = [
  { value: "all", label: "All Roles" },
  { value: "software", label: "Software" },
  { value: "data", label: "Data" },
  { value: "engineering", label: "Engineering" },
  { value: "product", label: "Product / Program" },
  { value: "design", label: "Design" },
  { value: "operations", label: "Operations / Supply Chain" },
  { value: "marketing", label: "Marketing / Sales" },
  { value: "finance-quant", label: "Finance / Quant" },
  { value: "it-security", label: "IT / Security" },
];

export const ROLE_TAGS: RoleDefinition[] = [
  { value: "general-engineering", label: "General Engineering", family: "engineering" },
  { value: "software-engineering", label: "Software Engineering", family: "software" },
  { value: "ai-ml-engineering", label: "AI / ML Engineering", family: "software" },
  { value: "cloud-infrastructure", label: "Cloud / Infrastructure", family: "software" },
  { value: "solutions-support", label: "Solutions / Customer Engineering", family: "engineering" },
  { value: "data-science", label: "Data Science", family: "data" },
  { value: "data-engineering", label: "Data Engineering", family: "data" },
  { value: "analytics", label: "Analytics / BI", family: "data" },
  { value: "hardware-electrical", label: "Electrical / Hardware", family: "engineering" },
  { value: "process-manufacturing", label: "Process / Manufacturing", family: "engineering" },
  { value: "mechanical", label: "Mechanical", family: "engineering" },
  { value: "civil-infrastructure", label: "Civil / Infrastructure", family: "engineering" },
  { value: "systems-test", label: "Systems / Test", family: "engineering" },
  { value: "materials-chemical", label: "Materials / Chemical", family: "engineering" },
  { value: "quality-reliability", label: "Quality / Reliability", family: "engineering" },
  { value: "product", label: "Product Management", family: "product" },
  { value: "technical-program", label: "Technical Program Management", family: "product" },
  { value: "operations-supply-chain", label: "Operations / Supply Chain", family: "operations" },
  { value: "business-analyst", label: "Business Analysis / Strategy", family: "operations" },
  { value: "program-management", label: "Program / Project Management", family: "operations" },
  { value: "marketing-sales", label: "Marketing / Sales", family: "marketing" },
  { value: "design", label: "Product / UX / UI Design", family: "design" },
  { value: "ux-research", label: "UX Research", family: "design" },
  { value: "visual-design", label: "Graphic / Visual Design", family: "design" },
  { value: "industrial-design", label: "Industrial Design", family: "design" },
  { value: "finance", label: "Finance", family: "finance-quant" },
  { value: "quant", label: "Quant", family: "finance-quant" },
  { value: "it-support-network", label: "IT / Support / Networking", family: "it-security" },
  { value: "cybersecurity", label: "Cybersecurity", family: "it-security" },
];

const roleTagValues = new Set<RoleTag>(ROLE_TAGS.map((role) => role.value));
const roleFamilyValues = new Set<RoleFamily>(ROLE_FAMILIES.map((family) => family.value));
const roleDefinitionByTag = new Map(ROLE_TAGS.map((role) => [role.value, role]));

function isRoleFamily(value: string | null): value is RoleFamily {
  return value !== null && roleFamilyValues.has(value as RoleFamily);
}

export function isRoleTag(value: string | null): value is RoleTag {
  return value !== null && roleTagValues.has(value as RoleTag);
}

export function getRoleTagsForFamily(family: RoleFamily): RoleDefinition[] {
  return family === "all" ? [] : ROLE_TAGS.filter((role) => role.family === family);
}

// A family with a single specialty has nothing to narrow, so its specialty
// collapses into the family tab.
function withSpecialty(family: Exclude<RoleFamily, "all">, specialty: RoleTag): RoleSelection {
  return getRoleTagsForFamily(family).length > 1 ? { family, specialty } : { family, specialty: null };
}

export function getRoleSelection(roleParam: string | null, specialtyParam: string | null): RoleSelection {
  // Preserve inbound links to the former family and the former Business design filter.
  if (roleParam === "solutions-support") return { family: "engineering", specialty: "solutions-support" };
  if (roleParam === "business" && specialtyParam === "design") return { family: "design", specialty: null };
  // The former Business family (December 2026) split into Operations and Marketing.
  if (roleParam === "business") {
    const specialty = isRoleTag(specialtyParam) ? roleDefinitionByTag.get(specialtyParam)! : null;
    return specialty && (specialty.family === "operations" || specialty.family === "marketing")
      ? withSpecialty(specialty.family, specialty.value) : { family: "operations", specialty: null };
  }
  if (isRoleFamily(roleParam)) {
    if (!isRoleTag(specialtyParam)) return { family: roleParam, specialty: null };
    const specialty = roleDefinitionByTag.get(specialtyParam)!;
    return specialty.family === roleParam ? withSpecialty(roleParam, specialtyParam) : { family: roleParam, specialty: null };
  }
  if (isRoleTag(roleParam)) {
    const role = roleDefinitionByTag.get(roleParam)!;
    return withSpecialty(role.family, roleParam);
  }
  return { family: "all", specialty: null };
}

function isStoreRetailRole(title: string, rawText = ""): boolean {
  // Keep professional sales, retail analytics and retail software roles. These
  // explicit titles describe store-floor work rather than a career specialty.
  return /\b(?:seasonal|retail|store) sales associate\b|\bsales associate\b.*\b(?:part[- ]time|seasonal)\b|\b(?:retail|store) associate\b|\bcashier\b|\bseasonal operations associate\b/i.test(title)
    || (/\b(?:sales|operations) associate\b/i.test(title) && /\b(?:retail|store floor|store team|in-store)\b/i.test(rawText));
}

function excludedOperationsDomain(title: string): boolean {
  if (/\b(?:talent acquisition|talent operations?|recruiting|human resources?|people|legal|law|l&d|learning and development|learning & development|talent development|internship program (?:manager|management))\b/i.test(title)) return true;
  // Supply-chain and logistics work remain supported in clinical employers.
  return /\b(?:clinical|laboratory|lab)\b/i.test(title)
    && !/\bsupply chain\b|\bprocurement\b|\blogistics\b|\binventory\b|\bproduction planning\b|\bvendor management\b/i.test(title);
}

// Feeds sometimes embed zero-width or soft-hyphen characters inside words
// ("Cybersecur​ity"), which silently break every word-boundary rule.
const INVISIBLE_CHARACTERS = /[­​-‏⁠﻿]/g;
const stripInvisible = (value: string) => value.replace(INVISIBLE_CHARACTERS, "");

// Words that only mark a title as a student or new-grad posting. Removing them
// shows whether anything besides the AI subject remains in the title.
const EARLY_CAREER_FILLER = /\b(?:intern(?:ship)?s?|co-?ops?|student|undergraduate|graduate|grad|new|early|career|university|summer|fall|winter|spring|off-cycle|20\d\d|phd|ms|bs|masters?|bachelors?|program|position|opportunit(?:y|ies)|onsite|remote|hybrid)\b/g;
const AI_SUBJECT = /\b(?:ai|ml|machine learning|artificial intelligence|deep learning|computer vision|nlp|natural language processing|llms?|large language models?|generative ai|genai|agentic ai|agentic|reinforcement learning)\b/;
// AI titles about adopting, teaching, selling or governing AI are not technical roles.
const AI_NON_TECHNICAL = /\b(?:transformation|adoption|enablement|education|educator|training|trainer|tutor|annotat\w*|label(?:l)?ing|evaluat\w*|rater|policy|ethics|governance|legal|content|writ\w*|communications?|social media|marketing|sales|revenue|recruit\w*|talent|people|human resources|strategy|change management|literacy|operations|ops|automation|consult\w*)\b/;
const AI_TECHNICAL_FUNCTION = /\b(?:research(?:er)?|r&d|scientist|science|engineer(?:ing)?|developer|development|models?|modeling|algorithms?|perception|robotics?|autonomy|autonomous|systems?|infrastructure|platform|applied|labs?|inference|numerics|efficiency|benchmarks?)\b/;

type RecoveryContext = { title: string; text: string; rawText: string; explicitEarlyCareerTitle: boolean; unrelatedTechnicalTitle: boolean; softwareContext: boolean };

// Recovers supported roles that the core patterns miss because of word order
// ("Intern, IT"), a missing "engineer" ("ML Research Intern") or an
// unlisted function noun ("Sourcing Specialist"). Broad subject words only
// count in explicit intern, co-op or new-grad titles; everything else needs a
// specific function phrase. Store, HR, legal and senior roles are rejected
// before this runs. See docs/ROLE_CLASSIFICATION_RECOVERY_2026-12-04.md.
function addRecoveredFunctionTags(tags: Set<RoleTag>, job: RoleClassificationCandidate, context: RecoveryContext) {
  const { title, text, rawText, explicitEarlyCareerTitle: early, unrelatedTechnicalTitle, softwareContext } = context;
  // Hands-on trade, supervisory and recruiting titles stay outside recovery,
  // even when they name a technical subject ("Propulsion Technician").
  if (/\b(?:technicians?|operators?|assemblers?|machinists?|supervisors?|welders?|recruit\w*|talent (?:acquisition|partners?|pool|operations?|sourcer)|human resources|legal|paralegal)\b/.test(title)) return;
  const studentTechnicalTitle = early && !unrelatedTechnicalTitle;

  // Cybersecurity: qualified security phrases anywhere; a bare "Security
  // Intern" also needs description evidence, because it can mean physical security.
  const nonCyberSecurity = /\b(?:physical|personnel|loss prevention|guard|officer|social security|homeland)\b/.test(title);
  if (!nonCyberSecurity) {
    if (/\bcyber\w*\b|\binfosec\b|\bdevsecops\b|\b(?:it|cloud|network|enterprise|information|product|data|offensive|infrastructure|identity|endpoint|platform|ot) security\b|\bsecurity (?:research(?:er)?|engineering|analysis|architecture|compliance|automation|operations)\b|\bthreat (?:intelligence|detection|hunting|research)\b|\bdetection (?:and|&) response\b|\bincident response\b|\bvulnerabilit(?:y|ies)\b|\bgrc\b/.test(title)) tags.add("cybersecurity");
    else if (early && /\bsecurity\b/.test(title) && /\b(?:cyber|information security|network security|application security|vulnerabilit|threat|siem|incident response|penetration)/.test(rawText)) tags.add("cybersecurity");
  }

  // AI / ML titles without "engineer": the AI subject must stand alone or sit
  // beside a technical function, and never describe adopting or teaching AI.
  if (studentTechnicalTitle && AI_SUBJECT.test(title) && !AI_NON_TECHNICAL.test(title)) {
    const remainder = title.replace(EARLY_CAREER_FILLER, " ").replace(new RegExp(AI_SUBJECT.source, "g"), " ").replace(/\b(?:cs|computer science)\b/g, " ").replace(/[^a-z]+/g, "");
    // A bare "AI Intern" stays out: it is as often AI adoption work as model work.
    const specificMlSubject = /\b(?:ml|machine learning|deep learning|computer vision|nlp|natural language processing|llms?|large language models?|reinforcement learning)\b/.test(title);
    if ((remainder === "" && specificMlSubject) || AI_TECHNICAL_FUNCTION.test(title)) {
      tags.add("ai-ml-engineering");
      if (/\b(?:research(?:er)?|scientist|science)\b/.test(title)) tags.add("data-science");
    }
  }

  // Robotics and autonomy internships.
  if (studentTechnicalTitle && /\brobotics? process automation\b|\brpa\b/.test(title)) tags.add("software-engineering");
  else if (studentTechnicalTitle && /\b(?:autonomy|autonomous|self[- ]driving|automated driving|embodied)\b/.test(title)) tags.add("ai-ml-engineering");
  else if (studentTechnicalTitle && /\brobot(?:s|ic|ics)?\b/.test(title)) {
    tags.add(/\b(?:learning|ai|ml|perception|vision|manipulation|autonomy)\b/.test(title) ? "ai-ml-engineering" : "general-engineering");
  }

  // Student research roles with a named computing or ML subject. Plain
  // "Research Intern" still needs ML evidence from the description below.
  if (studentTechnicalTitle && /\bresearch\b/.test(title)) {
    if (/\b(?:vision|3d|multimodal|speech|language models?|foundation models?|frontier|benchmarks?|generative|perception|self[- ]driving|autonomous)\b/.test(title)) { tags.add("ai-ml-engineering"); tags.add("data-science"); }
    else if (/\b(?:computer science|computing|computational systems|systems|compilers?|graphics|hpc|high[- ]performance computing|algorithms?|quantum computing|networking|distributed)\b/.test(title)) tags.add("software-engineering");
  }
  if (early && /\bresearch (?:intern(?:ship)?|scientist intern|engineer intern)\b|\b(?:intern(?:ship)?|co-?op)\b.*\bresearch scientist\b/.test(title)
    && !/\b(?:clinical|laboratory|biolog|chemistry|education|recruiting|marketing|sales|policy|legal)\b/.test(title)
    && /\b(?:machine learning|deep learning|neural networks?|large language models?)\b/.test(rawText)) tags.add("data-science");

  // Technology, IT and computing internships, including inverted titles ("Intern, IT").
  if (studentTechnicalTitle && !/\b(?:transfer|policy|legal|law|education|medical|clinical)\b/.test(title)) {
    if (/\bIT\b/.test(job.title) || /\bIS (?:intern(?:ship)?|co-?op)\b/.test(job.title) || /\binformation (?:technology|systems)\b/.test(title)
      || (!/\bengineer(?:ing)?\b/.test(title) && /\b(?:technology|technologies|tech) (?:intern(?:ship)?|co-?op|program|analyst|summer|rotation)\b|\b(?:intern(?:ship)?|co-?op)\s*[,:\-–]\s*(?:emerging |enterprise |information |business )?technolog(?:y|ies)\b|\b(?:enterprise|emerging|business|information|global) technolog(?:y|ies)\b/.test(title))) tags.add("it-support-network");
    if (/\b(?:computer science|computing)\b|\bcs (?:intern(?:ship)?|co-?op)\b|\/cs\b/.test(title)) tags.add("software-engineering");
    if (/\bdata\b/.test(title) && !/\bengineer(?:ing)?\b/.test(title) && !/\bdata (?:entry|centers?|centres?|annotat\w*|label\w*|collect\w*|technician)\b|\bdatacenters?\b|\b(?:privacy|laborator(?:y|ies)|lab|clinical)\b/.test(title)) {
      tags.add(/\b(?:warehous\w*|pipelines?|engineer(?:ing)?|infra(?:structure)?|platform|architecture|integration|application development)\b/.test(title) ? "data-engineering" : "analytics");
    }
  }
  if (/\bmiddleware\b|\bweb applications?\b|\bapplication development\b/.test(title) && !tags.has("data-engineering")) tags.add("software-engineering");
  if (/\bdevsecops\b/.test(title)) tags.add("cloud-infrastructure");

  // Analytics and insights titles.
  if (/\bdata analysis\b|\bdata (?:and|&) insights?\b|\b(?:consumer|customer|market(?:ing)?|business) insights?\b|\bdata visuali[sz]ation\b|\breporting analyst\b|\bgis\b|\bgeographic information systems?\b|\bbi\/data\b/.test(text)) tags.add("analytics");

  // Business: consulting, strategy, project management, business development.
  if (/\b(?:technical|technology|it|business|strategy|management|associate|configuration|implementation|digital|solutions?|erp|sap|data|analytics|cloud) consult(?:ant|ing)\b|\bconsulting (?:intern(?:ship)?|associate|analyst|co-?op|program)\b/.test(title)) tags.add("business-analyst");
  if (/\b(?:business|commercial|growth|product|technology) strategy\b|\bstrategy (?:intern(?:ship)?|co-?op|associate|intelligence)\b/.test(title)) tags.add("business-analyst");
  if (early && !excludedOperationsDomain(title) && /\bproject (?:management|coordinator|coordination)\b|\bpmo\b/.test(title)) tags.add("program-management");
  if (/\bproduct internship\b/.test(title)) tags.add("product");
  if (!/\bengineer(?:ing)?\b/.test(title) && /\bbusiness development (?:intern(?:ship)?|representative|rep|associate|co-?op|coordinator|specialist)\b|\b(?:account|sales) development (?:representative|rep|intern(?:ship)?|specialist|associate)\b|\b(?:bdr|sdr)\b|\bgo[- ]to[- ]market\b|\bgtm\b|\b(?:intern(?:ship)?|co-?op)\s*[,:\-–]\s*(?:sales|marketing)\b|\bmedia buyer\b/.test(title)) tags.add("marketing-sales");

  // Operations and supply chain function nouns.
  if (!excludedOperationsDomain(title) && !/\bmedia buyer\b/.test(title)
    && /\bsourcing (?:specialist|analyst|intern(?:ship)?|associate|coordinator|co-?op)\b|\bstrategic sourcing\b|\bbuyer\b|\bpurchasing (?:specialist|agent|analyst|intern(?:ship)?|coordinator|co-?op)\b|\b(?:production|material|materials|demand|supply|capacity|inventory) plann(?:er|ing)\b/.test(title)) tags.add("operations-supply-chain");

  // Finance function nouns.
  if (/\binvestor relations\b|\binvestments\b|\baccounts? (?:payable|receivable) intern(?:ship)?\b|\brisk (?:and|&) compliance\b|\b(?:technology|operational|enterprise) risk\b|\bfinancial planning\b/.test(title)) tags.add("finance");

  // Civil and construction.
  if (/\bconstruction management\b|\bconstruction (?:project )?(?:intern(?:ship)?|co-?op|engineer(?:ing)?|estimat(?:ing|or))\b|\bsurvey(?:ing|ors?)\b|\b(?:land|site)(?:\s*\/\s*(?:land|site))? development\b|\btransportation (?:engineering|planning|design)\b|\bcivil (?:cad |design )?(?:designer|design|drafter|intern(?:ship)?|co-?op)\b|\bstormwater\b|\bwastewater\b|\bhighway\b|\broadway\b/.test(title)) tags.add("civil-infrastructure");
  else if (early && /\btransportation\b/.test(title) && /\b(?:civil|roadway|traffic|highway|transportation engineering)\b/.test(rawText)) tags.add("civil-infrastructure");

  // Hardware, mechanical and test titles that omit "engineer".
  if (/\bavionics\b|\bvlsi\b|\b(?:logic|circuit|analog|digital|asic|rtl|pcb|board|chip) design (?:intern(?:ship)?|co-?op)\b|\b(?:ams|analog mixed[- ]signal) (?:validation|verification|design)\b/.test(title)) tags.add("hardware-electrical");
  if (/\bpropulsion\b|\bturbomachinery\b/.test(title)) tags.add("mechanical");
  if (/\bstructural (?:analyst|analysis)\b/.test(title)) tags.add(/\b(?:bridge|building|facilities|rail|construction|infrastructure|civil)\b/.test(title) ? "civil-infrastructure" : "mechanical");
  if (!softwareContext && /\b(?:functional|silicon|post[- ]silicon|pre[- ]silicon|hardware|system|systems|product|propulsion|structures?|thermal|avionics|electrical|mechanical|flight|engine|vehicle) (?:validation|verification|test) (?:intern(?:ship)?|co-?op)\b/.test(title)) tags.add("systems-test");

  // UX design titles named for interaction or experience design.
  if (/\binteraction design(?:er)?\b|\b(?:user )?experience design(?:er)?\b/.test(title)) tags.add("design");
}

export function classifyRoleTags(job: RoleClassificationCandidate): RoleTag[] {
  job = { ...job, title: stripInvisible(job.title), category: stripInvisible(job.category ?? ""), rawText: job.rawText === undefined ? undefined : stripInvisible(job.rawText) };
  if (isStoreRetailRole(job.title, job.rawText)) return [];
  const title = job.title.toLowerCase();
  const text = `${job.title} ${job.category}`.toLowerCase();
  const rawText = job.rawText?.toLowerCase() ?? "";
  const explicitEarlyCareerTitle = /\b(?:intern(?:ship)?|co-?op|new (?:college )?grad(?:uate)?|early career|university grad(?:uate)?|entry[- ]level)\b/i.test(job.title);
  if (/\b(?:senior|sr\.?|staff|principal|director|head|lead)\b/i.test(job.title)) return [];
  if (/\bmanager\b/i.test(job.title) && !explicitEarlyCareerTitle && !/\b(?:product|technical program) manager\b/i.test(job.title)) return [];
  const tags = new Set<RoleTag>();
  // Functional titles that omit "engineer" still name a supported discipline.
  // Keep this title-specific, never treat a bare AI keyword as qualification.
  const unrelatedTechnicalTitle = /\b(?:sales|marketing|recruiting|education|clinical|legal|human resources)\b/.test(title);
  if (explicitEarlyCareerTitle && !unrelatedTechnicalTitle) {
    const compilerRole = /\bcompilers?\b/.test(title)
      && /\b(?:compiler(?:s)?(?: development| team)?|kernel)\s+(?:intern|co-?op)\b|\b(?:intern|co-?op)\b.{0,25}\bcompiler\b|\bcompilers? research and development intern\b/.test(title);
    if (compilerRole) {
      tags.add("software-engineering");
      if (/\b(?:ai|ml|deep learning|machine learning)\b/.test(title)) tags.add("ai-ml-engineering");
    }
    if (/\bllm inference\b.*\b(?:architecture|acceleration|optimization)\b|\brobot perception\b/.test(title)) {
      tags.add("software-engineering");
      tags.add("ai-ml-engineering");
    }
    if (/\bhbm (?:memory )?architecture\b/.test(title)) tags.add("hardware-electrical");
    if (/\bcorporate strategy\b/.test(title)) tags.add("business-analyst");
  }
  // A graduate research title can omit its ML specialty. Require concrete
  // model/system development duties as well as technical subject matter.
  if (/\bresearch scientist\s+(?:graduates?|intern)\b/.test(title)
    && /\b(?:machine learning|deep learning|neural networks?)\b/.test(rawText)
    && /\b(?:build|train|develop|optimize)\b.{0,100}\b(?:models?|algorithms?|recommendation systems?|machine learning (?:solutions?|systems?))\b/.test(rawText)
    && !/\b(?:clinical|laboratory|biolog|chemistry|education|recruiting|marketing|sales)\b/.test(title)) tags.add("data-science");
  // Specific early-career AI titles need functional context, not a bare AI
  // keyword that could describe marketing, recruiting or unrelated work.
  if (explicitEarlyCareerTitle && /\b(?:ai|ai\/ml|machine learning|deep learning|generative ai)\b/.test(title)
    && !/\b(?:education|recruiting|human resources|social media|sales|marketing)\b/.test(title)) {
    if (/\b(?:ai\/ml|machine learning|deep learning) intern\b/.test(title)
      || /\b(?:build|building|train|training|deploy|deploying|develop|developing)\b.{0,65}\b(?:ai models?|neural networks?|generative ai algorithms?)\b/.test(rawText)) tags.add("ai-ml-engineering");
    if (/\b(?:research scientist|computational design|imaging|video r&d)\b/.test(title)) tags.add("data-science");
    if (/\bit\b/.test(title) && /\b(?:it infrastructure|network security|enterprise applications|it systems)\b/.test(rawText)) tags.add("it-support-network");
    if (/\bai solutions? intern\b/.test(title) && /\b(?:business discovery|workflow analysis|requirements documentation)\b/.test(rawText)) tags.add("business-analyst");
  }
  const add = (tag: RoleTag, pattern: RegExp) => { if (pattern.test(text)) tags.add(tag); };
  const addTitle = (tag: RoleTag, pattern: RegExp) => { if (pattern.test(title)) tags.add(tag); };
  const softwareContext = /\bsoftware\b|\bcloud\b|\bsite reliability\b|\bsre\b|\btooling\b|\bdevops\b|\bplatform\b|\bota\b|\bqa\b|\btest automation\b/.test(text);
  const physicalQualityContext = /\b(?:supplier|manufacturing|production|process|product|hardware|device|component|semiconductor|silicon|wafer|materials?|mechanical|electrical|industrial|factory)\b|\bquality systems?\b|\bquality control\b|\bfailure analysis\b/.test(text)
    || /\b(?:medical device|medical technology|supplier quality|manufacturing quality|design quality|quality systems?|quality control|failure analysis|capa|gmp|iso 13485|fda)\b/.test(rawText);
  const customerFacingContext = /\b(?:customer-facing|client-facing|work(?:ing)? (?:directly )?with (?:our )?(?:customers|clients)|support(?:ing)? (?:our )?(?:customers|clients)|customer deployments?|client implementations?|pre[- ]sales|post[- ]sales|technical sales|field applications?)\b/.test(rawText);

  const internalPeopleRole = /\b(?:talent acquisition|talent operations?|recruiting|human resources?|people operations?)\b/.test(title);
  if (!internalPeopleRole) addTitle("solutions-support", /^\s*(?:(?:associate|junior) )?support engineer(?:ing)?\b|\b(?:product|software) support(?: \([^)]*\))?\s*(?:[-\u2013]\s*)?engineer(?:ing)?\b|\b(?:technical|application|cloud|platform) support engineer(?:ing)?\b|\bcustomer support engineer(?:ing)?\b|^\s*(?:(?:associate|junior) )?solutions? engineer(?:ing)?\b|\b(?:technical|customer) solutions? engineer(?:ing)?\b|^\s*(?:(?:associate|junior) )?implementation engineer(?:ing)?\b|\bcustomer engineer(?:ing)?\b|\bfield applications? engineer(?:ing)?\b|\bsales engineer(?:ing)?\b|\bdeployment engineer(?:ing)?\b|\bforward deployed (?:software |infrastructure |ai )?engineer(?:ing)?\b|\btechnical account manager\b/);
  if (!internalPeopleRole && /\bimplementation engineer(?:ing)?\b/.test(title) && customerFacingContext) tags.add("solutions-support");
  const contextualSolutionsTitle = /\bsolutions? engineer(?:ing)?\b/.test(title);
  if (!internalPeopleRole && contextualSolutionsTitle && customerFacingContext) tags.add("solutions-support");
  const genericApplicationsTitle = /^\s*(?:(?:associate|junior) )?applications? engineer(?:ing)?(?:\s+(?:i|1))?\b/.test(title);
  if (genericApplicationsTitle && customerFacingContext) tags.add("solutions-support");
  add("product", /\bproduct\s+(?:manager|management)\b|\bproduct (?:intern|owner)\b|\bassociate product manager\b|\bproduct\s*(?:&|and|\/)\s*program management\b|\bapm\b/);
  addTitle("technical-program", /\btechnical (?:project\s*[/&]\s*)?program (?:manager|management)\b/);
  if (!tags.has("technical-program") && !tags.has("product") && !excludedOperationsDomain(title)) addTitle("program-management", /\bprogram (?:manager|management)\b/);
  if (!/\b(?:customer experience|customer support|customer service)\b/.test(title)) add("quant", /\bquant(?:itative)?\b|\btrader\b|\btrading\b|\bsystematic\b|\balgorithmic trading\b/);
  add("data-science", /\bdata scien(?:ce|tist)\b|\bdecision scientist\b|\bmachine learning scientist\b|\b(?:ai|artificial intelligence|machine learning|deep learning) research(?:er)?\b|\bapplied scientist\b|\bstatistician\b/);
  add("data-engineering", /\bdata engineer(?:ing)?\b|\banalytics engineer(?:ing)?\b|\bdata platform engineer(?:ing)?\b|\bdata infrastructure\b/);
  add("analytics", /\bdata analyst\b|\banalyst\s*[,/:\u2013-]\s*data\b|\banalytics?\b|\bstrategy\s*(?:&|and)\s*analyt|\bbusiness intelligence\b|\bbi analyst\b/);
  add("business-analyst", /\bbusiness (?:systems? )?analyst\b|\bstrategy analyst\b|\bprocess analyst\b|\bprogram analyst\b|\bmanagement analyst\b|\bconsulting analyst\b|\bsupply chain analyst\b|\bprocurement analyst\b|\bcommercial analyst\b|\bproject analyst\b|\bbusiness development analyst\b|\bmanagement consulting\b|\bbusiness operations\b|\bstrategy and operations\b/);
  if (!excludedOperationsDomain(title)) {
    add("business-analyst", /\boperations analyst\b/);
    add("operations-supply-chain", /\boperations?\b|\bsupply chain\b|\bprocurement\b|\blogistics\b|\binventory\b|\bproduction planning\b|\bvendor management\b/);
  }
  add("marketing-sales", /\bmarketing\b|\bsales (?:intern|representative|development|operations|analyst|associate)\b|\baccount executive\b|\bcustomer success\b|\bcommunications? (?:intern|specialist|coordinator|associate)\b|\bpublic relations\b/);
  const uxResearchTitle = /\b(?:ux|user experience|user) research(?:er)?\b/.test(title);
  if (uxResearchTitle) tags.add("ux-research");
  const productDesignEngineering = /\bproduct design engineer(?:ing)?\b/.test(title);
  if (!uxResearchTitle && !productDesignEngineering) addTitle("design", /\b(?:ux|ui|user experience)\b|\bproduct design(?:er| internship)?\b/);
  addTitle("visual-design", /\b(?:graphic|visual|brand|communication) design(?:er)?\b/);
  addTitle("industrial-design", /\bindustrial design(?:er)?\b/);
  add("finance", /\bfinance\b|\bfinancial\b|\baccount(?:ant|ing)\b|\binvestment\b|\bbanking\b|\btreasury\b|\baudit(?:or|ing)?\b|\btax\b|\bcontroller\b|\bfp&a\b|\bprivate equity\b|\bwealth management\b|\basset management\b|\bcapital markets\b|\bactuari(?:al|y)\b|\bunderwrit(?:er|ing)\b|\bcredit (?:analyst|risk|services)\b|\bmarket risk\b|\brisk (?:analyst|management|advisory|intern)\b|\bloan review\b|\bvaluation\b|\bcommercial banking\b|\bcorporate banking\b/);

  if (isProcessManufacturingRole(job)) tags.add("process-manufacturing");
  if (!softwareContext) addTitle("materials-chemical", /\bchemical engineer(?:ing)?\b|\bmaterials? (?:engineer(?:ing)?|science|scientist|and process engineering|characterization)\b|\bpolymer\b|\bmetallurg(?:y|ical|ist)\b|\bchemistry\b|\bchemical process\b|\bthin[- ]films?\b|\b(?:cvd|pcvd|pvd)\b|\b(?:dry|wet) etch\b|\bcmp\b|\bmetrology\b|\bdeposition engineer(?:ing)?\b|\bbattery materials?\b|\belectrochem(?:istry|ical)\b/);
  if (!softwareContext && physicalQualityContext) add("quality-reliability", /\bquality engineer(?:ing)?\b|\breliability engineer(?:ing)?\b|\bfailure analysis\b|\bquality control\b|\bquality systems?\b|\bvalidation engineer(?:ing)?\b/);
  if (!/\b(?:technical )?program manager\b/.test(text)) add("hardware-electrical", /\bhardware (?:design |development |systems? |test |validation |verification |applications? )?engineer(?:ing)?\b|\bdevice engineer(?:ing)?\b|\belectrical engineer(?:ing)?\b|\belectronics engineer(?:ing)?\b|\bembedded systems? engineer(?:ing)?\b|\bfpga\b|\b(?:asic|rtl) (?:design|verification|validation|engineer(?:ing)?)\b|\bsilicon (?:design|validation|verification|engineer(?:ing)?)\b|\b(?:pre|post)[ -]?silicon\b|\bsemiconductor (?:design|test|process|product|engineer(?:ing)?)\b|\b(?:analog|mixed[ -]?signal|digital|logic|circuit|board|pcb|chip) design engineer(?:ing)?\b|\bdesign verification engineer(?:ing)?\b|\bsignal integrity engineer(?:ing)?\b|\bpower electronics engineer(?:ing)?\b|\brf engineer(?:ing)?\b|\brobotics hardware\b/);
  const structuralTitle = /\bstructural engineer(?:ing)?\b/.test(title);
  const civilStructuralContext = structuralTitle && /\b(?:bridge|building|facilities|rail|construction|infrastructure|civil|industrial)\b/.test(title);
  add("mechanical", /\bmechanical(?: [a-z&/-]+){0,3} engineer(?:ing)?\b|\bmechatronics?\b|\bthermal engineer(?:ing)?\b|\bpropulsion engineer(?:ing)?\b|\baerodynamics?\b/);
  if (structuralTitle && !civilStructuralContext) tags.add("mechanical");
  add("civil-infrastructure", /\bcivil engineer(?:ing)?\b|\btransportation engineer(?:ing)?\b|\bgeotechnical\b|\bwater resources?\b|\bconstruction engineer(?:ing)?\b|\binfrastructure design\b/);
  if (civilStructuralContext) tags.add("civil-infrastructure");
  if (!softwareContext) add("systems-test", /\bsystems? engineer(?:ing)?\b|\bintegration (?:and|&) test\b|\bintegration engineer(?:ing)?\b|\btest engineer(?:ing)?\b|\bverification engineer(?:ing)?\b|\bvalidation engineer(?:ing)?\b/);

  add("cybersecurity", /\bsecurity (?:engineer|analyst|specialist)\b|\bcyber (?:engineer|capabilities)\b|\bapplications? security\b|\bcyber ?security\b|\binformation security\b|\bsecurity operations\b|\bsoc analyst\b|\bred team\b|\bpenetration test(?:er|ing)?\b|\bapplication security\b/);
  add("it-support-network", /\binformation technology\b|\bit (?:support|systems?|infrastructure|operations?|applications?|database|service|technician|specialist|analyst|intern|co-?op|developer|engineer)\b|\bhelp desk\b|\bservice desk\b|\bdesktop support\b|\btechnical support\b|\btechnology support\b|\b(?:software|application|cloud|platform) support\b|\bproduct support(?:\s*(?:&|and)\s*operations)?\s+(?:specialist|analyst|technician|associate)\b|\bsystems? (?:administrator|support|technician)\b|\binfrastructure (?:analyst|administrator)\b|\bdatabase administrator\b|\bnetwork(?:ing)? (?:strategy|planning|software|switch|observation|automation|security|engineering|engineer|operations|administrator|technician|analyst|infrastructure|systems?|support)\b|\bnoc (?:analyst|engineer|technician)\b/);

  add("ai-ml-engineering", /\bmachine learning engineer(?:ing)?\b|\bml engineer(?:ing)?\b|\bai(?:\/ml)?\b.*\bengineer(?:ing)?\b|\bllm\b.*\bengineer\b|\bcomputer vision engineer\b|\bnlp engineer\b|\bmlops\b/);
  add("cloud-infrastructure", /\bdevops\b|\bsite reliability\b|\bsre\b|\bcloud engineer\b|\bcloud validation engineer\b|\binfrastructure engineer\b|\bplatform engineer\b/);
  add("software-engineering", /\bsoftware\b|\bdeveloper\b|\bdevelopment engineer\b|\bfront[ -]?end\b|\bback[ -]?end\b|\bfull[ -]?stack\b|\bweb engineer\b|\bmobile engineer\b|\bios engineer\b|\bandroid engineer\b|\bfirmware\b|\bembedded software\b|\bmachine learning engineer\b|\bml engineer\b|\bai(?:\/ml)?\b.*\bengineer(?:ing)?\b|\bllm\b.*\bengineer\b|\bcomputer vision engineer\b|\bqa engineer\b|\bquality assurance\b|\btest automation\b|\btester\b|\bprogrammer\b|\bforward deployed (?:ai |infrastructure )?engineer\b/);

  // Recovery only fills gaps: titles the core patterns already tag keep their tags.
  if (tags.size === 0) addRecoveredFunctionTags(tags, job, { title, text, rawText, explicitEarlyCareerTitle, unrelatedTechnicalTitle, softwareContext });

  // A clear engineering title can remain useful without inventing a specialty.
  if (tags.size === 0 && /\bengineer(?:ing)?\b/.test(title)) tags.add("general-engineering");
  return ROLE_TAGS.map((role) => role.value).filter((tag) => tags.has(tag));
}

type CachedRoleTags = { title: string; category: string | undefined; rawText: string | undefined; roleTags: readonly string[] | undefined; tags: readonly RoleTag[] };
const roleTagCache = new WeakMap<RoleCandidate, CachedRoleTags>();

/**
 * Role tags for a job. The board asks for these thousands of times per render (filters, specialty
 * chips, counts), so results are remembered per job object and reused while its fields are unchanged.
 * Each call returns its own array, so ingestion code can store or change it safely.
 */
export function getJobRoleTags(job: RoleCandidate): RoleTag[] {
  const cached = roleTagCache.get(job);
  if (cached && cached.title === job.title && cached.category === job.category && cached.rawText === job.rawText && cached.roleTags === job.roleTags) return [...cached.tags];
  const tags = computeJobRoleTags(job);
  roleTagCache.set(job, { title: job.title, category: job.category, rawText: job.rawText, roleTags: job.roleTags, tags: [...tags] });
  return tags;
}

function computeJobRoleTags(job: RoleCandidate): RoleTag[] {
  if (isStoreRetailRole(job.title, job.rawText)) return [];
  // Re-evaluate changed design/support rules for snapshots created before this taxonomy.
  // Contextual customer-engineering evidence may exist only in ingestion descriptions.
  const current = classifyRoleTags(job);
  const stored = (job.roleTags ?? []).filter((tag): tag is RoleTag => {
    if (!isRoleTag(tag) || tag === "design" || tag === "program-management") return false;
    if (tag === "solutions-support" && !current.includes(tag)) {
      return !job.rawText && /\b(?:solutions?|applications?) engineer(?:ing)?\b/i.test(job.title)
        && !/\b(?:talent acquisition|talent operations?|recruiting|human resources?|people operations?)\b/i.test(job.title);
    }
    return true;
  });
  const tags = new Set([...stored, ...current]);
  // Old snapshots and last-known-good rows must obey the same scope boundary.
  if (excludedOperationsDomain(job.title)) tags.delete("operations-supply-chain");
  if (/\b(?:software|analytics?)\b/i.test(job.title)) tags.delete("materials-chemical");
  if (/\bsoftware\b/i.test(job.title)) tags.delete("quality-reliability");
  return ROLE_TAGS.map((role) => role.value).filter((tag) => tags.has(tag));
}

export function matchesRoleSelection(job: RoleCandidate, selection: RoleSelection): boolean {
  const tags = getJobRoleTags(job);
  if (selection.family === "all") return tags.length > 0;
  if (selection.specialty) return tags.includes(selection.specialty);
  return tags.some((tag) => roleDefinitionByTag.get(tag)?.family === selection.family);
}

// Legacy exports keep historical insight snapshots and old inbound links readable.
export type RoleArea = "all" | "software" | "data-science" | "product" | "hardware" | "process-manufacturing" | "quant" | "finance" | "business-analyst" | "it-network";
export const ROLE_AREAS: Array<{ value: RoleArea; label: string }> = [
  { value: "all", label: "All Roles" }, { value: "software", label: "Software" }, { value: "data-science", label: "Data" },
  { value: "product", label: "Product" }, { value: "hardware", label: "Hardware" }, { value: "process-manufacturing", label: "Process / Manufacturing" },
  { value: "quant", label: "Quant" }, { value: "finance", label: "Finance" }, { value: "business-analyst", label: "Business Analyst" }, { value: "it-network", label: "IT / Security" },
];

export function classifyRoleArea(job: Pick<PublicJob, "title" | "category">): Exclude<RoleArea, "all"> | null {
  const tags = classifyRoleTags(job);
  if (tags.includes("product")) return "product";
  if (tags.includes("quant")) return "quant";
  if (tags.some((tag) => tag === "data-science" || tag === "data-engineering" || tag === "analytics")) return "data-science";
  if (tags.includes("business-analyst")) return "business-analyst";
  if (tags.includes("finance")) return "finance";
  if (tags.includes("process-manufacturing")) return "process-manufacturing";
  if (tags.includes("hardware-electrical")) return "hardware";
  if (tags.some((tag) => tag === "it-support-network" || tag === "cybersecurity")) return "it-network";
  if (tags.some((tag) => tag === "software-engineering" || tag === "ai-ml-engineering" || tag === "cloud-infrastructure")) return "software";
  return null;
}
