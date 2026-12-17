import type { Metadata } from "next";
import { LegalDoc } from "@/components/marketing/legal-doc";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How Ribby handles personal data.",
};

export default function PrivacyPage() {
  return (
    <LegalDoc
      title="Privacy policy"
      updated="17 December 2026"
      notice="Draft for early access. This summary will be replaced by a full policy reviewed by legal counsel before general availability."
      sections={[
        {
          id: "who",
          title: "Who this covers",
          body: (
            <p>
              <strong>Atlassian sites and their users</strong> who use Ribby in Jira, Confluence and
              Rovo, and <strong>candidates</strong> whose information our customers process with it.
              For candidate data, our customer is the controller and we act as their processor.
            </p>
          ),
        },
        {
          id: "what",
          title: "What we process",
          body: (
            <ul>
              <li>
                Atlassian account IDs and display names of the people who use Ribby. Ribby does not
                receive their email addresses.
              </li>
              <li>
                Data the app stores in Forge, on Atlassian: roles, rubrics, interview plans,
                transcripts, ratings and reports, and settings.
              </li>
              <li>
                Content Ribby reads with the user&apos;s permissions: candidate work items and CVs
                in Jira, role and team pages in Confluence, and team assignments from the Teamwork
                Graph.
              </li>
              <li>
                For Run it live only: the role, the candidate and their CV, and the interview
                recording and transcript, processed on Ribby&apos;s service.
              </li>
              <li>
                Technical data needed to run the service securely, such as request logs without
                content.
              </li>
            </ul>
          ),
        },
        {
          id: "use",
          title: "How we use it",
          body: (
            <ul>
              <li>To provide the service our customers ask for, and to keep it secure.</li>
              <li>
                We never sell personal data, and we never use candidate data to train AI models.
              </li>
              <li>
                AI steps in Jira and Confluence run on Forge LLMs, on Atlassian. Live transcription
                and suggestions in Ribby desktop use an AI sub-processor under terms that prohibit
                training on the data.
              </li>
            </ul>
          ),
        },
        {
          id: "retention",
          title: "Retention and deletion",
          body: (
            <p>
              Data in Jira and Confluence follows your site&apos;s own settings. On Ribby&apos;s
              service, Run it live recordings are deleted after 90 days and transcripts after a year
              by default. Deleted data is removed from active systems promptly and from backups on
              their regular cycle.
            </p>
          ),
        },
        {
          id: "rights",
          title: "Your rights",
          body: (
            <p>
              Candidates should contact the organisation that interviewed them, which controls their
              data; we&apos;ll help that organisation respond. Account holders can contact us
              through the contact page.
            </p>
          ),
        },
      ]}
    />
  );
}
