/** Public site configuration. Nothing secret belongs here: it ships to the browser. */
export const site = {
  name: "Ribby",
  tagline: "Interview for the work your team actually does.",
  description:
    "Ribby is an interview copilot for Jira, Confluence and Rovo. It prepares every interview from the CV, the Confluence role page and the team's real Jira work, and turns the conversation into an evidence-backed scorecard, with people making every decision.",
  /** Set NEXT_PUBLIC_CONTACT_EMAIL to show a contact address. Unset: the contact page points to the repository instead. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || null,
  /**
   * Where "Install in Jira" goes: the Forge app's installation link (developer console →
   * Distribution). Unset: the /jira page, which explains how to get Ribby in Jira.
   */
  installUrl: process.env.NEXT_PUBLIC_JIRA_INSTALL_URL || "/jira",
  /** Public source code. */
  repoUrl: "https://github.com/KarimAdel-1/Ribby",
  /** Ribby desktop's Windows installer, served by the edge (infra/deploy/shared-server). */
  downloadUrl: "/download",
  /** Every desktop build (Windows and macOS) with its SHA-256 file. */
  releasesUrl: "https://github.com/KarimAdel-1/Ribby/releases/latest",
};

export const marketingNav = [
  { href: "/product", label: "Product" },
  { href: "/security", label: "Security" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
] as const;

/** Only same-site relative paths are allowed as post-sign-in destinations (no open redirects). */
export function safeNextPath(next: string | null | undefined, fallback = "/app"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
