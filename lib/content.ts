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
  art?: string // a pixel picture for the card when there is no screenshot
  caseStudy?: CaseStudy
}

export const profile = {
  name: "Arsh Patel",
  title: "Software Engineer",
  focus: "C++ and full stack",
  siteUrl: "https://www.arshpatel.dev",
  description: "Arsh Patel is a software engineer working in C++ and full-stack web development.",
  github: "https://github.com/apatel78",
  linkedin: "https://www.linkedin.com/in/arsh-patel1/",
  resume: "/Resume_ArshPatel.pdf",
  email: "arshpatel2001@gmail.com", // The one on the resume
  bio: [
    "I'm Arsh, a software engineer who works in C++ and across the full stack. I spent more than three years at ZF building safety-critical vehicle communication software, along with the web tools and test automation engineers used to ship it.",
    "Lately I've been building Lumaurel, a self-hosted personal finance app in Rust and React, and contributing new games to FlexspotFF, an open source fantasy football site.",
  ],
}

export interface Experience {
  title: string
  place: string
  dates: string[]
  points: string[]
}

export const experience: Experience[] = [
  {
    title: "Software Engineer",
    place: "ZF",
    dates: ["Jan 2023 - Sep 2026"],
    points: [
      "Owned the core communication codebase: real-time C++ that synchronizes data between safety-critical software modules.",
      "Maintained the network validation layer, using checksums and sequence tracking to catch corrupted, stale or missing data on 1-500 ms channels.",
      "Built a full-stack engineering platform with React, Node.js, GraphQL and PostgreSQL that saves 5,000 engineering hours a year for 13 engineers on two teams.",
      "Cut release timelines by 20% with automated workflows that run static analysis and unit-test generation in parallel.",
      "Reduced human error by 20% per release with containerized services that turn source and customer files into configuration and code.",
      "Built a test automation framework, including automatic test generation, used to eliminate regression defects across 9 engineering teams.",
    ],
  },
  {
    title: "Software Engineer Co-Op",
    place: "ZF",
    dates: ["Jan 2022 - Sep 2022", "May 2021 - Sep 2021"],
    points: [
      "Saved $10M in hardware costs with a Python CI/CD pipeline that ran virtual ECU builds and tests from Git commits overnight, cutting debugging cycles by 50%.",
      "Cut code review preparation time by 50% with a workflow tool connecting Git, PTC Integrity and Jenkins.",
      "Developed a Python flashing tool with a simplified factory interface, so ECUs from a canceled contract could be safely reused.",
    ],
  },
  { title: "B.S. in Computer Science Engineering", place: "University of Michigan", dates: ["Dec 2022"], points: [] },
]

interface Skill {
  name: string
  category: string
  strength: number // Higher goes first. Not shown.
  usedIn?: string
}

const skills: Skill[] = [
  { name: "Vercel", category: "Cloud and DevOps", strength: 70, usedIn: "Sleeper Roster Tracker, this site" },
  { name: "AWS", category: "Cloud and DevOps", strength: 95, usedIn: "ZF, Lumaurel" },
  { name: "Docker", category: "Cloud and DevOps", strength: 90, usedIn: "ZF, Lumaurel" },
  { name: "Kubernetes", category: "Cloud and DevOps", strength: 85, usedIn: "ZF" },
  { name: "Jenkins", category: "Cloud and DevOps", strength: 60, usedIn: "ZF" },
  { name: "PostgreSQL", category: "Databases and Query", strength: 95, usedIn: "ZF, Lumaurel, FlexspotFF" },
  { name: "GraphQL", category: "Databases and Query", strength: 90, usedIn: "ZF" },
  { name: "MySQL", category: "Databases and Query", strength: 60 },
  { name: "Prisma ORM", category: "Databases and Query", strength: 85, usedIn: "FlexspotFF" },
  { name: "MongoDB", category: "Databases and Query", strength: 70, usedIn: "PassMan" },
  { name: "C", category: "Languages", strength: 75 },
  { name: "TypeScript & JavaScript", category: "Languages", strength: 94, usedIn: "ZF, Lumaurel, FlexspotFF" },
  { name: "Python", category: "Languages", strength: 93, usedIn: "ZF, Strong Workout Tracker" },
  { name: "C++", category: "Languages", strength: 95, usedIn: "ZF" },
  { name: "Rust", category: "Languages", strength: 92, usedIn: "Lumaurel" },
  { name: "C#", category: "Languages", strength: 70, usedIn: "Schedule I mods" },
  { name: "R", category: "Languages", strength: 50 },
  { name: "Verilog", category: "Languages", strength: 50 },
  { name: "React", category: "Frameworks and Tools", strength: 95, usedIn: "ZF, Lumaurel, FlexspotFF" },
  { name: "Next.js", category: "Frameworks and Tools", strength: 90, usedIn: "Sleeper Roster Tracker, this site" },
  { name: "Remix", category: "Frameworks and Tools", strength: 88, usedIn: "FlexspotFF" },
  { name: "Vector Tools", category: "Frameworks and Tools", strength: 80, usedIn: "ZF" },
  { name: "Flask", category: "Frameworks and Tools", strength: 60 },
  { name: "Cypress", category: "Frameworks and Tools", strength: 75, usedIn: "FlexspotFF" },
  { name: "Jira", category: "Frameworks and Tools", strength: 60 },
]

/** Every skill by category, strongest first. */
export const skillGroups = ["Languages", "Frameworks and Tools", "Databases and Query", "Cloud and DevOps"].map((category) => ({
  category,
  skills: skills.filter((skill) => skill.category === category).sort((a, b) => b.strength - a.strength),
}))

/** Only skills used in a job or project, for the home page. The house in town has all of them. */
export const provenSkills = skillGroups.map(({ category, skills }) => ({ category, skills: skills.filter((skill) => skill.usedIn) }))

export const featuredProjects: Project[] = [
  {
    slug: "zf",
    art: "/play/zf.png",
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
          title: "Fast, without extra copies",
          body: "The core module is low-latency, event-driven C++ that keeps data in sync between decoupled software modules. It uses zero-copy serialization, so messages aren't duplicated on their way through, and it had to meet strict safety standards.",
        },
        {
          title: "Never trust a message",
          body: "Messages arrive on many concurrent, high-throughput streams. Checksums catch damaged data, sequence counters catch missing or repeated messages, and timeouts catch data that has gone stale. Channels ran on cycles from 1 to 500 ms.",
        },
        {
          title: "One platform for repetitive work",
          body: "I built a full-stack platform that reads source and customer files, turns them into structured data and generates configuration and code. It saves 5,000 engineering hours a year across two teams.",
        },
        {
          title: "Testing without hardware",
          body: "As a co-op, I built an event-driven Python pipeline that ran Software-in-the-Loop (SiL) tests on virtual versions of the vehicle's control units (ECUs), overnight, for new Git commits. It used AWS Lambda and SQS, and cut debugging cycles by 50%.",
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
    art: "/play/flexspot.png",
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
    slug: "fourth-and-arsh",
    art: "/play/football.png",
    name: "Fourth & Arsh, the game on this site",
    kind: "Personal project",
    dates: "Dec 2026 - Present",
    summary:
      "A first-person football game and a pixel town that run in the browser, with their own rules, defense and drawing, and no game engine.",
    stack: ["TypeScript", "React", "Next.js", "Canvas", "Web Audio", "PostgreSQL", "Vitest"],
    links: [
      { label: "Play", href: "/play" },
      { label: "Code", href: "https://github.com/apatel78/arshpatel.dev" },
    ],
    caseStudy: {
      problem:
        "I wanted a portfolio people would remember, so I put a football game in it. The hard part is being fair: when a throw fails, there should have been a better one, and the player should be able to see why.",
      role: "I decide how it plays and looks, and tune it by playing it and running it through simulated players.",
      decisions: [
        {
          title: "The rules don't know about the screen",
          body: "Routes, coverage, passing, running and scoring are plain functions that know nothing about drawing or React. Tests and simulated players use the same rules as the game, and play thousands of downs to check that the difficulty is right.",
        },
        {
          title: "A fair defense, without a pause",
          body: "Before each snap the game draws up as many as 48 defenses, and keeps the first one that leaves someone open without leaving everyone open. That search is a generator that gets about 2 ms of each frame, so picking a play doesn't freeze the picture.",
        },
        {
          title: "The same luck every time",
          body: "Each play has its own seeded random numbers. The same play with the same throw always turns out the same way, so a bug can be repeated and a balance change can be measured.",
        },
        {
          title: "A defense that learns",
          body: "On Hard, the defense remembers which throws and runs have been working in this game. It takes those away, leans its safety toward your favorite receiver and crowds the line, which leaves more room for a pass. It forgets everything at the next kickoff.",
        },
        {
          title: "Scores the server works out",
          body: "The browser never sends a score. It sends what happened on each play with a signed ticket, and the server adds it up with the game's own rules and turns away anything too fast to be real. That stops simple cheating, but not someone who invents a believable game. Replaying every key press would.",
        },
      ],
      result:
        "It runs on laptops and phones with the keyboard, the mouse or touch, and has a leaderboard for each difficulty. More than 200 tests cover the rules, the balance, the leaderboard and the contact form.",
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

/** Why the game looks the way it does. */
export const pixelStyle = {
  short: "Pixelated on purpose, inspired by Retro Bowl.",
  long: "It's pixelated on purpose. I wanted the feel of Retro Bowl, so the players, the town and the stadium are drawn in code, pixel by pixel.",
}
