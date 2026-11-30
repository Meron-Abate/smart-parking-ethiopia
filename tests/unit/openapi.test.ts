import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApi, ENDPOINTS } from "@/platform/openapi";

const API = join(process.cwd(), "src", "app", "api");
function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? routeFiles(p) : n === "route.ts" ? [p] : [];
  });
}

describe("API documentation", () => {
  it("documents every route handler (and nothing that doesn't exist)", () => {
    const actual = routeFiles(API)
      .filter((f) => !f.includes(`${sep}openapi.json${sep}`))
      .flatMap((f) => {
        const path = "/api/" + relative(API, f).split(sep).slice(0, -1).join("/");
        const methods = [...readFileSync(f, "utf8").matchAll(/export (?:const|(?:async )?function) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]!.toLowerCase());
        return methods.map((m) => `${m} ${path}`);
      })
      .sort();
    const documented = ENDPOINTS.map((e) => `${e.method} ${e.path}`).sort();
    expect(documented).toEqual(actual);
  });

  it("produces a valid-looking OpenAPI 3.1 document from the real schemas", () => {
    const doc = buildOpenApi("http://localhost:3000");
    expect(doc.openapi).toBe("3.1.0");
    const reserve = doc.paths["/api/reservations"]!.post as { requestBody: { content: { "application/json": { schema: { properties: Record<string, unknown>; required: string[] } } } } };
    const schema = reserve.requestBody.content["application/json"].schema;
    expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(["facilityId", "vehicleId", "startAt", "durationMinutes"]));
    expect(schema.required).toEqual(expect.arrayContaining(["facilityId", "vehicleId", "startAt", "durationMinutes"]));
    const discover = doc.paths["/api/parking/discover"]!.get as { parameters: { name: string }[] };
    expect(discover.parameters.map((p) => p.name)).toEqual(expect.arrayContaining(["lat", "lng", "radius"]));
    expect(doc.paths["/api/reservations/{id}/pay"]).toBeDefined();
  });
});
