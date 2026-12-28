// Vercel loads this module from CommonJS middleware. Keep it independent of the ESM app.

// Used by the build and routing middleware. Each page has its own metadata.
// Only pages with a headline get new artwork; the others use the project card.
export const shareSites = {
  hub: { name: 'Turon', host: 'turon.one', env: 'VITE_HUB_URL', shell: 'hub/index.html' },
  mun: { name: 'TuronMUN', host: 'mun.turon.one', env: 'VITE_SITE_URL', shell: 'index.html' },
  debate: { name: 'Turon Debate', host: 'debat.turon.one', env: 'VITE_DEBATE_URL', shell: 'debat/index.html' },
  team: { name: 'Turon Team', host: 'team.turon.one', env: 'VITE_TEAM_URL', shell: 'team-app/index.html' },
  vibe: { name: 'Vibe Turon', host: 'vibe.turon.one', env: 'VITE_VIBE_URL', shell: 'vibe/index.html', sealed: true },
  research: { name: 'Turon Research', host: 'research.turon.one', env: 'VITE_RESEARCH_URL', shell: 'research/index.html', sealed: true },
  admin: { name: 'Turon Admin', host: 'admin.turon.one', env: 'VITE_ADMIN_URL', shell: 'admin-app/index.html' },
  chair: { name: 'TuronMUN', host: 'chair.turon.one', env: 'VITE_CHAIR_URL', shell: 'chair-app/index.html' },
};

function page(path, slug, title, description, art) {
  return { path, slug, title, description, art };
}

function art(lines, caption) {
  return { lines, caption };
}

export const sharePages = {
  hub: [
    page('/', 'home', 'Turon — ecosystem for you(th)', 'Student-run projects in Fergana, Uzbekistan, including Model United Nations and debate.', art(['Ecosystem', 'for you(th)'], 'Student-led in Fergana, Uzbekistan')),
    page('/privacy', 'privacy', 'Privacy policy · Turon', 'How Turon collects and handles information across its projects.'),
  ],
  mun: [
    page('/', 'home', 'TuronMUN · Model United Nations in Uzbekistan', 'A student-run Model United Nations conference in Fergana, Uzbekistan.', art(['TuronMUN'], 'Model United Nations in Uzbekistan')),
    page('/register', 'register', 'Register · TuronMUN', 'Check dates for delegate, chair and observer applications.', art(['Registration'], 'TuronMUN delegate, chair and observer applications')),
    page('/register/delegate', 'delegate', 'Delegate application · TuronMUN', 'Apply to represent a country in a TuronMUN committee.', art(['Delegate application'], 'Represent a country at TuronMUN')),
    page('/register/chair', 'chair', 'Chair application · TuronMUN', 'Apply to chair a TuronMUN committee and guide debate.', art(['Chair application'], 'Lead a TuronMUN committee')),
    page('/register/volunteer', 'volunteer', 'Volunteer application · TuronMUN', 'Apply to volunteer at TuronMUN and help run the conference.', art(['Volunteer'], 'Help run the TuronMUN conference')),
    page('/about', 'about', 'About · TuronMUN', 'Meet the student-run Model United Nations conference that started in Fergana in 2024.'),
    page('/event-updates', 'event-updates', 'Event updates · TuronMUN', 'Find announcements and updates for the next TuronMUN conference.'),
    page('/committees', 'committees', 'Committees · TuronMUN', 'Explore TuronMUN committees, their topics and study materials.'),
    page('/schedule', 'schedule', 'Schedule · TuronMUN', 'Find the schedule for TuronMUN sessions, breaks and ceremonies.'),
    page('/resources', 'resources', 'Resources · TuronMUN', 'Prepare for committee with country research, resolution templates and a diplomatic glossary.'),
    page('/contact', 'contact', 'Contact · TuronMUN', 'Get in touch with the TuronMUN team in Fergana, Uzbekistan.'),
    page('/past-conferences', 'past-conferences', 'Past conferences · TuronMUN', 'Explore past TuronMUN conferences and see where each season took place.'),
    page('/awards', 'awards', 'Awards · TuronMUN', 'See the delegates recognised for their work in committee.'),
    page('/login', 'login', 'Sign in · TuronMUN', 'Sign in to your TuronMUN account.'),
    page('/signup', 'signup', 'Create an account · TuronMUN', 'Create a TuronMUN account to apply and manage your registration.'),
    { ...page('/verify', 'verify', 'Certificate · TuronMUN', 'Open a certificate issued by TuronMUN.'), noindex: true },
    ...['1', '2', '3', '4', '5', '6', '7', 'camu'].map(season => {
      const label = season === 'camu' ? 'CAMU' : `Season ${season}`;
      return page(`/seasons/${season}`, `season-${season}`, `${label} · TuronMUN`, `Look back at ${label} of TuronMUN.`,
        art([season === 'camu' ? 'TuronMUN x CAMU' : label], 'TuronMUN, Model United Nations in Fergana'));
    }),
  ],
  debate: [
    {
      ...page('/', 'home', 'Turon Debate · Debate tournament in Fergana, Uzbekistan', 'See how rounds are judged and how to enter the next Turon Debate tournament.', art(['Turon', 'Debate'], 'Student debate tournament')),
      shareTitle: 'Debate in Fergana',
    },
    page('/register', 'register', 'Register · Turon Debate', 'Check registration for the next Turon Debate tournament in Fergana.', art(['Tournament', 'registration'], 'Enter the next Fergana tournament')),
    // Linked from the home page, so noindex (which Google must be able to read) instead of robots.txt.
    // 'fixed': only a direct visit has it, not /register, which opens the sign-in page in the browser.
    { ...page('/login', 'login', 'Sign in · Turon Debate', 'Sign in to register or check your Turon Debate registration.'), noindex: 'fixed' },
    { ...page('/certificates', 'certificates', 'Certificates · Turon Debate', 'Find certificates issued by Turon Debate.', art(['Participant', 'certificates'], 'Find your tournament certificate')), noindex: 'fixed' },
    { ...page('/verify', 'verify', 'Certificate · Turon Debate', 'Open a certificate issued by Turon Debate.'), noindex: true },
  ],
  team: [
    page('/', 'home', 'Turon Team', 'Meet the students and volunteers behind the Turon projects.', art(['Meet the team'], 'Students and volunteers in Fergana')),
    page('/roles', 'roles', 'Roles · Turon Team', 'Browse open roles, responsibilities and application details.', art(['Open roles'], 'Find a role on a Turon project')),
    page('/apply', 'apply', 'Join the team · Turon Team', 'Apply to join a Turon project team or volunteer.', art(['Join the', 'Turon team'], 'Team and volunteer applications')),
    page('/dashboard', 'dashboard', 'Team dashboard · Turon Team', 'Sign in to view your Turon team service record.'),
    { ...page('/verify', 'verify', 'Service record · Turon Team', 'Open the service record of a Turon team member.'), noindex: true },
  ],
  vibe: [
    page('/', 'home', 'Vibe Turon', 'A two-day hackathon in Fergana. Bring a local problem and build a working app.', art(['Vibe Turon'], 'Two-day hackathon in Fergana')),
    page('/apply', 'apply', 'Apply · Vibe Turon', 'Apply to Vibe Turon on your own or as a team.', art(['Apply to', 'Vibe Turon'], 'Individual and team applications')),
  ],
  research: [
    page('/', 'home', 'Turon Research', 'A free programme for students in Uzbekistan. Take a question from your own village, school or town, and answer it with real evidence.', art(['Turon', 'Research'], 'Answer your own question with real evidence')),
    page('/about', 'about', 'About · Turon Research', 'How Turon Research works: the Research School, the competition and the Mentored Program, and who can join.'),
    page('/timeline', 'timeline', 'Timeline · Turon Research', 'What happens in each week of the Research School, the competition and the Mentored Program.'),
    page('/claims', 'claims', 'Claims · Turon Research', 'Things people say, and how to find out if they are true. In the competition you pick one and test it.'),
    page('/papers', 'papers', 'Papers · Turon Research', 'Papers by Turon Research students, reviewed and free to read.'),
    page('/parents', 'parents', 'For parents · Turon Research', 'What your child does in Turon Research: time, safety, who works with them and your permission.'),
    page('/help', 'help', 'Help out · Turon Research', 'Mentor a student, lead a small group or review papers for Turon Research.'),
    page('/apply', 'apply', 'Apply · Turon Research', 'Apply to the Turon Research School. It is free, for grades 8–11, and takes about 10 minutes.', art(['Apply to', 'Turon Research'], 'Free, for grades 8–11')),
    page('/me', 'me', 'My paper · Turon Research', 'See your Turon Research application and what to do next.'),
    page('/group', 'group', 'My group · Turon Research', 'For group leaders of the Turon Research School: papers to read, attendance and teams.'),
    page('/parent', 'parent', 'Parent permission · Turon Research', 'Ota-ona ruxsati. A parent’s permission for the Turon Research School.'),
  ],
  admin: [
    page('/', 'home', 'Turon Admin', 'Sign in to manage the Turon projects.', art(['Staff sign-in'], 'Manage Turon projects')),
  ],
  chair: [
    page('/', 'home', 'Chairs · TuronMUN', 'Sign in to chair your TuronMUN committee.', art(['Chair portal'], 'Committee chair sign-in')),
  ],
};

export const comingSoon = page(null, 'coming-soon', 'Coming soon · Turon', 'Follow Turon for launch updates.', art(['Coming soon'], 'Follow Turon for launch updates'));
