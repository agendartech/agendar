import "fastify"

declare module "fastify" {
  export interface FastifyRequest {
    getCurrentPartnerId(): Promise<string>
    getCurrentEstablishmentId(): Promise<{
      establishmentId: string
      partnerId: string
      /** Só quando a visão é do próprio profissional (sem agenda/caixa). */
      employeeId?: string
      /** Profissional logado, mesmo com a visão do salão todo. */
      actorEmployeeId?: string
      /** Acessos do profissional logado; ausente quando é o dono. */
      employeePermissions?: string[]
    }>
    getCurrentCustomerId(): Promise<string>
    getCurrentCustomerEstablishmentId(): Promise<{
      establishmentId: string
      customerId: string
    }>
    getActiveSubscription(): {
      id: string
      partnerId: string
      planId: string
      integrationSubscriptionId: string
      status: string
      currentPeriodEnd: Date
      cancelAtPeriodEnd: boolean | null
      endedAt: Date | null
      createdAt: Date
      updatedAt: Date | null
    }
    getCurrentEmployeeId(): Promise<string>
    getCurrentEmployeeEstablishmentId(): Promise<{
      employeeId: string
      establishmentId: string
      /** Vazio em GET /employee/me, que não confere permissão. */
      employeePermissions: string[]
    }>
    getCurrentAdminId(): string
    getCurrentAdminRole(): string | null
  }
}
