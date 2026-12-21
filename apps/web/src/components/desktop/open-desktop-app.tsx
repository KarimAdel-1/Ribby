"use client";

import { useEffect } from "react";
import { site } from "@/lib/site";

/**
 * Hands the one-time code to the desktop app through its `ribby://` link (spec 06 D1). Below it,
 * a download link for someone who reached this page without the app installed: the link then
 * does nothing, and this is where they'd look.
 */
export function OpenDesktopApp({
  href,
  label,
  noAppLabel,
}: {
  href: string;
  label: string;
  noAppLabel?: string;
}) {
  useEffect(() => {
    window.location.href = href;
  }, [href]);
  return (
    <>
      <a
        href={href}
        className="mt-6 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-medium text-white hover:bg-[#26262c]"
      >
        {label}
      </a>
      {noAppLabel && (
        <p className="mt-4 text-[13px] text-muted">
          <a href={site.downloadUrl} className="underline underline-offset-2 hover:text-ink">
            {noAppLabel}
          </a>
        </p>
      )}
    </>
  );
}
