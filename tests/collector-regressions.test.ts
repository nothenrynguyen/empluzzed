import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { classifyRoleTags } from "../lib/role-areas";

test("collector HTML parsing does not initialize the unused external network dispatcher", () => {
  const code = `import './lib/source-parsers.ts'; import './lib/listing-health.ts'; import './lib/microsoft-careers.ts'; import './lib/usajobs.ts';
    import {createRequire} from 'node:module'; const r=createRequire(import.meta.url);
    const loaded=Object.keys(r.cache).filter(x=>x.replaceAll('\\\\','/').includes('/node_modules/undici/'));
    if(loaded.length)throw new Error('Collector initialized external Undici');`;
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { cwd: process.cwd(), timeout: 30_000 });
});

test("specific AI and IT internships map to supported work without accepting generic AI titles", () => {
  const fixtures = [
    ["Summer IT AI Intern", "Support IT infrastructure and network security.", "it-support-network"],
    ["Intern, AI System Architecture Research Scientist", "Research AI memory architecture.", "data-science"],
    ["2027 Summer Intern, Generative AI based Imaging and Video R&D", "Develop generative AI algorithms for imaging.", "data-science"],
    ["AI/ML Intern - Summer 2027", "Build and train models.", "ai-ml-engineering"],
    ["AI Solutions Intern", "Business discovery, workflow analysis and requirements documentation.", "business-analyst"],
  ];
  for (const [title, rawText, tag] of fixtures) assert.ok(classifyRoleTags({title, rawText, category:"Internship"}).includes(tag as never), title);
  for (const title of ["AI Education Intern", "AI Recruiting Intern", "Social Media AI Intern", "AI Marketing Intern", "AI Intern", "Senior AI Research Scientist", "AI Sales Intern"]) {
    const tags=classifyRoleTags({title,category:"Internship",rawText:"Our company builds AI models and uses network security."});
    assert.ok(!tags.includes("ai-ml-engineering") && !tags.includes("data-science") && !tags.includes("it-support-network"), title);
  }
});

test("graduate research scientist titles require concrete ML development duties",()=>{
  const rawText="Build industry-leading recommendation system. Deliver end-to-end machine learning solutions and optimize algorithms. Minimum qualifications: completing a computer science degree.";
  assert.ok(classifyRoleTags({title:"(General Hire) Research Scientist Graduate (TikTok Recommendation) - 2027 Start",rawText,category:"New grad"}).includes("data-science"));
  for(const title of ["Research Scientist", "Senior Research Scientist Graduate", "Clinical Research Scientist Graduate", "Research Scientist Graduate - Marketing"])
    assert.ok(!classifyRoleTags({title,rawText,category:"New grad"}).includes("data-science"),title);
  assert.ok(!classifyRoleTags({title:"Research Scientist Graduate",rawText:"Our company uses machine learning for advertising.",category:"New grad"}).includes("data-science"));
});

test("role recovery tags supported titles that the core patterns miss", () => {
  const cases: Array<[string, string]> = [
    ["Cybersecur​ity Intern", "cybersecurity"],
    ["Cyber Intern", "cybersecurity"],
    ["IT Security Intern", "cybersecurity"],
    ["Cyber Defense Response Intern - Summer 2027", "cybersecurity"],
    ["Security Research Internship", "cybersecurity"],
    ["ML Research Intern", "ai-ml-engineering"],
    ["Artificial Intelligence/Machine Learning Co-op", "ai-ml-engineering"],
    ["Research Intern, Computer Vision and Deep Learning", "data-science"],
    ["2027 Summer Intern, SEAM, Embodied AI (PhD)", "ai-ml-engineering"],
    ["Autonomy Intern", "ai-ml-engineering"],
    ["2027 Spring Intern, Robotics Lab", "general-engineering"],
    ["Intern, IT", "it-support-network"],
    ["Technology Intern", "it-support-network"],
    ["Computing Undergraduate Student Intern", "software-engineering"],
    ["IS Internship - Web Applications", "software-engineering"],
    ["DevSecOps Intern", "cloud-infrastructure"],
    ["Data Analysis Internship - Summer 2027", "analytics"],
    ["BI/Data Warehousing Intern", "data-engineering"],
    ["Intern/Co-op - GIS (Summer 2027)", "analytics"],
    ["Technical Consulting Intern", "business-analyst"],
    ["Product Strategy Intern", "business-analyst"],
    ["Project Management Office Intern", "program-management"],
    ["Business Development Intern", "marketing-sales"],
    ["Intern, Sales GTM", "marketing-sales"],
    ["Sourcing Specialist (Starship)", "operations-supply-chain"],
    ["Material Planning Intern", "operations-supply-chain"],
    ["Investor Relations Intern (Summer 2027)", "finance"],
    ["HOUSTON - Construction Management, Internship", "civil-infrastructure"],
    ["ATLANTA - Surveying, Internship", "civil-infrastructure"],
    ["Avionics Intern (Winter 2027)", "hardware-electrical"],
    ["VLSI Logic Design Intern", "hardware-electrical"],
    ["Propulsion Test Intern (Summer 2027)", "systems-test"],
    ["Interaction Design Internship", "design"],
  ];
  for (const [title, tag] of cases) assert.ok(classifyRoleTags({ title, category: "Internship" }).includes(tag as never), `${title} -> ${tag}`);
  // A bare security title needs cyber evidence in the description.
  assert.deepEqual(classifyRoleTags({ title: "Security Intern", category: "Internship" }), []);
  assert.ok(classifyRoleTags({ title: "Security Intern", category: "Internship", rawText: "Monitor threats and support incident response." }).includes("cybersecurity"));
});

test("role recovery keeps out-of-scope and already-tagged titles unchanged", () => {
  for (const title of [
    "AI Intern", "Intern, Artificial Intelligence", "AI Transformation Intern", "AI Automation & Revenue Ops Intern",
    "Propulsion Technician (Raptor)", "Avionics Technician (Falcon & Dragon)", "Robotics Data Operator Intern",
    "Recruiter, Go-To-Market (Starlink)", "Business Development Representative - Join our Talent Pool", "Legal GTM Associate",
    "Government Security Personnel Analyst", "Data Privacy Intern (Summer 2027)", "Entry Level Laboratory Data Review",
    "Data Entry Intern", "Safety Reporting Intern", "Accounts Payable Specialist", "Senior Cyber Intern",
    "Technology Transfer Intern", "Seasonal Sales Associate (Part-Time)", "KIP Spring 2027 - Development Intern",
  ]) assert.deepEqual(classifyRoleTags({ title, category: "Internship" }), [], title);
  // Titles the core rules already tag keep exactly those tags.
  assert.deepEqual(classifyRoleTags({ title: "2027 Intern Product Support - Data Scientist", category: "Internship" }), ["data-science"]);
  assert.deepEqual(classifyRoleTags({ title: "Machine Learning Engineer Intern", category: "Internship" }), ["software-engineering", "ai-ml-engineering"]);
  // Engineering titles stay in Engineering instead of moving to Data or IT.
  assert.deepEqual(classifyRoleTags({ title: "Electrical (Air Data) Engineering Intern", category: "Internship" }), ["general-engineering"]);
  assert.deepEqual(classifyRoleTags({ title: "Engineering & Technology Co-op Opportunities", category: "Internship" }), ["general-engineering"]);
});
