import type { Metadata } from "next";
import { LegalDoc } from "@/components/marketing/legal-doc";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The terms for using Ribby during early access.",
};

export default function TermsPage() {
  return (
    <LegalDoc
      title="Terms of service"
      updated="17 December 2026"
      notice="Draft for early access. Final terms will be reviewed by legal counsel before general availability."
      sections={[
        {
          id: "early-access",
          title: "Early access",
          body: (
            <p>
              Ribby is a Forge app for Jira, Confluence and Rovo, installed on your Atlassian site
              with an installation link. It is free during early access, may change as we build it,
              and is offered without a service-level commitment. Your use of Atlassian products
              remains subject to Atlassian&apos;s own terms.
            </p>
          ),
        },
        {
          id: "responsibilities",
          title: "Your responsibilities",
          body: (
            <ul>
              <li>
                Inform candidates and obtain consent before recording or transcribing an interview.
              </li>
              <li>
                Use the service in line with employment, anti-discrimination and data-protection
                law.
              </li>
              <li>
                Make hiring decisions yourself. AI suggestions and proposed ratings are aids, not
                decisions.
              </li>
              <li>
                Control who can open candidate work items and role pages with your Jira and
                Confluence permissions; Ribby follows them.
              </li>
            </ul>
          ),
        },
        {
          id: "data",
          title: "Your data",
          body: (
            <p>
              You own the data you put into the service. We process it only to provide the service,
              as described in our privacy policy.
            </p>
          ),
        },
        {
          id: "acceptable-use",
          title: "Acceptable use",
          body: (
            <p>
              Don&apos;t use the service to infer protected characteristics, monitor people without
              their knowledge, or attempt to access other sites&apos; data.
            </p>
          ),
        },
      ]}
    />
  );
}
