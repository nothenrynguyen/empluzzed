import { boardCalendarDay } from "@/lib/job-date-window";

// Monthly summaries cover meaningful changes, not routine job refreshes.
// `description` is the short summary shown on /updates (keep it to two desktop lines).
// `sections` hold the fuller notes shown on /updates/[month], written from the repo history.
// An entry dated ahead stays off the site until its month starts in Pacific time. The site is a static
// export, so it appears with the first build of that month (job refreshes rebuild it hourly).

export type UpdateSection = { heading: string; items: string[] };

export type MonthlyUpdate = {
  date: string; // YYYY-MM, also the URL slug
  label: string;
  title: string;
  description: string;
  intro: string;
  sections: UpdateSection[];
};

export const allUpdates: MonthlyUpdate[] = [
  {
    date: "2027-01",
    label: "January 2027",
    title: "More than twice the jobs",
    description: "The board more than doubled, from about 6,800 live jobs to about 15,000, at more than 2,000 companies. Both internships and early-career jobs passed 5,000.",
    intro: "We went into the new year with a much bigger board. We looked for the openings we were missing, then added them.",
    sections: [
      {
        heading: "A much bigger board",
        items: [
          "Live jobs are up from about 6,800 last month to about 15,000.",
          "Internships grew from about 3,900 to over 9,000, and early-career jobs from about 2,900 to over 5,000.",
          "The number of companies hiring on the board roughly doubled, from about 1,100 to more than 2,000.",
        ],
      },
      {
        heading: "Where the new jobs come from",
        items: [
          "We now read employer job boards on Oracle, SmartRecruiters and Workable, alongside Greenhouse, Lever and Ashby.",
          "An open daily file of Workday jobs adds internships and early-career roles at hundreds more employers.",
          "We reviewed hundreds more company career sites, so their jobs can be matched to the right employer.",
        ],
      },
      {
        heading: "Jobs we used to miss",
        items: [
          "Some companies' openings were being merged into a single listing. Each one now shows up separately.",
          "More job number formats, company name variations and location spellings are recognized, which brought back openings that were hidden.",
        ],
      },
      {
        heading: "Keeping it current",
        items: [
          "Workday jobs in the daily file can stay past 30 days while it still lists them, and they come off once two daily files in a row no longer do.",
        ],
      },
    ],
  },
  {
    date: "2026-12",
    label: "December 2026",
    title: "Clearer categories and more roles",
    description: "Added role and company pages, a Since last visit view, a one-click switch between boards and two Business tabs, folded four info pages into About and passed 10,000 live jobs.",
    intro: "December started with two goals: make it easier to find business roles, and stop good internships from slipping through role matching.",
    sections: [
      {
        heading: "Browsing by field",
        items: [
          "Business is now two tabs: Operations / Supply Chain and Marketing / Sales, so each list is shorter and more focused.",
          "Role shortcuts and filters were updated to match the new tabs.",
        ],
      },
      {
        heading: "Cards view",
        items: [
          "Cards is now a grid of job tiles you can scan at a glance: company mark, title, term or listed pay, location and date.",
          "Each tile has its own Save, LinkedIn and Apply buttons, plus a quick info toggle for company size and status.",
        ],
      },
      {
        heading: "Fewer clicks",
        items: [
          "Both job boards now have an Internships / Early Career switch, so you no longer go back Home to change boards.",
          "The switch is now a slider that swaps the listings in place. Your search and filters stay put, and the other board loads in the background so switching is instant.",
          "The board header is slimmer: New today and This week sit beside the board switch, and the hidden-companies link only appears once you hide a company.",
          "Saved jobs and the Applications tracker are gone. Almost nobody used them, so the board and top bar are simpler without them.",
          "When you come back, a Since last visit button shows how many roles joined the board since your last visit and marks them New. It is remembered in your browser only, with no account.",
          "The top bar now links straight to Internships, Early Career and About.",
          "How the board works, Data sources and Feedback are now short sections of one About page. Old links still work.",
          "Fixed several accessibility issues, including link contrast and keyboard access to the application tracker on phones.",
        ],
      },
      {
        heading: "Role and company pages",
        items: [
          "Popular roles, such as software engineering internships or finance new grad jobs, now have their own page with the newest openings and the companies hiring most. Find them under Roles in the footer.",
          "Every company with at least 10 open roles now has its own page listing its newest internships and early-career jobs, with Apply links to the employer.",
          "A new Companies page in the footer lists them all, so you can jump straight to the employers you care about.",
        ],
      },
      {
        heading: "More roles found",
        items: [
          "Role matching now recognizes AI, research, IT, security and consulting internships whose titles it used to miss.",
          "More listings are matched to a reviewed employer, so they can link straight to the company's own posting.",
          "The board passed 10,000 live jobs on December 21, after we started reading more employer job boards and fixed job numbers and locations that used to hide openings.",
        ],
      },
      {
        heading: "Behind the scenes",
        items: [
          "Jobs from large employer career systems now arrive through trusted feeds, which keeps them listed reliably instead of disappearing during site outages.",
          "Those listings stay on the board for up to 30 days from posting while the feed still shows them.",
        ],
      },
    ],
  },
  {
    date: "2026-11",
    label: "November 2026",
    title: "Find your field and fresh opportunities",
    description: "Added Design and clearer Product / Program browsing. Filters now stay set in your browser, with New today and New this week views based on when roles first joined Empluzzed.",
    intro: "November focused on finding the right roles faster, and on making the board easier to read on any screen.",
    sections: [
      {
        heading: "Find your field",
        items: [
          "Added a Design tab and clearer Product / Program browsing.",
          "Graduate machine-learning research roles and cybersecurity roles are now matched more reliably.",
        ],
      },
      {
        heading: "Fresh opportunities",
        items: [
          "New today and New this week views show roles by the Pacific date they first joined empluzzed.",
          "Your filters are remembered in this browser, so the board opens the way you left it.",
          "The hourly job feed is now labeled Live.",
        ],
      },
      {
        heading: "Easier to read",
        items: [
          "Dates have their own column, and list and card views explain them more clearly.",
          "Locations use one consistent format, and long company names wrap instead of overflowing.",
          "Pages share the same width, and the background animation carries across navigation.",
          "Better keyboard, screen reader and touch support across the job board.",
        ],
      },
      {
        heading: "Better links and coverage",
        items: [
          "More listings link to the exact posting on the employer's own career page.",
          "Postings that a career page marks as closed are removed.",
          "Recovered and expanded coverage from several reviewed employer boards.",
        ],
      },
    ],
  },
  {
    date: "2026-10",
    label: "October 2026",
    title: "More opportunities and a clearer experience",
    description: "Expanded student and new-grad coverage, added federal opportunities, and strengthened employer and listing checks. Introduced optional activity analytics, hourly job refreshes, and this updates page.",
    intro: "October was the month App Expo became empluzzed, with a big push on both coverage and listing quality.",
    sections: [
      {
        heading: "A new name",
        items: [
          "App Expo was renamed empluzzed.",
          "The full-time board is now called Early Career, which better describes what it holds.",
        ],
      },
      {
        heading: "More opportunities",
        items: [
          "Added federal opportunities from USAJOBS, checked against the current posting.",
          "Added Spring and Winter seasonal collections and a 2026 new-grad feed.",
          "Expanded non-software early-career roles, such as finance, consulting and engineering.",
          "Restored and expanded student coverage using current employer evidence.",
        ],
      },
      {
        heading: "Cleaner listings",
        items: [
          "Better detection of closed listings.",
          "Store-floor retail roles and other out-of-scope career families no longer appear.",
          "More employers are verified against their official career pages.",
        ],
      },
      {
        heading: "A clearer experience",
        items: [
          "Hide companies you are not interested in, saved in this browser.",
          "Fixed location filters for nationwide US, Canada and UK roles, and simplified US location labels.",
          "The homepage shows how many listings were screened, linked to an explanation on About.",
          "Job refreshes now run hourly.",
          "Optional activity analytics, which you can change in the footer.",
          "Launched this updates page.",
        ],
      },
    ],
  },
  {
    date: "2026-09",
    label: "September 2026",
    title: "Tools for your job search",
    description: "Added saved jobs and an application tracker with statuses, notes, and downloadable backups. Expanded early-career coverage and added metro-area filters and clearer source links.",
    intro: "September turned the board into a place to manage a job search, not just browse one.",
    sections: [
      {
        heading: "Save and track",
        items: [
          "Save jobs to come back to later, stored in your browser with no account needed.",
          "Give saved jobs an application status and filter by it.",
          "Saved jobs keep their details even after the listing leaves the board.",
          "An application tracker for roles from any source, with manual entries, notes and import from saved jobs.",
          "Download a private backup and preview changes before restoring it.",
        ],
      },
      {
        heading: "More coverage",
        items: [
          "Expanded curated sources and early-career coverage, including reviewed employer career sites.",
          "Better freshness checks and duplicate removal.",
          "New engineering filters and improved job discovery.",
        ],
      },
      {
        heading: "Easier browsing",
        items: [
          "Metro-area location filters.",
          "A data sources page that shows where listings come from, plus an always-free policy.",
          "Smoother browsing on phones.",
          "Redesigned landing pages, simpler navigation, and new About and Feedback pages.",
        ],
      },
    ],
  },
  {
    date: "2026-08",
    label: "August 2026",
    title: "The project begins",
    description: "Launched the first version of the job board that became empluzzed. Expanded the initial listings and added multi-select filters and prefiltered role views to make browsing easier.",
    intro: "The first version went live on August 11 as App Expo, a simple job aggregator. The rest of the month was about making it useful.",
    sections: [
      {
        heading: "Launch",
        items: [
          "Launched the job aggregator, then expanded it into a fuller job board the next day.",
          "Job sources update themselves every day.",
        ],
      },
      {
        heading: "Browsing",
        items: [
          "Multi-select filters, sized to fit their labels.",
          "Prefiltered views that jump straight to a role type.",
          "Switch between list and card layouts, with company logos on cards.",
          "Simpler job details, plus a small surprise when a search finds nothing.",
        ],
      },
      {
        heading: "Trust",
        items: [
          "Stale, untrusted and unsupported listings are filtered out.",
          "A methodology page explains how listings are collected and cleaned, with cleanup stats.",
        ],
      },
    ],
  },
];

/** Entries whose month has started in Pacific time, newest first. */
export function publishedUpdates(now: Date): MonthlyUpdate[] {
  const month = boardCalendarDay(now)?.slice(0, 7) ?? "";
  return allUpdates.filter((update) => update.date <= month);
}

export const updates = publishedUpdates(new Date());

export function findUpdate(date: string) {
  return updates.find((update) => update.date === date);
}
