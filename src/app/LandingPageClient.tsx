"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export function LandingHeader() {
  const [navScrolled, setNavScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${navScrolled ? "bg-[#f0ede4]/80 backdrop-blur-md border-b border-[#e8e4d8]" : "bg-transparent border-transparent"
        }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 relative z-10">
        <Link href="/" className="text-[1.3rem] font-medium tracking-tight font-serif text-[#1e2d27] flex items-center gap-2 transition-colors">
          Corpus
        </Link>
        <div className="hidden items-center gap-4 md:flex">
          <Link href="/privacy" className="text-[13px] text-[#7a8e86] transition-colors hover:text-[#4a5e56]">
            Privacy
          </Link>
          <Link href="/login" className="text-[15px] font-medium text-[#4a5e56] transition-colors hover:text-[#1e2d27]">
            Sign In
          </Link>
          <Link
            href="/login"
            className="rounded-[8px] px-4 py-2 text-[15px] font-medium text-[#2d3d36] bg-[#e2ddd4] shadow-[0_0_0_1px_#ccc8bc] hover:shadow-[0_0_0_1px_#b8c4be] transition-shadow duration-200"
          >
            Get Started
          </Link>
        </div>
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#e8e4d8] text-[#4a5e56] md:hidden"
          onClick={() => setMobileOpen((o) => !o)}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {mobileOpen ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /> : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
      </div>
      {mobileOpen && (
        <div className="border-t border-[#e8e4d8] bg-[#f0ede4]/95 px-4 py-4 backdrop-blur-md md:hidden relative z-10 transition-colors">
          <div className="flex flex-col gap-3">
            <Link href="/login" className="py-2 font-medium text-[#1e2d27] text-[15px]">Sign In</Link>
            <Link href="/login" className="rounded-lg py-2 text-center font-medium text-[#f7f4ee] bg-[#c96442] shadow-[0_0_0_1px_#c96442]">Get Started</Link>
            <Link href="/privacy" className="py-2 text-[13px] text-[#7a8e86]">Privacy</Link>
          </div>
        </div>
      )}
    </header>
  );
}

type RevealPhase = "hidden" | "entering" | "done";

const HIDDEN_STYLE: CSSProperties = { opacity: 0, transform: "translateY(15px)" };

/**
 * Lightweight replacement for framer-motion's fade-up (initial/animate/whileInView)
 * so the landing page does not ship the animation runtime. Inline transition styles
 * are dropped once the entrance finishes so the element's own hover transitions apply.
 */
export function Reveal({
  children,
  className,
  durationMs = 300,
  delayMs = 0,
  onMount = false,
}: {
  children: ReactNode;
  className?: string;
  durationMs?: number;
  delayMs?: number;
  onMount?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<RevealPhase>("hidden");

  useEffect(() => {
    if (onMount) {
      // Two frames so the hidden state is painted before transitioning (client-side navigations).
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setPhase("entering"));
      });
      return () => cancelAnimationFrame(frame);
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setPhase("entering");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPhase("entering");
          observer.disconnect();
        }
      },
      { rootMargin: "-50px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onMount]);

  useEffect(() => {
    if (phase !== "entering") return;
    const timer = setTimeout(() => setPhase("done"), durationMs + delayMs + 50);
    return () => clearTimeout(timer);
  }, [phase, durationMs, delayMs]);

  const timing = `${durationMs}ms cubic-bezier(0.42, 0, 0.58, 1) ${delayMs}ms`;
  const style: CSSProperties | undefined =
    phase === "hidden"
      ? HIDDEN_STYLE
      : phase === "entering"
        ? { opacity: 1, transform: "translateY(0px)", transition: `opacity ${timing}, transform ${timing}` }
        : undefined;

  return (
    <div ref={ref} className={className} style={style}>
      {children}
    </div>
  );
}
