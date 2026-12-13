import type { Metadata } from "next";
import { Geist_Mono, Noto_Sans_Arabic, Space_Grotesk } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { getLocale } from "@/i18n/get-locale";
import { I18nProvider } from "@/i18n/provider";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const notoArabic = Noto_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ConsoliQ",
  description: "Audit-ready financial consolidation and group reporting",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className={`${spaceGrotesk.variable} ${notoArabic.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <I18nProvider locale={locale}>{children}</I18nProvider>
        <Toaster richColors position={locale === "ar" ? "top-left" : "top-right"} />
      </body>
    </html>
  );
}
