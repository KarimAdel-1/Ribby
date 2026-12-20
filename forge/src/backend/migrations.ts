/**
 * Ribby's Forge SQL schema, one migration per table. The runner applies pending ones in order and
 * remembers which ran. Never edit a migration that has shipped: add a new one with the next number.
 *
 * Portable on purpose: VARCHAR keys, text for JSON, ISO-8601 text for dates, no foreign keys (Forge
 * SQL doesn't support them) and no AUTO_INCREMENT (the docs recommend against it): ids are UUIDs.
 */
export const MIGRATIONS: readonly { name: string; ddl: string }[] = [
  {
    name: "v001_roles",
    ddl: `CREATE TABLE IF NOT EXISTS roles (
      page_id VARCHAR(64) NOT NULL,
      title VARCHAR(255) NOT NULL,
      url VARCHAR(1024) NOT NULL,
      body_text MEDIUMTEXT,
      rubric_status VARCHAR(16) NOT NULL,
      space_key VARCHAR(64),
      team_project_key VARCHAR(64),
      team_space_key VARCHAR(64),
      reports_parent_id VARCHAR(64),
      graph_state VARCHAR(16),
      graph_items INT,
      team_context_at VARCHAR(32),
      updated_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (page_id)
    )`,
  },
  {
    name: "v002_requirements",
    ddl: `CREATE TABLE IF NOT EXISTS requirements (
      id VARCHAR(36) NOT NULL,
      role_page_id VARCHAR(64) NOT NULL,
      pos INT NOT NULL,
      body VARCHAR(1000) NOT NULL,
      priority VARCHAR(16) NOT NULL,
      PRIMARY KEY (id)
    )`,
  },
  {
    name: "v003_competencies",
    ddl: `CREATE TABLE IF NOT EXISTS competencies (
      id VARCHAR(36) NOT NULL,
      role_page_id VARCHAR(64) NOT NULL,
      pos INT NOT NULL,
      name VARCHAR(255) NOT NULL,
      weight INT NOT NULL,
      description VARCHAR(2000) NOT NULL,
      PRIMARY KEY (id)
    )`,
  },
  {
    name: "v004_team_context",
    ddl: `CREATE TABLE IF NOT EXISTS team_context (
      id VARCHAR(36) NOT NULL,
      role_page_id VARCHAR(64) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      title VARCHAR(500) NOT NULL,
      url VARCHAR(1024) NOT NULL,
      excerpt VARCHAR(2000) NOT NULL,
      PRIMARY KEY (id)
    )`,
  },
  {
    name: "v005_candidates",
    ddl: `CREATE TABLE IF NOT EXISTS candidates (
      issue_id VARCHAR(32) NOT NULL,
      issue_key VARCHAR(32) NOT NULL,
      role_page_id VARCHAR(64) NOT NULL,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255),
      url VARCHAR(1024) NOT NULL,
      stage VARCHAR(64) NOT NULL,
      cv_name VARCHAR(255),
      cv_text MEDIUMTEXT,
      cv_status VARCHAR(16) NOT NULL,
      cv_analysis LONGTEXT,
      plan LONGTEXT,
      plan_status VARCHAR(16) NOT NULL,
      plan_context_hash VARCHAR(64),
      updated_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (issue_id)
    )`,
  },
  {
    name: "v006_interviews",
    ddl: `CREATE TABLE IF NOT EXISTS interviews (
      id VARCHAR(36) NOT NULL,
      issue_id VARCHAR(32) NOT NULL,
      starts_at VARCHAR(32) NOT NULL,
      duration_minutes INT NOT NULL,
      interviewer_account_id VARCHAR(128),
      status VARCHAR(16) NOT NULL,
      transcript MEDIUMTEXT,
      PRIMARY KEY (id)
    )`,
  },
  {
    name: "v007_assessments",
    ddl: `CREATE TABLE IF NOT EXISTS assessments (
      id VARCHAR(36) NOT NULL,
      issue_id VARCHAR(32) NOT NULL,
      status VARCHAR(16) NOT NULL,
      answers LONGTEXT,
      report_status VARCHAR(16) NOT NULL,
      report_summary VARCHAR(2000) NOT NULL,
      report_markdown LONGTEXT,
      report_id VARCHAR(36),
      approved_at VARCHAR(32),
      created_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (id)
    )`,
  },
  {
    name: "v008_ratings",
    ddl: `CREATE TABLE IF NOT EXISTS ratings (
      id VARCHAR(36) NOT NULL,
      assessment_id VARCHAR(36) NOT NULL,
      pos INT NOT NULL,
      competency VARCHAR(255) NOT NULL,
      weight INT NOT NULL,
      proposed_level VARCHAR(16),
      level VARCHAR(16),
      confirmed INT NOT NULL,
      reason VARCHAR(2000) NOT NULL,
      evidence LONGTEXT,
      PRIMARY KEY (id)
    )`,
  },
  {
    name: "v009_jobs",
    ddl: `CREATE TABLE IF NOT EXISTS jobs (
      id VARCHAR(36) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      subject VARCHAR(64) NOT NULL,
      status VARCHAR(16) NOT NULL,
      error VARCHAR(1000),
      created_at VARCHAR(32) NOT NULL,
      finished_at VARCHAR(32),
      PRIMARY KEY (id)
    )`,
  },
  {
    // A role can send its candidates to its own Jira project (NULL: the site's default).
    name: "v010_roles_hiring_project",
    ddl: `ALTER TABLE roles ADD COLUMN hiring_project_key VARCHAR(64)`,
  },
  {
    // The team's question bank: questions they ask often, with what a good answer includes.
    name: "v011_question_bank",
    ddl: `CREATE TABLE IF NOT EXISTS question_bank (
      id VARCHAR(36) NOT NULL,
      question VARCHAR(1000) NOT NULL,
      key_points TEXT,
      competency VARCHAR(255) NOT NULL,
      created_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (id)
    )`,
  },
];
