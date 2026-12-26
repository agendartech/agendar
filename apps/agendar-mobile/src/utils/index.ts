import { AxiosError } from "axios"

interface ApiErrorResult {
  error: string
}

export function handleApiError(err: unknown): ApiErrorResult {
  if (err instanceof AxiosError) {
    const message =
      err.response?.data?.message ?? "Erro inesperado no servidor."

    return {
      error: message,
    }
  }

  return {
    error: "Erro desconhecido. Tente novamente mais tarde.",
  }
}
