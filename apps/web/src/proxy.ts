import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const response = await fetch(
    `${process.env.API_ORIGIN}/api/auth/get-session`,
    { headers: { cookie: request.headers.get("cookie") ?? "" } },
  );
  if (!response.ok) {
    throw new Error(`The session check answered ${response.status}`);
  }
  if ((await response.json()) === null) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
}

// Every page is private unless it is listed here. The dot covers the transport routes of the
// listed pages, such as /sign-in.rsc.
export const config = {
  matcher: "/((?!api/|_next/|favicon\\.ico$|sign-(?:in|up)(?:$|\\.)).*)",
};
