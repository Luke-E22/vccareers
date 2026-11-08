/** Site-wide constants: name, nav and footer links (SPEC section 6). Copy lives here, not in the database. */
export const site = {
  name: "VC Careers",
  formalName: "Ventura County Careers",
  domain: "venturacountycareers.com",
  tagline: "Start Local. Stay Local.",
  description:
    "A free career quiz and employer directory for students and early-career people in Ventura County.",
  footerLine: "Keeping Ventura County talent in Ventura County.",
  // No founding partner is named in site copy (Luke, 2026-11-07). A featured employer is named only
  // where the data shows it: its card in results and the list on /about/featured (SPEC 9.2).
} as const;

export const primaryNav = [
  { href: "/quiz", label: "Quiz" },
  { href: "/directory", label: "Directory" },
  { href: "/news", label: "News" },
  { href: "/join", label: "Join" },
  { href: "/about", label: "About" },
] as const;

export const footerLinks = [
  { href: "/contact", label: "Contact" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/employer-terms", label: "Employer terms" },
  { href: "/about/featured", label: "How featured results work" },
] as const;
