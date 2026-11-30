import { NextResponse } from "next/server";
import { buildOpenApi } from "@/platform/openapi";
import { env } from "@/platform/env";

// Public: the API description (no data). Import it into Postman, Insomnia or any OpenAPI viewer.
export const GET = () => NextResponse.json(buildOpenApi(env().APP_ORIGIN), { headers: { "Cache-Control": "public, max-age=300" } });
