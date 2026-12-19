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
  if (process.env.AUTH_COOKIE_SECURE === "true") {
    return true;
  }
  const forwardedProto = req.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }
  return req.nextUrl.protocol === "https:";
}

async function parseUpstreamJson(upstream: Response): Promise<Record<string, unknown> | null> {
  const raw = await upstream.text();
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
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
  let body: {
    action?: "login" | "register" | "refresh";
    email?: string;
    password?: string;
    full_name?: string;
    persona_type?: string;
    timezone?: string;
    device_label?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return setNoStore(
      NextResponse.json(
        { error: { code: "INVALID_REQUEST", message: "Invalid JSON request body." } },
        { status: 400 },
      ),
    );
  }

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
    let upstream: Response;
    try {
      upstream = await fetch(`${backendBase}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refresh_token: cookieToken }),
      });
    } catch {
      return setNoStore(
        NextResponse.json(
          {
            error: {
              code: "BACKEND_UNAVAILABLE",
              message: "Authentication service is temporarily unreachable.",
            },
          },
          { status: 503 },
        ),
      );
    }

    const data =
      (await parseUpstreamJson(upstream)) ?? {
        error: { code: "UPSTREAM_INVALID_RESPONSE", message: "Authentication upstream error." },
      };
    if (!upstream.ok) {
      const res = NextResponse.json(data, { status: upstream.status });
      if (upstream.status === 401 || upstream.status === 403) {
        clearRefreshCookie(req, res);
      }
      return setNoStore(res);
    }
    const refreshToken = typeof data.refresh_token === "string" ? data.refresh_token : null;
    if (typeof data.access_token !== "string" || !refreshToken) {
      return setNoStore(
        NextResponse.json(
          {
            error: {
              code: "UPSTREAM_INVALID_RESPONSE",
              message: "Authentication service returned an incomplete session.",
            },
          },
          { status: 502 },
        ),
      );
    }
    const res = NextResponse.json({
      authenticated: true,
      access_token: data.access_token,
      expires_in: data.expires_in,
      user: data.user,
    });
    setRefreshCookie(req, res, refreshToken);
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

  let upstream: Response;
  try {
    upstream = await fetch(`${backendBase}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(upstreamPayload),
    });
  } catch {
    return setNoStore(
      NextResponse.json(
        {
          error: {
            code: "BACKEND_UNAVAILABLE",
            message:
              "Unable to reach the ArthIQ backend server. Please verify the API service is running.",
          },
        },
        { status: 503 },
      ),
    );
  }

  const data =
    (await parseUpstreamJson(upstream)) ?? {
      error: {
        code: "UPSTREAM_INVALID_RESPONSE",
        message: "Authentication service returned an unexpected response.",
      },
    };
  if (!upstream.ok) {
    return setNoStore(NextResponse.json(data, { status: upstream.status }));
  }
  if (typeof data.access_token !== "string" || typeof data.refresh_token !== "string") {
    return setNoStore(
      NextResponse.json(
        {
          error: {
            code: "UPSTREAM_INVALID_RESPONSE",
            message: "Authentication service returned an incomplete session.",
          },
        },
        { status: 502 },
      ),
    );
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
