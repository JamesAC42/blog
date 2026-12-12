import { SiteClient } from "@/client/SiteClient";
import { getHomeData } from "./data";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { SPRITE } from "./ornaments";

/* The public chrome: glyph sprite, header, registration marks, page, footer, global behaviour. */
export async function SiteShell({ children }: { children: React.ReactNode }) {
  const data = await getHomeData();
  return (
    <>
      <svg
        width="0"
        height="0"
        style={{ position: "absolute" }}
        aria-hidden="true"
        focusable="false"
        dangerouslySetInnerHTML={{ __html: SPRITE }}
      />
      <Header data={data} />
      <div className="reg" aria-hidden="true">
        <svg className="tl" viewBox="0 0 16 16"><use href="#gl-target" /></svg>
        <svg className="tr" viewBox="0 0 16 16"><use href="#gl-target" /></svg>
        <svg className="bl" viewBox="0 0 16 16"><use href="#gl-target" /></svg>
        <svg className="br" viewBox="0 0 16 16"><use href="#gl-target" /></svg>
      </div>
      {children}
      <Footer copy={data.copy} />
      <SiteClient />
    </>
  );
}
