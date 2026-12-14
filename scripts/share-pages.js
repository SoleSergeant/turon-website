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
    page('/', 'home', 'Turon — ecosystem for you(th)', 'A youth ecosystem in Fergana, Uzbekistan, creating opportunities for students.', art(['Ecosystem', 'for you(th)'], 'Student-led in Fergana, Uzbekistan')),
    page('/privacy', 'privacy', 'Privacy policy · Turon', 'How Turon collects and handles information across its projects.'),
  ],
  mun: [
    page('/', 'home', 'TuronMUN · Model United Nations in Uzbekistan', 'A student-run Model United Nations conference in Fergana, Uzbekistan.', art(['TuronMUN'], 'Model United Nations in Uzbekistan')),
    page('/register', 'register', 'Register · TuronMUN', 'See registration dates and apply to TuronMUN as a delegate, chair or observer.', art(['Apply to', 'TuronMUN'], 'See the roles and registration dates')),
    page('/register/delegate', 'delegate', 'Delegate application · TuronMUN', 'Apply to represent a country in a TuronMUN committee.', art(['Apply as a', 'delegate'], 'Represent a country in committee')),
    page('/register/chair', 'chair', 'Chair application · TuronMUN', 'Apply to chair a TuronMUN committee and guide debate.', art(['Apply as', 'a chair'], 'Lead debate in committee')),
    page('/register/volunteer', 'volunteer', 'Volunteer application · TuronMUN', 'Apply to volunteer at TuronMUN and help run the conference.', art(['Volunteer at', 'TuronMUN'], 'Help run the conference')),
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
    page('/verify', 'verify', 'Verify a certificate · TuronMUN', 'Check a certificate issued by TuronMUN.'),
    ...['1', '2', '3', '4', '5', '6', '7', 'camu'].map(season => {
      const label = season === 'camu' ? 'CAMU' : `Season ${season}`;
      return page(`/seasons/${season}`, `season-${season}`, `${label} · TuronMUN`, `Look back at ${label} of TuronMUN.`);
    }),
  ],
  debate: [
    page('/', 'home', 'Turon Debate', 'Sharpen your arguments and compete with debaters from across Uzbekistan.', art(['Turon', 'Debate'], 'No countries. Just your voice.')),
    page('/register', 'register', 'Register · Turon Debate', 'Sign in to register for Turon Debate and check your registration status.', art(['Register for', 'Turon Debate'], 'Find out how to take part')),
    page('/login', 'login', 'Sign in · Turon Debate', 'Sign in to register or check your Turon Debate registration.'),
    page('/certificates', 'certificates', 'Certificates · Turon Debate', 'Find certificates issued by Turon Debate.', art(['Debate', 'certificates'], 'Find your Turon Debate certificate')),
    page('/verify', 'verify', 'Verify a certificate · Turon Debate', 'Check a certificate issued by Turon Debate.'),
  ],
  team: [
    page('/', 'home', 'Turon Team', 'Meet the students and volunteers behind the Turon projects.', art(['One team.', 'One ecosystem.'], 'Meet the people behind Turon')),
    page('/roles', 'roles', 'Roles · Turon Team', 'See the open roles on the Turon team, what each role involves, and how to apply.', art(['Open roles'], 'Find where you can contribute')),
    page('/apply', 'apply', 'Join the team · Turon Team', 'Apply to join a Turon project team or volunteer.', art(['Join the', 'Turon team'], 'Apply for a role or volunteer')),
    page('/dashboard', 'dashboard', 'Team dashboard · Turon Team', 'Sign in to view your Turon team service record.'),
    page('/verify', 'verify', 'Verify a service record · Turon Team', 'Check a service record issued by the Turon team.'),
  ],
  vibe: [
    page('/', 'home', 'Vibe Turon', 'Bring a problem from your community and build a working app at an AI-assisted hackathon in Fergana.', art(['Your idea.', 'Working in', 'two days.'], 'An AI-assisted hackathon in Fergana')),
    page('/apply', 'apply', 'Apply · Vibe Turon', 'Apply to Vibe Turon on your own or as a team.', art(['Apply to', 'Vibe Turon'], 'Take part on your own or as a team')),
  ],
  research: [
    page('/', 'home', 'Turon Research', 'A free programme for school students to learn research and develop a paper with university mentors.', art(['Ask a real', 'question.'], 'Learn to research and write a paper')),
    page('/apply', 'apply', 'Apply · Turon Research', 'Apply for the Turon Research programme for school students.', art(['Apply to', 'Turon Research'], 'A free programme for school students')),
  ],
  admin: [
    page('/', 'home', 'Turon Admin', 'Sign in to manage the Turon projects.', art(['Turon Admin'], 'Manage the Turon projects')),
  ],
  chair: [
    page('/', 'home', 'Chairs · TuronMUN', 'Sign in to chair your TuronMUN committee.', art(['Chair portal'], 'Manage your TuronMUN committee')),
  ],
};

export const comingSoon = page(null, 'coming-soon', 'Coming soon · Turon', 'A new Turon project is on the way.', art(['Coming soon'], 'A new Turon project is on the way'));
