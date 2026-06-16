// Augmentación de tipos de Fastify y plugins para el proyecto Fila Digital

import { JWTPayload, RequestContext } from "./index";

// Declara la forma del payload JWT para @fastify/jwt
declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: JWTPayload;
    user: JWTPayload;
  }
}

declare module "fastify" {
  interface FastifyInstance {
    // Método authenticate agregado por @fastify/jwt
    authenticate: (
      request: import("fastify").FastifyRequest,
      reply: import("fastify").FastifyReply
    ) => Promise<void>;
  }

  interface FastifyRequest {
    // Contexto de request personalizado (usuario autenticado + sede)
    context?: RequestContext;
  }
}
