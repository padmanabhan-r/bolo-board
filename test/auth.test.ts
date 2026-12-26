import { expect, test } from "vitest";
import { finishGoogle, startGoogle, subjectFor, type Google } from "../worker/auth";

const google: Google = { clientId: "client", clientSecret: "hidden", origin: "https://bolo.test", secret: "s" };
const token = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
const good = { iss: "https://accounts.google.com", aud: "client", sub: "123", exp: Date.now() / 1000 + 60, name: "ஆஷா குமார்", email: "Asha@example.com", email_verified: true };

async function signIn(claims: object, change: (state: string) => string = (s) => s) {
  const start = await startGoogle(google);
  const sent = new URL(start.headers.get("location")!);
  const cookie = start.headers.get("set-cookie")!.split(";")[0]!;
  const bodies: URLSearchParams[] = [];
  const request = (async (_url: string, init: RequestInit) => {
    bodies.push(init.body as URLSearchParams);
    return Response.json({ id_token: token(claims) });
  }) as unknown as typeof fetch;
  const back = new Request(`https://bolo.test/api/auth/callback?code=abc&state=${change(sent.searchParams.get("state")!)}`, { headers: { cookie } });
  return { person: await finishGoogle(back, { ...google, request }), sent, bodies };
}

test("Google is asked for a name, an email address and nothing more", async () => {
  const { sent, person, bodies } = await signIn(good);
  expect(sent.searchParams.get("scope")).toBe("openid email profile");
  expect(sent.searchParams.get("redirect_uri")).toBe("https://bolo.test/api/auth/callback");
  expect(sent.toString()).not.toContain("hidden");
  expect(bodies[0]!.get("code_verifier")).toBeTruthy();
  expect(person).toEqual({ name: "ஆஷா குமார்", email: "asha@example.com", picture: "" });
});

test.each([
  ["a sign-in that this browser did not start", good, () => "other"],
  ["a token made for another app", { ...good, aud: "someone-else" }, undefined],
  ["a token from someone other than Google", { ...good, iss: "https://evil.test" }, undefined],
  ["an old token", { ...good, exp: 1 }, undefined],
  ["an email address Google has not checked", { ...good, email_verified: false }, undefined],
  ["an account without an email address", { ...good, email: undefined }, undefined],
])("%s is refused", async (_name, claims, change) => {
  expect((await signIn(claims, change)).person).toBeNull();
});

test("the stored code does not reveal the email address", async () => {
  const code = await subjectFor("s", "email:asha@example.com");
  expect(code).not.toContain("asha");
  expect(code).toBe(await subjectFor("s", "email:asha@example.com"));
});
