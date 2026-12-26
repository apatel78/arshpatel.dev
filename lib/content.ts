// All project text lives here. The site and the stadium game both read it.

export interface ProjectLink {
  label: string
  href: string
}

export interface CaseStudy {
  problem: string
  role: string
  decisions: { title: string; body: string }[]
  result: string
}

export interface Project {
  slug: string
  name: string
  kind: string
  dates: string
  summary: string
  stack: string[]
  links: ProjectLink[]
  image?: { src: string; alt: string; width: number; height: number }
  caseStudy?: CaseStudy
}

export const profile = {
  name: "Arsh Patel",
  title: "Software Engineer",
  siteUrl: "https://www.arshpatel.dev",
  description: "Arsh Patel is a software engineer working in C++ and full-stack web development.",
  github: "https://github.com/apatel78",
  linkedin: "https://www.linkedin.com/in/arsh-patel1/",
  resume: "/Resume_ArshPatel.pdf",
  bio: [
    "I'm Arsh, a software engineer who works in C++ and across the full stack. I spent more than three years at ZF building safety-critical vehicle communication software, along with the web tools and test automation engineers used to ship it.",
    "Lately I've been building Lumaurel, a self-hosted personal finance app in Rust and React, and contributing new games to FlexspotFF, an open source fantasy football site.",
  ],
}

export const featuredProjects: Project[] = [
  {
    slug: "lumaurel",
    name: "Lumaurel",
    kind: "Personal project",
    dates: "Dec 2026 - Present",
    summary:
      "A self-hosted finance app that brings bank, card, loan and investment accounts together, built in Rust and React.",
    stack: ["Rust", "Axum", "React", "TypeScript", "PostgreSQL", "AWS Lambda", "Docker"],
    links: [{ label: "Code", href: "https://github.com/apatel78/Lumaurel" }],
    image: {
      src: "/projects/lumaurel.png",
      alt: "Lumaurel's overview page with sample data: net worth, spending, investments and upcoming bills",
      width: 2880,
      height: 1800,
    },
    caseStudy: {
      problem:
        "Seeing all your money in one place usually means handing a company your full financial history. I wanted that view with the data stored somewhere I control, at close to no cost.",
      role: "I designed and built all of it: the Rust server, the React app, the database and the AWS deployment.",
      decisions: [
        {
          title: "One program, three places to run",
          body: "The same Rust binary runs on a laptop, in Docker and on AWS Lambda. Lambda only runs when it's needed, so one person's use should fit in the free tier. An optional switch turns the app off if the AWS bill passes a limit.",
        },
        {
          title: "No passwords, and bank access is encrypted",
          body: "Sign-in uses passkeys only, and registration closes after the first one. Bank credentials are encrypted with AES-256-GCM and tied to their purpose, so a stored value can't be reused somewhere else. The app can read accounts but can't move money.",
        },
        {
          title: "Counting each account once",
          body: "The same account can arrive from two data providers. Lumaurel links the copies, counts the one you had first and fills its gaps from the other, so balances and transactions aren't doubled.",
        },
        {
          title: "Returns that ignore deposits",
          body: "Adding money to an account isn't a gain. Returns use the Modified Dietz method, which weighs each deposit by how long it was invested, so the number shows what the market did.",
        },
      ],
      result:
        "It syncs daily, installs on a phone like an app and starts locally with one command. Integration tests cover the server, using stand-ins for the bank providers.",
    },
  },
  {
    slug: "flexspotff",
    name: "FlexspotFF",
    kind: "Open source contributor",
    dates: "Aug 2024 - Present",
    summary:
      "I contribute season-long games to an open source fantasy football site, including a parlay game with same-game pricing.",
    stack: ["TypeScript", "React", "Remix", "PostgreSQL", "Prisma", "Vitest", "Cypress"],
    links: [
      { label: "Site", href: "https://www.flexspotff.com/" },
      { label: "Code", href: "https://github.com/chrisparsons83/flexspotff" },
      {
        label: "My pull requests",
        href: "https://github.com/chrisparsons83/flexspotff/pulls?q=is%3Apr+author%3Aapatel78",
      },
    ],
    caseStudy: {
      problem:
        "FlexspotFF is a fantasy football community site created and run by Chris Parsons. Alongside its leagues, it runs games that members enter every week of the season, and I wanted to add new ones.",
      role: "I'm a contributor. I designed and built three games on the existing site, working through pull requests and code review with the maintainer.",
      decisions: [
        {
          title: "Locks Challenge",
          body: "Members pick NFL games against the spread each week. I also added the automatic import of point spreads, which had been entered by hand.",
        },
        {
          title: "DFS Survivor",
          body: "Members set a ten-player lineup every week and can use each player only once all season. I wrote a Cypress end-to-end suite of more than 1,200 lines for it.",
        },
        {
          title: "Parlay Challenge",
          body: "Members build parlays from spreads, totals, moneylines and player props. Bets from the same game are related, so multiplying their odds pays too much. I priced them with a Gaussian copula, a way to estimate the chance that related bets all win.",
        },
        {
          title: "Testing against a real postseason",
          body: "I recorded games from a past NFL postseason and replay them in tests, so scoring is checked against real results before members see it.",
        },
      ],
      result: "All three games are merged into the site, with season standings and admin tools for running each week.",
    },
  },
  {
    slug: "zf",
    name: "Vehicle communication software at ZF",
    kind: "Work",
    dates: "2021 - 2026",
    summary:
      "Real-time C++ for safety-critical vehicle software, plus the web platform and test automation engineers used to ship it.",
    stack: ["C++", "Python", "React", "Node.js", "GraphQL", "PostgreSQL", "AWS", "Kubernetes"],
    links: [{ label: "Resume", href: "/Resume_ArshPatel.pdf" }],
    caseStudy: {
      problem:
        "Software modules in a vehicle constantly trade data, some of it every millisecond. If a message arrives late, damaged or not at all, the software has to notice and respond safely.",
      role: "I owned the core communication codebase as a software engineer, after two co-op terms on the test and release tools. Details here are kept general because the work is proprietary.",
      decisions: [
        {
          title: "Never trust a message",
          body: "Checksums catch damaged data, sequence counters catch missing or repeated messages, and timeouts catch data that has gone stale. Channels ran on cycles from 1 to 500 ms.",
        },
        {
          title: "One platform for repetitive work",
          body: "I built a full-stack platform that reads source and customer files, turns them into structured data and generates configuration and code. It saves 5,000 engineering hours a year across two teams.",
        },
        {
          title: "Testing without hardware",
          body: "As a co-op, I built a pipeline that ran virtual versions of the vehicle's control units overnight for new Git commits. It cut debugging cycles by 50%.",
        },
        {
          title: "Tests that write themselves",
          body: "I built a test automation framework that generates tests automatically. It was used to eliminate regression defects across 9 engineering teams.",
        },
      ],
      result:
        "Alongside those savings, automated release workflows cut software release timelines by 20%, and a code review tool cut preparation time by 50%.",
    },
  },
]

export const otherProjects: Project[] = [
  {
    slug: "strong-workout-tracker",
    name: "Strong Workout Tracker",
    kind: "Personal project",
    dates: "2026",
    summary: "A daily pipeline that pulls my workouts from the Strong app and publishes my latest and best sets.",
    stack: ["Python", "GitHub Actions", "pytest"],
    links: [{ label: "Code", href: "https://github.com/apatel78/Strong-Workout-Tracking" }],
  },
  {
    slug: "sleeper-roster-tracker",
    name: "Sleeper Roster Tracker",
    kind: "Personal project",
    dates: "2025",
    summary: "Shows how each player on a Sleeper fantasy football roster was acquired.",
    stack: ["Next.js", "TypeScript", "Vercel"],
    links: [
      { label: "Site", href: "https://dynastyrostertracker-apatel78s-projects.vercel.app/" },
      { label: "Code", href: "https://github.com/apatel78/SleeperRosterTracker" },
    ],
  },
  {
    slug: "schedule-i-mods",
    name: "Schedule I mods",
    kind: "Game mods",
    dates: "2025",
    summary: "Two mods for the game Schedule I: one adjusts XP rewards, the other raises the cash stack limit to 99,999.",
    stack: ["C#", "MelonLoader"],
    links: [
      { label: "XP Adjuster", href: "https://www.nexusmods.com/schedule1/mods/568" },
      { label: "Larger Money Stacks", href: "https://www.nexusmods.com/schedule1/mods/605" },
    ],
  },
]

export const olderProjects: Project[] = [
  {
    slug: "ff-season-stats",
    name: "FF Season Stats",
    kind: "Personal project",
    dates: "2022",
    summary: "A Python script that charts manager activity in a Sleeper league.",
    stack: ["Python"],
    links: [{ label: "Code", href: "https://github.com/apatel78/FF-Season-Stats" }],
  },
  {
    slug: "passman",
    name: "PassMan",
    kind: "Personal project",
    dates: "2021",
    summary: "A private Discord bot for sharing passwords.",
    stack: ["Python", "MongoDB"],
    links: [{ label: "Code", href: "https://github.com/apatel78/PassMan" }],
  },
]

export function getCaseStudy(slug: string) {
  return featuredProjects.find((project) => project.slug === slug)
}
