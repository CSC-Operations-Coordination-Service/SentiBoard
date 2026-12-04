import { Suspense } from "react";
import { connection } from "next/server";
import { comingSoonMetadata } from "@/components/ComingSoon";
import { ROUTES } from "@/lib/routes";
import PageHeader from "@/components/PageHeader";
import SpaceBackdrop from "@/components/SpaceBackdrop";
import {
  AVAILABILITY_DESCRIPTION,
  AVAILABILITY_HERO_IMG,
  AVAILABILITY_SUBTITLE,
} from "@/features/availability/copy";
import Explorer from "@/features/availability/Explorer";
import AvailabilitySkeleton from "@/features/availability/AvailabilitySkeleton";
import { getDatatakes } from "@/features/availability/data";
import { computeDataWindow } from "@/features/availability/model";
import { parseView, viewDataRange } from "@/features/availability/url-state";
import s from "@/features/availability/availability.module.css";

// Not ported yet (docs/memory/HANDOFF.md). ROUTES.availability.ported = false.
export const metadata = comingSoonMetadata(ROUTES.availability);

// Async server component: opts into dynamic rendering via connection() so `now`
// is the actual request time, not the build-time snapshot. Loads only the 7-day blocks the view
// in the URL touches (range, offset or custom dates), cached per block; Explorer asks for other
// blocks through router.push. The key remounts Explorer when the range changes, so its state
// (view, zoom, animation) starts from the new URL and data.
async function AvailabilityData({
  searchParams,
}: {
  searchParams: PageProps<"/availability">["searchParams"];
}) {
  await connection();
  const now = new Date();
  const { windowStart, windowLast } = computeDataWindow(now);
  const range = viewDataRange(parseView(await searchParams), windowStart, windowLast);
  const result = await getDatatakes(range.from, range.to);
  const notice = result.ok
    ? undefined
    : result.kind === "unreachable"
      ? "Backend unreachable — datatake data could not be loaded."
      : "Could not load datatake data.";
  return (
    <Explorer
      key={`${range.from}/${range.to}`}
      datatakes={result.ok ? result.datatakes : []}
      dataFrom={range.from}
      dataTo={range.to}
      windowStart={windowStart}
      windowLast={windowLast}
      notice={notice}
    />
  );
}

export default function Page(props: PageProps<"/availability">) {
  return (
    <>
      <div className={s.headArt}>
        <PageHeader
          title="Data Availability"
          subtitle={AVAILABILITY_SUBTITLE}
          description={AVAILABILITY_DESCRIPTION}
          img={AVAILABILITY_HERO_IMG}
        />
      </div>

      <section className={s.page}>
        <SpaceBackdrop page={1} />
        {/* AvailabilityData calls connection() so it renders per-request, not at build time.
            Explorer reads useSearchParams(); Suspense is required for PPR prerendering. */}
        <Suspense fallback={<AvailabilitySkeleton />}>
          <AvailabilityData searchParams={props.searchParams} />
        </Suspense>
      </section>
    </>
  );
}
