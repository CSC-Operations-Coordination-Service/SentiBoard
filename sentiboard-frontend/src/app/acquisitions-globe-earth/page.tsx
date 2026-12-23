import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import PageHeader from "@/components/PageHeader";
import { SITE_NAME, ROUTES } from "@/lib/routes";
import { fmtDate } from "@/lib/missions";
import { getAcquisitions, loadAcquisitionPlanDays } from "@/features/acquisitions/data";
import { planFilesFromPlans } from "@/features/acquisitions/plan-filter";
import { adaptAcquisitions } from "@/features/acquisitions/adapter";
import { flattenPlanDays, resolveAcqDayWithPlans } from "@/features/acquisitions/acq-day-range";
import { parseAcqView } from "@/features/acquisitions/url-state";
import { SEO, ACQ_HERO_IMG, ACQ_TITLE, ACQ_SUBTITLE, AcquisitionsDescription } from "@/features/acquisitions/copy";
import AcquisitionsGlobe from "@/features/acquisitions/AcquisitionsGlobe";
import AcquisitionsSkeleton from "@/features/acquisitions/AcquisitionsSkeleton";
import { COPERNICUS_STATIONS } from "@/features/acquisitions/stations";

// Not ported yet (docs/memory/HANDOFF.md). ROUTES.acquisitionsEarth.ported = false.
export const metadata: Metadata = {
  title: SEO.title,
  description: SEO.description,
  robots: { index: false, follow: true },
  alternates: { canonical: ROUTES.acquisitionsEarth.path },
  openGraph: {
    siteName: SITE_NAME,
    title: SEO.title,
    description: SEO.description,
    type: "website",
    url: ROUTES.acquisitionsEarth.path,
    locale: "en_GB",
  },
  twitter: {
    card: "summary_large_image",
    site: "@sentinelonline_",
    creator: "@sentinelonline_",
    title: SEO.title,
    description: SEO.description,
  },
};

// Pattern from src/app/events/page.tsx:48,53 — PageProps["searchParams"] + reader(params)
async function AcquisitionsContent({
  searchParams,
}: {
  searchParams: PageProps<"/acquisitions-globe-earth">["searchParams"];
}) {
  // connection() opts into request-time rendering so now is the actual request time.
  await connection();
  const now = new Date();
  const nowMs = now.getTime();
  const todayKey = fmtDate(now);
  const params = await searchParams;
  const view = parseAcqView(params);
  const rawPlanDays = await loadAcquisitionPlanDays();
  const planDaysBySat = rawPlanDays !== null ? flattenPlanDays(rawPlanDays) : null;
  const dayKey = resolveAcqDayWithPlans(view.day, todayKey, planDaysBySat, view.satellite);
  const result = await getAcquisitions(dayKey);
  if (!result.ok) {
    const notice = result.kind === "unreachable"
      ? "Backend unreachable — acquisition data could not be loaded."
      : "Could not load acquisition data.";
    return (
      <AcquisitionsGlobe
        look="imagery"
        nowMs={nowMs}
        data={{ datatakes: [], stations: COPERNICUS_STATIONS }}
        notice={notice}
        dayKey={dayKey}
        todayKey={todayKey}
        planFiles={[]}
        planDaysBySat={planDaysBySat}
      />
    );
  }
  const data = adaptAcquisitions(result, nowMs);
  const planFiles = planFilesFromPlans(result.plans);
  return <AcquisitionsGlobe look="imagery" nowMs={nowMs} data={data} dayKey={dayKey} todayKey={todayKey} planFiles={planFiles} planDaysBySat={planDaysBySat} />;
}

export default function Page(props: PageProps<"/acquisitions-globe-earth">) {
  return (
    <>
      <PageHeader title={ACQ_TITLE} subtitle={ACQ_SUBTITLE} img={ACQ_HERO_IMG} desc={<AcquisitionsDescription />} />
      <Suspense fallback={<AcquisitionsSkeleton />}>
        <AcquisitionsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
