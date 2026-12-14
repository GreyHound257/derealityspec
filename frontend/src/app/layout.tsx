import type { Metadata } from "next";
import { DM_Serif_Display, Outfit } from "next/font/google";
import "./globals.css";
import GlobalLoadingBar from "@/components/GlobalLoadingBar";

const dmSerif = DM_Serif_Display({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-dm-serif",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    (process.env.NEXT_PUBLIC_SITE_URL || "https://derealityspec.vercel.app").replace(/\/+$/, "")
  ),
  title: {
    default: "De Reality Spec — Premium Land Banking & Real Estate in Nigeria",
    template: "%s | De Reality Spec Ltd.",
  },
  description:
    "De Reality Spec Ltd. — Real Estate · Investment · Property Development. Verified land banking, C of O / Governor's Consent estates, and flexible plot allocation across Lagos and Ogun.",
  keywords: [
    "real estate",
    "land banking",
    "land for sale in Lagos",
    "property development Nigeria",
    "De Reality Spec",
    "verified plots",
  ],
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png" },
      { url: "/favicon.ico" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "De Reality Spec Ltd. — Premium Land Banking",
    description: "Verified, survey-backed land banking & real estate development in Nigeria.",
    siteName: "De Reality Spec Ltd.",
    locale: "en_NG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "De Reality Spec Ltd.",
    description: "Premium Land Banking & Real Estate Development in Nigeria",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${dmSerif.variable} ${outfit.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link rel="icon" href="/favicon.png" type="image/png" />
        <link rel="shortcut icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('drs-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}}catch(e){}`,
          }}
        />
      </head>
      <body>
        <GlobalLoadingBar />
        {children}
      </body>
    </html>
  );
}
