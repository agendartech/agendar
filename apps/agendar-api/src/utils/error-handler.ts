import type { FastifyInstance } from "fastify"
import { ZodError } from "zod"
import { BadRequestError } from "@/routes/_erros/bad-request-error"
import { ForbiddenError } from "@/routes/_erros/forbidden-request-error"
import { TooManyRequestsError } from "@/routes/_erros/too-many-requests-error"
import { UnauthorizedError } from "@/routes/_erros/unauthorized-error"

type FastifyErrorHandler = FastifyInstance["errorHandler"]

export const errorHandler: FastifyErrorHandler = (error, _, reply) => {
  if (error instanceof ZodError) {
    return reply.status(400).send({
      message: "Validation error",
      errors: error.flatten().fieldErrors,
    })
  }
  if (error instanceof BadRequestError) {
    return reply.status(400).send({
      message: error.message,
    })
  }
  if (error instanceof ForbiddenError) {
    return reply.status(403).send({
      message: error.message,
    })
  }
  if (error instanceof UnauthorizedError) {
    return reply.status(401).send({
      message: error.message,
    })
  }
  if (error instanceof TooManyRequestsError) {
    return reply.status(429).send({
      message: error.message,
    })
  }
  console.error(error)
  return reply.status(500).send({ message: "Internal server error" })
}
