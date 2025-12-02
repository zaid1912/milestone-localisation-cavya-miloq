import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import {isMarketingRole, isUserSuperAdmin} from "@/utils/auth";

// Middleware entry point
export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith("/api/auth/login")) {
    return NextResponse.next();
  }

  // Define admin-only routes
  const adminOnlyRoutes = [
    "/api/prompts",
    "/usage",
    "/usage/details",
    "/api/user-dashboard",
    "/api/admin",
  ];
  const isAdminRoute = adminOnlyRoutes.some((route) =>
    pathname.startsWith(route)
  );

  if (isAdminRoute) {
    const isAdmin = await isUserSuperAdmin(request);
    const isMarketing = await isMarketingRole(request);
    if (!isAdmin && !isMarketing) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      return NextResponse.redirect(url);
    }
  }

  // Handle authentication with updateSession
  const response = await updateSession(request);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon3.png|api/stripe/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
