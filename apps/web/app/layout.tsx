import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@reclaim/ui";
import "./globals.css";
import { Footer } from "./_components/Footer";
import { MotionProvider } from "./_components/MotionProvider";
import { Nav } from "./_components/Nav";
import { WalletProvider } from "./_components/Wallet";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Reclaim: your storage deposit is yours", template: "%s · Reclaim" },
  description: "See where your Gno.land storage deposits are locked, stop others taking them, and get them back.",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icon-512.png", sizes: "512x512" }],
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#0b0b0b", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="tone-light flex min-h-screen flex-col">
        <a href="#main" className="sr-only z-[70] rounded bg-white px-4 py-2 font-bold text-black focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
          Skip to content
        </a>
        <MotionProvider>
        <ToastProvider>
          <WalletProvider>
            <Nav />
            <main id="main" className="flex-1">
              {children}
            </main>
            <Footer />
          </WalletProvider>
        </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
