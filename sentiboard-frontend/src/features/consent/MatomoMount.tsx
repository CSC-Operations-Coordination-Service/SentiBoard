/* Decides at request time whether Matomo is active. The root layout is prerendered, so reading
   env vars there freezes them at build time; connection() defers this component to the request
   instead — same pattern as ChatMount. The layout wraps it in <Suspense fallback={null}>. */

import { connection } from "next/server";
import MatomoClient from "./MatomoClient";
import MatomoPageTracker from "./MatomoPageTracker";

export default async function MatomoMount() {
  await connection();
  const url = process.env.MATOMO_URL;
  const siteId = process.env.MATOMO_SITE_ID;
  if (!url || !siteId) return null;
  return (
    <>
      <MatomoClient url={url} siteId={siteId} />
      <MatomoPageTracker />
    </>
  );
}
