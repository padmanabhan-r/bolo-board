// Sign-in with Google, and the signed cookie that remembers it. Google is asked for a name, an email address and a
// picture, and nothing else.
const encoder = new TextEncoder();
const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(24)));

async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
export async function sameSecret(secret: string, a: string, b: string): Promise<boolean> {
  return same(await hmac(secret, a), await hmac(secret, b));
}

/** A one-way code for whoever this is, so minutes stay with an email address after the address itself is deleted. */
export const subjectFor = (secret: string, account: string) => hmac(secret, `subject:${account}`);

async function seal(secret: string, value: string, seconds: number): Promise<string> {
  const body = `${value}.${Math.floor(Date.now() / 1000) + seconds}`;
  return `${body}.${await hmac(secret, body)}`;
}
async function unseal(secret: string, sealed: string | undefined): Promise<string | null> {
  const [value, until, signature] = (sealed ?? "").split(".");
  if (!value || !until || !signature || !same(signature, await hmac(secret, `${value}.${until}`))) return null;
  return Number(until) > Date.now() / 1000 ? value : null;
}

const cookies = (request: Request) =>
  Object.fromEntries((request.headers.get("cookie") ?? "").split(/;\s*/).map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)]));
const cookie = (name: string, value: string, seconds: number, origin: string) =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${origin.startsWith("https:") ? "; Secure" : ""}`;

const MONTH = 30 * 24 * 3600;
export const sessionCookie = async (secret: string, personId: string, origin: string) => cookie("bolo", await seal(secret, personId, MONTH), MONTH, origin);
export const noSession = (origin: string) => cookie("bolo", "", 0, origin);
export const whoIs = (request: Request, secret: string) => unseal(secret, cookies(request)["bolo"]);

export interface Google {
  clientId: string;
  clientSecret: string;
  origin: string;
  secret: string;
  request?: typeof fetch;
}
const redirectUri = (origin: string) => `${origin}/api/auth/callback`;

export async function startGoogle({ clientId, origin, secret }: Google): Promise<Response> {
  const state = random();
  const verifier = random() + random();
  const challenge = base64url(await crypto.subtle.digest("SHA-256", encoder.encode(verifier)));
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  const headers = new Headers({ location: `https://accounts.google.com/o/oauth2/v2/auth?${query}` });
  headers.append("set-cookie", cookie("bolo_state", await seal(secret, `${state}~${verifier}`, 600), 600, origin));
  return new Response(null, { status: 302, headers });
}

/** Swaps Google's code for the person's details. Null when anything does not add up, or Google has not checked the email address. */
export async function finishGoogle(request: Request, google: Google): Promise<{ name: string; email: string; picture: string } | null> {
  const query = new URL(request.url).searchParams;
  const [state, verifier] = ((await unseal(google.secret, cookies(request)["bolo_state"])) ?? "").split("~");
  const code = query.get("code");
  if (!code || !state || !verifier || !same(query.get("state") ?? "", state)) return null;

  const send = google.request ?? fetch;
  const res = await send("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: redirectUri(google.origin),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  if (!res.ok) return null;
  // The token comes straight from Google over HTTPS, so its contents can be read without checking a signature.
  const { id_token } = (await res.json()) as { id_token?: string };
  const payload = id_token?.split(".")[1];
  if (!payload) return null;
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
  const issued = claims["iss"] === "https://accounts.google.com" || claims["iss"] === "accounts.google.com";
  if (!issued || claims["aud"] !== google.clientId || typeof claims["email"] !== "string" || claims["email_verified"] !== true || Number(claims["exp"]) < Date.now() / 1000) return null;
  const text = (name: string) => (typeof claims[name] === "string" ? claims[name] : "");
  return { name: text("name"), email: claims["email"].toLowerCase(), picture: text("picture") };
}
