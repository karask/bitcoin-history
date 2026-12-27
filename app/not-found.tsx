import type { Metadata } from "next";
import Link from "@/components/SiteLink";
import SiteHeader from "@/components/SiteHeader";
import { sitePath } from "@/lib/site-path";

export const metadata: Metadata = { title: "Page not found — Bitcoin Timechain" };

/**
 * Pages are published as `events/<slug>.html`, which GitHub Pages serves without a trailing
 * slash only. A link that gained one lands here, so drop it and try again before anything paints.
 */
const dropTrailingSlash = `(function(){var p=location.pathname,b=${JSON.stringify(sitePath("/"))};if(p.length>b.length&&p.slice(-1)==="/")location.replace(p.replace(/\\/+$/,"")+location.search+location.hash)})()`;

export default function NotFound() {
  return <main className="not-found">
    <script dangerouslySetInnerHTML={{ __html: dropTrailingSlash }} />
    <SiteHeader />
    <section>
      <p className="eyebrow">404 · NO SUCH BLOCK</p>
      <h1>This page isn’t in the chain.</h1>
      <p>The address may be mistyped, or the record may have moved. Every event is still in the timeline.</p>
      <div className="hero-actions">
        <Link className="ride-button" href={sitePath("/#events")}><span>Browse the timeline</span></Link>
        <Link className="browse-events" href={sitePath("/present")}>Start the 3D ride <span aria-hidden="true">→</span></Link>
      </div>
    </section>
  </main>;
}
