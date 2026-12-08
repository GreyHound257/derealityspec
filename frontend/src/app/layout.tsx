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
  title: "De Reality Spec — Premium Land Banking",
  description:
    "De Reality Spec Ltd. — Real Estate · Investment · Property Development. Premium land banking, estate management, and investment opportunities.",
  keywords: ["real estate", "land banking", "property development", "Nigeria", "De Reality Spec"],
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png" },
    ],
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
  openGraph: {
    title: "De Reality Spec Ltd.",
    description: "Premium Land Banking & Real Estate Development in Nigeria",
    siteName: "De Reality Spec",
    locale: "en_NG",
    type: "website",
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
