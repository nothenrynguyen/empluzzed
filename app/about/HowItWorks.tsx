import { MethodologyStats } from "../MethodologyStats";

const steps = [
  {
    number: "01",
    title: "Find broadly",
    copy: "I bring together reviewed public job lists, federal postings, and employer career boards. Supported employer boards are also refreshed directly, so coverage does not depend on community lists alone.",
  },
  {
    number: "02",
    title: "Clean up duplicates",
    copy: "Application links are cleaned up and duplicates are merged where there is a strong match. Different employer requisition IDs stay separate. Direct employer links are preferred.",
  },
  {
    number: "03",
    title: "Keep relevant roles",
    copy: "The board focuses on internships and early-career software, data, engineering, product and technical program management, design, business, finance, IT, and related technical roles. Customer-facing solutions engineering is under Engineering, while help desk and technical support are under IT / Security. Legal, healthcare, education, and general science careers are outside its scope. For generic titles, I check for clearly conflicting required experience when employer details are available. Check each posting's requirements, since titles and descriptions can be ambiguous.",
  },
  {
    number: "04",
    title: "Filter obvious problems",
    copy: "Listings that explicitly appear unpaid, volunteer, fee-based, equity-only, or commission-only are filtered out. Supported locations are the United States, Canada, and United Kingdom. The board starts with U.S. roles selected; metro filters are optional.",
  },
  {
    number: "05",
    title: "Check the company",
    copy: "Employer-board records and reviewed company information help decide what appears. Held or blocked companies stay out across sources. These checks are not a personal review or endorsement of every employer.",
  },
  {
    number: "06",
    title: "Check freshness",
    copy: "Refreshes are scheduled hourly. Jobs that cannot be rechecked during a source outage stay out of current results. Previously saved jobs remain accessible with an availability note. Refreshing the snapshot does not renew their last verification time. Confirmed closures and eligibility exclusions follow the normal removal rules.",
  },
];

/** How listings are found, checked and refreshed. Lives on /about#how-it-works (formerly /methodology). */
export function HowItWorks() {
  return <section id="how-it-works" className="about-how" aria-labelledby="how-it-works-title">
    <div className="about-section-heading"><div><p className="eyebrow">How the board works</p><h2 id="how-it-works-title">Broad coverage. Clear rules.</h2><p className="about-section-lede">Here is how I decide what makes it onto the board.</p></div></div>
    <MethodologyStats />
    <div className="methodology-grid" role="list" aria-label="Listing methodology">
      {steps.map((step) => (
        <article className="methodology-card" role="listitem" key={step.number}>
          <span>{step.number}</span>
          <h3>{step.title}</h3>
          <p>{step.copy}</p>
        </article>
      ))}
    </div>
    <section className="limitations">
      <p className="eyebrow">Reality check</p>
      <h3>Is every listing perfect? lol no.</h3>
      <div>
        <p>I filter obvious junk and check employer records, but I do not personally review every job or company. Treat listings as leads, not endorsements.</p>
        <p>Jobs close, links break, and posting dates can be unclear. Check the employer&apos;s page for availability, pay, location, and eligibility.</p>
        <p>If something looks off, trust your gut. Research the employer and never pay to apply.</p>
      </div>
    </section>
  </section>;
}
