import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getPresentationData } from "@/features/presentation/data";
import PresentationGlobe from "@/features/presentation/PresentationGlobe";
import PresentationMount from "@/features/presentation/PresentationMount";

/* Not in sitemap; not ported (mock only on this branch). */
export const metadata: Metadata = {
  title: "Presentation — Copernicus Sentinel Constellation",
  robots: { index: false, follow: false },
};

async function PresentationContent() {
  await connection();
  const now = new Date();
  const data = await getPresentationData(now);

  return (
    <PresentationGlobe
      today={data.today}
      yesterday={data.yesterday}
      keyFigures={data.keyFigures}
      dayKey={data.dayKey}
      nowMs={data.nowMs}
    />
  );
}

export default function PresentationPage() {
  return (
    <>
      <PresentationMount />
      <Suspense>
        <PresentationContent />
      </Suspense>
    </>
  );
}
