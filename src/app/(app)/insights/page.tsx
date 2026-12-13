import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/ui/States";
import { InsightsScreen } from "@/insights/InsightsScreen";
import { SeedQueries } from "@/insights/SeedQueries";
import { insightsSeed } from "@/insights/seed";
import { SUPABASE_URL } from "@/lib/env";

export const metadata: Metadata = { title: "Insights" };

/**
 * The public views (?as=<handle>, ?view=all) are read on the server and arrive in the HTML: the
 * dashboard and the taste map paint before any JS runs (insights/seed.ts). The static shell around
 * them is prerendered and sent at once.
 *
 * EARLY_FETCH covers what the server left out (slower than its budget): it starts those reads while
 * the JS bundles download and parse (on a phone that is seconds):
 * the same /api/insights URLs `read` in insights/api.ts builds, for the public views a URL names
 * (?as=<handle> or ?view=all, all-time window). `read` adopts each promise once; nothing else does.
 * An owner's own view (self=1) builds a different URL, so it simply misses and fetches as before.
 */
const EARLY_FETCH = `(function(){try{
var s=new URLSearchParams(location.search),a=(s.get("as")||"").toLowerCase(),w=s.get("window");
if(w&&w!=="all")return;if(!a&&s.get("view")!=="all")return;
var d=s.get("drop"),t=s.get("type"),store=window.__insightsEarly={};
["overview","pulse","cards","map"].concat(a?["contributors"]:[]).forEach(function(fn){
var q=new URLSearchParams({fn:fn});if(a)q.set("owner",a);if(d)q.set("drop",d);if(t)q.set("type",t);
var u="/api/insights?"+q.toString();
store[u]=fetch(u).then(function(r){return r.status===503?fetch(u):r}).then(function(r){return r.json().then(function(b){return{ok:r.ok,body:b}},function(){return{ok:false,body:null}})});
store[u].catch(function(){});
});}catch(e){}})();`;

export default function InsightsPage({ searchParams }: PageProps<"/insights">) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: EARLY_FETCH }} />
      <Suspense fallback={<ScreenSkeleton />}>
        {/* Session and owned-Drop reads go straight to Supabase: open that connection early. */}
        {SUPABASE_URL ? <link rel="preconnect" href={SUPABASE_URL} crossOrigin="anonymous" /> : null}
        <SeededInsights searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SeededInsights({ searchParams }: { searchParams: PageProps<"/insights">["searchParams"] }) {
  const seeds = await insightsSeed(await searchParams);
  return (
    <SeedQueries seeds={seeds}>
      <InsightsScreen />
    </SeedQueries>
  );
}
