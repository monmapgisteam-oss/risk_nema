import { PORTAL_URL } from "@/lib/riskConfig";

/** Token lifetime asked from the portal (minutes). */
const EXPIRATION = 480;

/**
 * Sign in with an ArcGIS Enterprise (arcgis.ubhub.mn) account.
 *
 * The portal's /sharing/rest API sends no CORS headers for this site, so the
 * browser cannot ask it for a token itself: this handler does it server-side
 * and returns the token, bound to the page's origin (referer). The password
 * is only passed on to the portal; it is never stored or logged.
 */
export async function POST(request: Request) {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Хүсэлт буруу байна." }, { status: 400 });
  }
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password)
    return Response.json(
      { error: "Нэвтрэх нэр, нууц үгээ оруулна уу." },
      { status: 400 },
    );

  // The browser sends the token back to the ArcGIS server from this origin.
  const referer = request.headers.get("origin") ?? new URL(request.url).origin;

  let token: { token?: string; expires?: number; error?: unknown };
  try {
    const res = await fetch(`${PORTAL_URL}/sharing/rest/generateToken`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        username,
        password,
        client: "referer",
        referer,
        expiration: String(EXPIRATION),
        f: "json",
      }),
      cache: "no-store",
    });
    token = await res.json();
  } catch {
    return Response.json(
      { error: "ArcGIS сервертэй холбогдож чадсангүй." },
      { status: 502 },
    );
  }
  if (!token.token)
    return Response.json(
      { error: "Нэвтрэх нэр эсвэл нууц үг буруу байна." },
      { status: 401 },
    );

  // Who signed in (name shown in the header).
  let fullName = username;
  try {
    const self = await fetch(
      `${PORTAL_URL}/sharing/rest/community/self?f=json&token=${encodeURIComponent(token.token)}`,
      { headers: { referer }, cache: "no-store" },
    ).then((r) => r.json());
    if (typeof self.fullName === "string" && self.fullName) fullName = self.fullName;
  } catch {
    // The name is only cosmetic; the token is what matters.
  }

  return Response.json({
    username,
    fullName,
    token: token.token,
    expires: token.expires ?? Date.now() + EXPIRATION * 60_000,
  });
}
