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

export const metadata: Metadata = {
  title: {
    default: "PlanDulu",
    template: "%s · PlanDulu",
  },
  description:
    "Paste your assignment brief. PlanDulu fits the work into your real free time.",
  applicationName: "PlanDulu",
  manifest: "/manifest.webmanifest",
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
