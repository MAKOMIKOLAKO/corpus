import type { Metadata } from "next";
import Link from "next/link";
import { Plus, BookOpen, Layers, GraduationCap } from "lucide-react";
import SoftwareApplicationJsonLd from "@/components/SoftwareApplicationJsonLd";
import WebSiteJsonLd from "@/components/WebSiteJsonLd";
import OrganizationJsonLd from "@/components/OrganizationJsonLd";
import { LandingHeader, Reveal } from "./LandingPageClient";

export const revalidate = 3600; // Revalidate every hour

export const metadata: Metadata = {
  title: 'Corpus — Collaborative Research Platform for Academics',
  description: 'Corpus automatically tracks new research papers from your favorite journals. Get a daily feed with summaries so you never miss important research in your field.',
  alternates: {
    canonical: 'https://usecorpus.app',
  },
};

const GRAIN_BG = `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E")`;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f0ede4] text-[#1e2d27] font-sans antialiased selection:bg-[#c96442]/20 selection:text-[#1e2d27] transition-colors duration-300">
      <SoftwareApplicationJsonLd />
      <WebSiteJsonLd />
      <OrganizationJsonLd />

      {/* Dynamic Grain Background */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.03] mix-blend-overlay z-0"
        style={{ backgroundImage: GRAIN_BG }}
        aria-hidden
      />

      <LandingHeader />

      <main className="relative z-10">
        {/* 1. Hero Section */}
        <section className="relative flex min-h-screen flex-col justify-center overflow-hidden pt-24 pb-16">
          <div className="mx-auto max-w-6xl px-4 flex flex-col items-center text-center">
            <Reveal onMount durationMs={400} className="max-w-2xl">
              <h1 className="text-[3.25rem] sm:text-[4rem] leading-[1.10] font-serif font-medium text-[#1e2d27] tracking-tight transition-colors">
                Keep track of everything you&apos;ve read — before it slips away.
              </h1>
              <p className="mt-6 text-[1.06rem] sm:text-[1.25rem] leading-[1.60] text-[#4a5e56] transition-colors">
                Corpus organizes your papers and sources into collections, then recommends what to read next based on your library as a whole — not one-off paper matching. It&apos;s not another discovery engine; it&apos;s a place to keep what you&apos;ve already found and build on it.
              </p>
              <div className="mt-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-4">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-[8px] px-[16px] py-[12px] text-[16px] font-medium text-[#f7f4ee] bg-[#c96442] shadow-[0_0_0_1px_#c96442] transition-colors hover:bg-[#d97757] hover:shadow-[0_0_0_1px_#d97757]"
                >
                  Try Corpus free
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-[8px] px-[16px] py-[12px] text-[16px] font-medium text-[#2d3d36] bg-[#e2ddd4] shadow-[0_0_0_1px_#ccc8bc] transition hover:text-[#1e2d27] hover:shadow-[0_0_0_1px_#b8c4be]"
                >
                  Sign in
                </Link>
              </div>
              <p className="mt-4 text-[13px] text-[#7a8e86] transition-colors">
                Free for researchers and students — donation-supported, no premium tier.
              </p>
            </Reveal>
          </div>
        </section>

        {/* 2. Feature Highlights */}
        <section className="py-24 border-y border-[#e8e4d8] bg-[#f0ede4] transition-colors">
          <div className="mx-auto max-w-6xl px-4 grid gap-8 sm:grid-cols-2">
            {[
              { title: "Add anything", desc: "Paste a DOI, URL, or title. Corpus pulls the metadata automatically.", icon: <Plus className="w-5 h-5" /> },
              { title: "Track your reading", desc: "Mark entries as Unread, In Progress, or Completed. See your queue at a glance.", icon: <BookOpen className="w-5 h-5" /> },
              { title: "Organize into collections", desc: "Group papers and articles into named collections. Find anything instantly.", icon: <Layers className="w-5 h-5" /> },
              { title: "Built for researchers", desc: "Designed for students and academics who read a lot and need to stay organized.", icon: <GraduationCap className="w-5 h-5" /> },
            ].map((feature, i) => (
              <Reveal
                key={feature.title}
                delayMs={i * 50}
                className="rounded-[16px] border border-[#e8e4d8] bg-[#f7f4ee] p-8 hover:bg-[#e8e4d8] transition duration-300 shadow-[rgba(0,0,0,0.05)_0px_4px_24px]"
              >
                <div className="w-10 h-10 rounded-[8px] bg-[#f7f4ee] border border-[#e8e4d8] flex items-center justify-center text-[#c96442] shadow-[0_0_0_1px_#e8e4d8] mb-6 transition-colors">
                  {feature.icon}
                </div>
                <h3 className="text-[1.3rem] font-serif font-medium text-[#1e2d27] mb-3 transition-colors">{feature.title}</h3>
                <p className="text-[16px] text-[#4a5e56] leading-[1.60] transition-colors">{feature.desc}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* 3. Tagline Section */}
        <section className="py-32 bg-[#f7f4ee] overflow-hidden transition-colors">
          <div className="mx-auto max-w-6xl px-4">
            <Reveal className="text-center">
              <h2 className="text-[2rem] sm:text-[2.3rem] font-serif font-medium text-[#1e2d27] transition-colors">Read more. Forget less.</h2>
              <p className="mt-6 text-[1.06rem] text-[#4a5e56] transition-colors">
                Corpus keeps your reading list organized so you can focus on the work.
              </p>
            </Reveal>
          </div>
        </section>

        {/* 4. Footer CTA */}
        <section className="py-32 bg-[#f0ede4] text-center px-4 transition-colors">
          <div className="mx-auto max-w-2xl">
            <Reveal>
              <h2 className="text-[2.3rem] sm:text-[3.25rem] font-serif font-medium text-[#1e2d27] leading-[1.10] mb-10 transition-colors">
                Start building your library.
              </h2>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-[12px] px-[24px] py-[16px] text-[16px] font-medium text-[#f7f4ee] bg-[#c96442] shadow-[0_0_0_1px_#c96442] hover:bg-[#d97757] hover:shadow-[0_0_0_1px_#d97757] transition-colors"
              >
                Get started free
              </Link>
            </Reveal>
          </div>
        </section>

      </main>

      <footer className="border-t border-[#e8e4d8] bg-[#f0ede4] py-12 transition-colors">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 sm:flex-row">
          <div className="flex flex-col items-center gap-2 sm:items-start text-center sm:text-left">
            <span className="text-[1.06rem] font-serif font-medium text-[#1e2d27] transition-colors">Corpus</span>
            <p className="text-[14px] font-sans text-[#7a8e86] transition-colors">© {new Date().getFullYear()} Corpus. All rights reserved.</p>
          </div>
          <Link href="/privacy" className="text-[14px] font-sans text-[#7a8e86] hover:text-[#4a5e56] transition-colors">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </div>
  );
}
