import type { Metadata, Viewport } from "next";
import { getCopy } from "@/lib/content/site";
import "@/styles/base.css";

// Every page reads its content from the database at request time.
export const dynamic = "force-dynamic";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://jamescrovo.com";

export async function generateMetadata(): Promise<Metadata> {
  const { text } = await getCopy();
  const title = text.title;
  const description = text.desc || undefined;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: `%s · ${title}` },
    description,
    openGraph: { title, description, type: "website", siteName: title },
    alternates: { types: { "application/rss+xml": "/rss.xml" } },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1211" },
  ],
};

// Runs before first paint so a saved theme never flashes the other one.
const THEME_BOOT = `try{var d=document.documentElement,t=localStorage.getItem("theme");if(t==="dark"||t==="light")d.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
