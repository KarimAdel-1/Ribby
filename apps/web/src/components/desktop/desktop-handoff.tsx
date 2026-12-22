"use client";

import { useEffect, useState } from "react";
import { OpenDesktopApp } from "./open-desktop-app";

/** Only an interview hand-off from Jira: `ribby://interview/<id>?workspace=…&code=…&verifier=…`. */
const INTERVIEW_LINK = /^ribby:\/\/interview\/[0-9a-f-]{36}\?[A-Za-z0-9_\-.~=&%]+$/;

export function desktopLinkFromHash(hash: string): string | null {
  let link: string;
  try {
    link = decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return null;
  }
  return INTERVIEW_LINK.test(link) ? link : null;
}

/** Reads the `ribby://` link from the fragment (client only) and hands it to Ribby desktop. */
export function DesktopHandoff({
  text,
}: {
  text: {
    opening: string;
    body: string;
    open: string;
    noApp: string;
    invalidTitle: string;
    invalidBody: string;
  };
}) {
  const [link, setLink] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setLink(desktopLinkFromHash(window.location.hash));
  }, []);
  if (link === undefined) return null;
  if (link === null)
    return (
      <>
        <h1 className="mt-4 text-[22px] font-medium tracking-[-0.02em]">{text.invalidTitle}</h1>
        <p className="mt-2 text-[14px] text-muted">{text.invalidBody}</p>
      </>
    );
  return (
    <>
      <h1 className="mt-4 text-[22px] font-medium tracking-[-0.02em]">{text.opening}</h1>
      <p className="mt-2 text-[14px] text-muted">{text.body}</p>
      <OpenDesktopApp href={link} label={text.open} noAppLabel={text.noApp} />
    </>
  );
}
