import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/logo";
import { DesktopHandoff } from "@/components/desktop/desktop-handoff";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pageTitle"))("desktopOpen"), robots: { index: false } };
}

/**
 * Run it live, from Jira: Jira's app frame can't open a `ribby://` link (no pop-ups, no top
 * navigation), so Forge opens this page with the link in the fragment and this page opens Ribby
 * desktop. The fragment never reaches the server; the page only accepts an interview link.
 */
export default async function DesktopOpenPage() {
  const t = await getTranslations("desktopOpen");
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md rounded-[24px] border border-white/90 bg-white/70 p-8 text-center backdrop-blur-xl">
        <LogoMark className="mx-auto h-10 w-10" />
        <DesktopHandoff
          text={{
            opening: t("opening"),
            body: t("body"),
            open: t("open"),
            noApp: t("noApp"),
            invalidTitle: t("invalidTitle"),
            invalidBody: t("invalidBody"),
          }}
        />
      </div>
    </main>
  );
}
