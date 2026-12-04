import { createHash, timingSafeEqual } from "node:crypto";

// Outils communs aux routes appelées par cron-job.org avec un secret (/api/collect, /api/demo/reset).

export function readEnv(name: string): string | null {
  const value = process.env[name];
  return value ? value : null;
}

export function missingEnvResponse(name: string): Response {
  return Response.json({ error: `Variable d'environnement manquante : ${name}` }, { status: 500 });
}

// Les deux valeurs sont hachées avant la comparaison : timingSafeEqual exige deux tailles
// égales, et la durée ne révèle ainsi ni le secret ni sa longueur.
export function isAuthorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization");
  if (header === null) {
    return false;
  }
  const received = createHash("sha256").update(header).digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(received, expected);
}
