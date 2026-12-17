import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/login" || pathname.startsWith("/api/") ||
      pathname.startsWith("/_next/") || pathname === "/manifest.webmanifest" ||
      pathname === "/sw.js" || pathname === "/icon.svg" || pathname === "/offline") {
    return NextResponse.next();
  }
  // Fast presence check only; cryptographic verification is repeated by pages and APIs.
  if (!request.cookies.has("amin_session")) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
