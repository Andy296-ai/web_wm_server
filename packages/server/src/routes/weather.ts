import { WeatherQuerySchema } from "@webos-tide/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { WeatherError, getWeather } from "../services/weather.js";

function handleError(err: unknown, reply: FastifyReply): FastifyReply {
  if (err instanceof WeatherError) return reply.code(err.status).send({ error: err.message });
  throw err;
}

/** Proxies Open-Meteo (geocoding + forecast, no API key) so the browser doesn't need its own
 * outbound fetch to a third party and results get server-side cached — see docs/decisions.md. */
export function registerWeatherRoutes(app: FastifyInstance): void {
  app.get("/api/weather", async (request, reply) => {
    const parsed = WeatherQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    try {
      return await getWeather(parsed.data.location);
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
