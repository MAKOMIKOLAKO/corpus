import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  checkApiRateLimit,
  checkAuthRateLimit,
  isAuthRateLimitPath,
} from "@/lib/rateLimit";

const PUBLIC_PAGE_EXACT = new Set([
  "/",
  "/login",
  "/signup",
  "/privacy",
  "/forgot-password",
  "/setup-username",
  "/sitemap.xml",
  "/robots.txt",
]);

const PUBLIC_PAGE_PREFIXES = [
  "/reset-password/",
  "/verify-email/",
];

function isPublicApiPath(pathname: string): boolean {
  return pathname.startsWith("/api/auth/");
}

function isPublicPagePath(pathname: string): boolean {
  if (PUBLIC_PAGE_EXACT.has(pathname)) return true;
  return PUBLIC_PAGE_PREFIXES.some((p) => pathname.startsWith(p));
}

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export default async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const ip = clientIp(req);

  if (req.method === "OPTIONS" && pathname.startsWith("/api")) {
    return NextResponse.next();
  }

  let token: { userId?: string; sub?: string } | any = null;
  try {
    token = (await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
      // Explicitly derive secureCookie so the correct cookie name
      // (__Secure-next-auth.session-token vs next-auth.session-token) is used
      // even when NEXTAUTH_URL is missing or mis-configured.
      secureCookie:
        process.env.NEXTAUTH_URL?.startsWith("https://") ??
        process.env.NODE_ENV === "production",
    })) as { userId?: string; sub?: string } | any;
  } catch (error) {
    if (error instanceof URIError) {
      console.error("[middleware] Failed to parse auth token - URI malformed (clearing cookie)");
      // Clear the malformed cookie by setting it to expire
      const response = NextResponse.next();
      response.cookies.delete("next-auth.session-token");
      response.cookies.delete("__Secure-next-auth.session-token");
      return response;
    } else {
      console.error("[middleware] Failed to parse auth token:", error);
      token = null;
    }
  }

  if (pathname.startsWith("/api")) {
    if (isAuthRateLimitPath(pathname)) {
      const { success } = checkAuthRateLimit(ip);
      if (!success) {
        return NextResponse.json(
          { error: "Too many attempts. Please try again later." },
          { status: 429 }
        );
      }
    }

    if (!pathname.startsWith("/api/auth/")) {
      const identifier =
        (typeof token?.userId === "string" && token.userId) ||
        (typeof token?.sub === "string" && token.sub) ||
        ip;
      const { success } = checkApiRateLimit(identifier);
      if (!success) {
        return NextResponse.json(
          { error: "Rate limit exceeded. Please slow down." },
          { status: 429 }
        );
      }
    }
  }

  if (isPublicPagePath(pathname)) {
    if ((pathname === "/login" || pathname === "/signup") && token) {
      return NextResponse.redirect(new URL("/library", req.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api")) {
    if (isPublicApiPath(pathname)) {
      return NextResponse.next();
    }
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.next();
  }

  if (!token) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", req.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    // Skip Next internals, metadata routes and public static files (logged-out
    // visitors were redirected to /login for /og-image.png, /icon.png, etc.).
    "/((?!api/|_next/static|_next/image|_next/webpack-hmr|favicon\\.ico|robots\\.txt|sitemap\\.xml|icons/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|avif|ico|txt|xml|webmanifest|woff2?|ttf|map)$).*)",
  ],
};
