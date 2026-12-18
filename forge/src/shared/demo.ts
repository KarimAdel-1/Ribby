export const SAMPLE_PREFIX = "[Ribby demo] ";
export const SAMPLE_CANDIDATE_LABEL = "ribby-fictional-candidate";
/** The fictional scenario's team work item: context for questions, never a candidate. */
export const DEMO_TEAM_WORK_LABEL = "ribby-demo-work-v1";
/** JQL that leaves the scenario's team work item out of candidate lists. */
export const NOT_DEMO_TEAM_WORK = `(labels IS EMPTY OR labels != "${DEMO_TEAM_WORK_LABEL}")`;

export const demoRole = {
  title: `${SAMPLE_PREFIX}Platform engineer, Order Events`,
  storage:
    "<p>Fictional hiring scenario for the Order Events team.</p><h2>Requirements</h2>" +
    "<ul><li>PostgreSQL schema design and online migrations.</li><li>Kafka partitioning and consumer replay.</li>" +
    "<li>TypeScript services and integration tests.</li></ul><h2>Nice to have</h2>" +
    "<ul><li>Explain a design trade-off and its effect on reliability.</li></ul>",
};

export const demoDecision = {
  title: `${SAMPLE_PREFIX}Decision: replay order events safely`,
  storage:
    "<p>The team partitions Kafka events by customer to preserve ordering. " +
    "Consumers write PostgreSQL idempotency keys so replay never repeats a side effect.</p>" +
    "<p>Shadow consumers verify replay before rollout. Consumer lag over two minutes pauses the migration.</p>",
};

export const demoCandidates = [
  {
    key: "sam",
    name: "Sam Vale",
    cv: [
      "Designed PostgreSQL tables and indexes for an online schema migration.",
      "Partitioned Kafka order events by customer and tested consumer replay.",
      "Built TypeScript integration tests that check for duplicate notifications.",
    ],
    transcript: [
      "Interviewer: How did you design the database and replay your order events?",
      "Candidate: I added a PostgreSQL idempotency table keyed by event identifier. A TypeScript integration test replayed one customer partition after a forced worker failure and verified one notification per event.",
      "Interviewer: What would make you pause or roll back the rollout?",
      "Candidate: I monitored Kafka consumer lag. We paused rollout when it exceeded two minutes and checked idempotency conflicts before resuming.",
    ].join("\n"),
  },
  {
    key: "jo",
    name: "Jo Moss",
    cv: [
      "Built TypeScript APIs and integration tests for a product catalog.",
      "Created PostgreSQL reports and indexes for customer support.",
      "Used Kafka to read an existing events stream.",
    ],
    transcript: [
      "Interviewer: What was your contribution to the service and how did you verify it?",
      "Candidate: I wrote TypeScript integration tests for the catalog API and added an index to a PostgreSQL report.",
      "Interviewer: How would you make a Kafka replay safe during a schema migration?",
      "Candidate: I read events from Kafka but have never led a replay. I would start in a test environment to see what happens.",
    ].join("\n"),
  },
] as const;

export type DemoCandidateKey = (typeof demoCandidates)[number]["key"];

/** The demo CV contains only printable ASCII, so PDF offsets equal string offsets. */
export function demoCvPdf(name: string, facts: readonly string[]): string {
  const lines = [`${name} - Fictional demonstration CV`, ...facts];
  const stream =
    lines
      .map(
        (line, n) =>
          `${n ? "0 -24 Td " : "BT /F1 12 Tf 48 760 Td "}(${line.replace(/[()\\]/g, "\\$&")}) Tj`,
      )
      .join("\n") + "\nET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = ["0000000000 65535 f "];
  objects.forEach((object, index) => {
    offsets.push(`${String(pdf.length).padStart(10, "0")} 00000 n `);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  return (
    pdf +
    `xref\n0 ${offsets.length}\n${offsets.join("\n")}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  );
}
