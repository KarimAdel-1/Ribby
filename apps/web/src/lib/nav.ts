import type { IconName } from "@/components/icons";

/** Site navigation: one source for the desktop mega-menu, the mobile menu and the footer. */

export type NavItem = { href: string; title: string; description: string; icon: IconName };

export const productNav: NavItem[] = [
  {
    href: "/product/candidates",
    title: "Candidates & roles",
    description: "Work items in Jira, roles in Confluence",
    icon: "candidates",
  },
  {
    href: "/product/preparation",
    title: "Interview preparation",
    description: "Questions from the CV and the team's work",
    icon: "doc",
  },
  {
    href: "/product/copilot",
    title: "Live copilot",
    description: "The next best question, while you talk",
    icon: "spark",
  },
  {
    href: "/product/desktop-app",
    title: "Ribby desktop",
    description: "Opened from Jira, beside any call",
    icon: "desktop",
  },
  {
    href: "/product/ratings",
    title: "Evidence-based ratings",
    description: "Proposed with quotes, decided by people",
    icon: "scale",
  },
  {
    href: "/product/reports",
    title: "Reports & Rovo",
    description: "Confluence reports and a Rovo agent",
    icon: "reports",
  },
];

export const solutionsNav: NavItem[] = [
  {
    href: "/solutions/team-leads",
    title: "Team leads",
    description: "Interviews about your team's real work",
    icon: "team",
  },
  {
    href: "/solutions/hr-teams",
    title: "In-house HR teams",
    description: "One fair process on Atlassian",
    icon: "roles",
  },
  {
    href: "/solutions/hiring-managers",
    title: "Hiring managers",
    description: "Clear evidence for every decision",
    icon: "check",
  },
  {
    href: "/solutions/interviewers",
    title: "Interviewers",
    description: "Be present; we take the notes",
    icon: "mic",
  },
];

export const resourcesNav: NavItem[] = [
  {
    href: "/security",
    title: "Security & privacy",
    description: "How candidate data is protected",
    icon: "shield",
  },
  { href: "/faq", title: "FAQ", description: "Answers to common questions", icon: "quote" },
  {
    href: "/jira",
    title: "Get Ribby",
    description: "Install it in Jira and Confluence",
    icon: "upload",
  },
  { href: "/about", title: "About", description: "Why we built Ribby", icon: "globe" },
  { href: "/contact", title: "Contact", description: "Questions and feedback", icon: "interviews" },
];

export type TopNav =
  | {
      kind: "menu";
      label: string;
      items: NavItem[];
      feature: "product" | "solutions" | "resources";
      /** Landing page for the whole section, shown at the top of the menu. */
      overview?: { href: string; title: string; description: string };
    }
  | { kind: "link"; label: string; href: string };

export const topNav: TopNav[] = [
  {
    kind: "menu",
    label: "Product",
    items: productNav,
    feature: "product",
    overview: {
      href: "/product",
      title: "Product overview",
      description: "How Ribby works across Jira, Confluence and Rovo",
    },
  },
  {
    kind: "menu",
    label: "Solutions",
    items: solutionsNav,
    feature: "solutions",
    overview: {
      href: "/solutions",
      title: "All solutions",
      description: "What each team gets from the same evidence",
    },
  },
  { kind: "menu", label: "Resources", items: resourcesNav, feature: "resources" },
  { kind: "link", label: "Pricing", href: "/pricing" },
];
