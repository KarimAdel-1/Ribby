CREATE TABLE "atlassian_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "atlassian_accounts_account" UNIQUE("workspace_id","account_id"),
	CONSTRAINT "atlassian_accounts_user" UNIQUE("workspace_id","user_id"),
	CONSTRAINT "atlassian_accounts_account_length" CHECK (char_length("atlassian_accounts"."account_id") BETWEEN 1 AND 128)
);
--> statement-breakpoint
CREATE TABLE "atlassian_installations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"installation_id" text NOT NULL,
	"cloud_id" text NOT NULL,
	"site_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "atlassian_installations_workspace" UNIQUE("workspace_id"),
	CONSTRAINT "atlassian_installations_installation" UNIQUE("installation_id"),
	CONSTRAINT "atlassian_installations_ids_length" CHECK (char_length("atlassian_installations"."installation_id") BETWEEN 1 AND 300 AND char_length("atlassian_installations"."cloud_id") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE "atlassian_issue_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"issue_id" text NOT NULL,
	"issue_key" text NOT NULL,
	"url" text NOT NULL,
	"candidate_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "atlassian_issue_links_issue" UNIQUE("workspace_id","issue_id"),
	CONSTRAINT "atlassian_issue_links_application" UNIQUE("workspace_id","application_id"),
	CONSTRAINT "atlassian_issue_links_ids_length" CHECK (char_length("atlassian_issue_links"."issue_id") BETWEEN 1 AND 64 AND char_length("atlassian_issue_links"."issue_key") BETWEEN 1 AND 64)
);
--> statement-breakpoint
CREATE TABLE "atlassian_page_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"page_id" text NOT NULL,
	"role_id" uuid NOT NULL,
	"url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "atlassian_page_links_page" UNIQUE("workspace_id","page_id"),
	CONSTRAINT "atlassian_page_links_role" UNIQUE("workspace_id","role_id"),
	CONSTRAINT "atlassian_page_links_page_length" CHECK (char_length("atlassian_page_links"."page_id") BETWEEN 1 AND 64)
);
--> statement-breakpoint
ALTER TABLE "atlassian_accounts" ADD CONSTRAINT "atlassian_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_accounts" ADD CONSTRAINT "atlassian_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_installations" ADD CONSTRAINT "atlassian_installations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_issue_links" ADD CONSTRAINT "atlassian_issue_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_issue_links" ADD CONSTRAINT "atlassian_issue_links_candidate_fk" FOREIGN KEY ("workspace_id","candidate_id") REFERENCES "public"."candidates"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_issue_links" ADD CONSTRAINT "atlassian_issue_links_application_fk" FOREIGN KEY ("workspace_id","application_id") REFERENCES "public"."applications"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_page_links" ADD CONSTRAINT "atlassian_page_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "atlassian_page_links" ADD CONSTRAINT "atlassian_page_links_role_fk" FOREIGN KEY ("workspace_id","role_id") REFERENCES "public"."job_roles"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- =============================================================================================
-- Atlassian bridge (docs/codegeist/forge-bridge-api.md): grants, row-level security and the one
-- SECURITY DEFINER lookup the bridge needs before it knows the workspace. Same pattern as
-- 0006/0009/0015: app_user owns no tables, so every policy applies to it.
-- =============================================================================================

-- Installations are written once (and their site address filled in later); account links are
-- written once; page and issue links are updated when the page or work item changes. Deletes
-- happen through cascades (workspace, role, candidate or application deletion).
GRANT SELECT, INSERT, UPDATE (site_url, updated_at) ON public.atlassian_installations TO app_user;--> statement-breakpoint
GRANT SELECT, INSERT ON public.atlassian_accounts TO app_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (url, updated_at) ON public.atlassian_page_links TO app_user;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (issue_key, url, candidate_id, application_id, updated_at)
  ON public.atlassian_issue_links TO app_user;--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'atlassian_installations', 'atlassian_accounts', 'atlassian_page_links', 'atlassian_issue_links'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I USING (workspace_id = app.current_workspace_id()) '
      'WITH CHECK (workspace_id = app.current_workspace_id())',
      t || '_isolation', t
    );
  END LOOP;
END
$$;--> statement-breakpoint

-- A Forge call names its installation (from the verified token) before any workspace context
-- exists. Returns that one installation's workspace ID and nothing else.
CREATE FUNCTION app.find_atlassian_installation(p_installation_id text)
  RETURNS TABLE (workspace_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$
  SELECT i.workspace_id FROM public.atlassian_installations i
  WHERE i.installation_id = p_installation_id
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.find_atlassian_installation(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.find_atlassian_installation(text) TO app_user;
