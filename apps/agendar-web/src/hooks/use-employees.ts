import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { createEmployee } from "@/http/employees/create-employee"
import { createEmployeeBlock } from "@/http/employees/create-employee-block"
import { createEmployeeRecurringBlock } from "@/http/employees/create-employee-recurring-block"
import { deleteEmployee } from "@/http/employees/delete-employee"
import { deleteEmployeeBlock } from "@/http/employees/delete-employee-block"
import { deleteEmployeeRecurringBlock } from "@/http/employees/delete-employee-recurring-block"
import { getEmployee } from "@/http/employees/get-employee"
import { getEmployeeBlocks } from "@/http/employees/get-employee-blocks"
import { getEmployeeRecurringBlocks } from "@/http/employees/get-employee-recurring-blocks"
import { getEmployees } from "@/http/employees/get-employees"
import { updateEmployee } from "@/http/employees/update-employee"
import { updateEmployeeServices } from "@/http/employees/update-employee-services"
import { getErrorMessage } from "@/lib/error-message"
import { queryKeys } from "@/lib/query-keys"
import type {
  CreateEmployeeBlockRequest,
  CreateEmployeeRecurringBlockRequest,
} from "@/lib/validations/blocks"
import type {
  Employee,
  UpdateEmployeeRequest,
} from "@/lib/validations/employees"

// ========== QUERIES ==========

export function useEmployees() {
  return useQuery({
    queryKey: queryKeys.employees,
    queryFn: getEmployees,
  })
}

export function useEmployee(employeeId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.employee(employeeId),
    queryFn: () => getEmployee(employeeId),
    enabled: enabled && !!employeeId,
  })
}

export function useEmployeeBlocks(employeeId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.employeeBlocks(employeeId),
    queryFn: () => getEmployeeBlocks(employeeId),
    enabled: enabled && !!employeeId,
  })
}

export function useEmployeeRecurringBlocks(employeeId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.employeeRecurringBlocks(employeeId),
    queryFn: () => getEmployeeRecurringBlocks(employeeId),
    enabled: enabled && !!employeeId,
  })
}

// ========== MUTATIONS ==========

export function useCreateEmployee() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createEmployee,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.employees })
    },
  })
}

export function useUpdateEmployee() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: UpdateEmployeeRequest) => updateEmployee(data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.employee(variables.id),
      })
      queryClient.invalidateQueries({ queryKey: queryKeys.employees })
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses })
    },
  })
}

export function useDeleteEmployee() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteEmployee,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.employees })
    },
  })
}

/**
 * Grava a lista de serviços do profissional a cada alteração.
 *
 * A API recebe sempre a lista inteira, então a tela muda na hora (cache) e os
 * envios vão um de cada vez, na ordem. Devolve `true` quando gravou.
 */
export function useSaveEmployeeServices(employeeId: string) {
  const queryClient = useQueryClient()
  const queryKey = queryKeys.employee(employeeId)
  const mutationKey = ["employee-services", employeeId]

  const { mutateAsync } = useMutation({
    mutationKey,
    scope: { id: mutationKey.join("-") },
    mutationFn: updateEmployeeServices,
    onError: error => {
      toast.error(getErrorMessage(error))
      // Se há outro envio na fila, ele já leva a lista completa.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.invalidateQueries({ queryKey, exact: true })
      }
    },
  })

  return async (
    update: (services: Employee["services"]) => Employee["services"]
  ) => {
    await queryClient.cancelQueries({ queryKey, exact: true })

    const employee = queryClient.getQueryData<Employee>(queryKey)
    if (!employee) return false

    const services = update(employee.services)
    queryClient.setQueryData<Employee>(queryKey, { ...employee, services })

    try {
      await mutateAsync({ employeeId, services })
      return true
    } catch {
      return false
    }
  }
}

export function useCreateEmployeeBlock() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateEmployeeBlockRequest & { employeeId: string }) =>
      createEmployeeBlock(data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.employeeBlocks(variables.employeeId),
      })
    },
  })
}

export function useDeleteEmployeeBlock(employeeId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (blockId: string) => deleteEmployeeBlock(blockId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.employeeBlocks(employeeId),
      })
    },
  })
}

export function useCreateEmployeeRecurringBlock() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (
      data: CreateEmployeeRecurringBlockRequest & { employeeId: string }
    ) => createEmployeeRecurringBlock(data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.employeeRecurringBlocks(variables.employeeId),
      })
    },
  })
}

export function useDeleteEmployeeRecurringBlock(employeeId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (blockId: string) => deleteEmployeeRecurringBlock(blockId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.employeeRecurringBlocks(employeeId),
      })
    },
  })
}
