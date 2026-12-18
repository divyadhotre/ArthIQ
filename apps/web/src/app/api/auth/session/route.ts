import { NextRequest, NextResponse } from "next/server";

const REFRESH_COOKIE_NAME = "arthiq_rt";

function getBackendBaseUrl(): string {
  return (
    process.env.API_INTERNAL_BASE_URL ??
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    "http://127.0.0.1:8000/api/v1"
  ).replace(/\/+$/, "");
}

function isSecureCookieRequest(req: NextRequest): boolean {
  const forwardedProto = req.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }
  return req.nextUrl.protocol === "https:" || process.env.NODE_ENV === "production";
}

function setNoStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function setRefreshCookie(req: NextRequest, response: NextResponse, refreshToken: string): void {
  response.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookieRequest(req),
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

function clearRefreshCookie(req: NextRequest, response: NextResponse): void {
  response.cookies.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookieRequest(req),
    path: "/",
    maxAge: 0,
  });
}

/**
 * Proxies login/register to FastAPI and keeps the refresh token strictly inside
 * an HttpOnly SameSite=Lax cookie (never exposed to browser JS or localStorage).
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json()) as {
    action?: "login" | "register" | "refresh";
    email?: string;
    password?: string;
    full_name?: string;
    persona_type?: string;
    timezone?: string;
    device_label?: string;
  };

  const backendBase = getBackendBaseUrl();
  const action = body.action ?? "refresh";

  if (action === "refresh") {
    const cookieToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
    if (!cookieToken) {
      return setNoStore(
        NextResponse.json({
          authenticated: false,
          access_token: null,
          user: null,
        }),
      );
    }
    const upstream = await fetch(`${backendBase}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refresh_token: cookieToken }),
    });
    const data = await upstream.json().catch(() => ({
      error: { code: "UPSTREAM_INVALID_RESPONSE", message: "Authentication upstream error." },
    }));
    if (!upstream.ok) {
      const res = NextResponse.json(data, { status: upstream.status });
      clearRefreshCookie(req, res);
      return setNoStore(res);
    }
    const res = NextResponse.json({
      authenticated: true,
      access_token: data.access_token,
      expires_in: data.expires_in,
      user: data.user,
    });
    setRefreshCookie(req, res, data.refresh_token);
    return setNoStore(res);
  }

  const endpoint = action === "register" ? "/auth/register" : "/auth/login";
  const upstreamPayload =
    action === "register"
      ? {
          email: body.email ?? "",
          password: body.password ?? "",
          full_name: body.full_name ?? "",
          persona_type: body.persona_type ?? "individual",
          timezone: body.timezone ?? "Asia/Kolkata",
        }
      : {
          email: body.email ?? "",
          password: body.password ?? "",
          device_label: body.device_label ?? "Web Browser",
        };

  const upstream = await fetch(`${backendBase}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(upstreamPayload),
  });
  const data = await upstream.json().catch(() => ({
    error: { code: "UPSTREAM_INVALID_RESPONSE", message: "Authentication upstream error." },
  }));
  if (!upstream.ok) {
    return setNoStore(NextResponse.json(data, { status: upstream.status }));
  }

  const res = NextResponse.json(
    {
      access_token: data.access_token,
      expires_in: data.expires_in,
      user: data.user,
    },
    { status: upstream.status },
  );
  setRefreshCookie(req, res, data.refresh_token);
  return setNoStore(res);
}

/**
 * Revokes refresh session on FastAPI and clears the HttpOnly cookie.
 */
export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const cookieToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
  const authHeader = req.headers.get("Authorization");
  const revokeAll = req.nextUrl.searchParams.get("all") === "true";

  if (authHeader) {
    try {
      await fetch(`${getBackendBaseUrl()}/auth/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({
          refresh_token: cookieToken ?? null,
          revoke_all_sessions: revokeAll,
        }),
      });
    } catch {
      // Clear local session cookie even if backend logout request failed transiently
    }
  }

  const res = NextResponse.json({ message: "Logged out" });
  clearRefreshCookie(req, res);
  return setNoStore(res);
}
