import { Nunito, Roboto_Mono } from "next/font/google";
import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

// Duolingo-inspired tactile typography: friendly rounded Nunito for UI +
// Roboto Mono (tabular-nums) for every time/date/countdown.
const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const robotoMono = Roboto_Mono({
  variable: "--font-roboto-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Absolute URL base for Open Graph/Twitter metadata. The Vercel production
// URL env resolves automatically; NEXT_PUBLIC_SITE_URL overrides it (set it
// in Vercel env vars if a custom domain is attached later).
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "https://plandulu-one.vercel.app");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "PlanDulu",
    template: "%s · PlanDulu",
  },
  description:
    "Paste your assignment brief. PlanDulu fits the work into your real free time.",
  applicationName: "PlanDulu",
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    siteName: "PlanDulu",
    title: "PlanDulu",
    description:
      "Paste your assignment brief. PlanDulu fits the work into your real free time.",
    url: "/",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "PlanDulu — assignments that fit your real free time",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "PlanDulu",
    description:
      "Paste your assignment brief. PlanDulu fits the work into your real free time.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: [
      { url: "/plandulu-logo.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PlanDulu",
    // iOS launch images: the manifest splash only covers Android — installed
    // PWAs on iPhone need per-device apple-touch-startup-image links or they
    // launch to a white flash. Portrait sizes for modern iPhones (@3x notch
    // / Dynamic Island + the @2x classics).
    startupImage: [
      {
        media:
          "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
        url: "/apple-splash-1290x2796.png",
      },
      {
        media:
          "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)",
        url: "/apple-splash-1284x2778.png",
      },
      {
        media:
          "(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3)",
        url: "/apple-splash-1206x2622.png",
      },
      {
        media:
          "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
        url: "/apple-splash-1179x2556.png",
      },
      {
        media:
          "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
        url: "/apple-splash-1170x2532.png",
      },
      {
        media:
          "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)",
        url: "/apple-splash-1125x2436.png",
      },
      {
        media:
          "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2)",
        url: "/apple-splash-828x1792.png",
      },
      {
        media:
          "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)",
        url: "/apple-splash-750x1334.png",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0E6B53",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${nunito.variable} ${robotoMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-background text-foreground font-sans"
      >
        {/* Apply the animations toggle BEFORE first paint so motion never
            kicks in unexpectedly when disabled. Reads the localStorage prefs
            key directly during HTML parse. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var p=JSON.parse(localStorage.getItem("plandulu-prefs-v1")||"{}");if(p.animations===false){document.documentElement.dataset.animations="off"}}catch(e){}})();',
          }}
        />
        {children}
        {/* Non-blocking status feedback ("Copied for WhatsApp", "Re-planned").
            Themed to the locked palette in globals.css. */}
        <Toaster position="bottom-center" offset={84} duration={2500} />
      </body>
    </html>
  );
}
