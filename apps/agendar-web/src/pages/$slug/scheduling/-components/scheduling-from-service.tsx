import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { set } from "date-fns"
import { ArrowLeft, Check, Loader2, User } from "lucide-react"
import React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import {
  type CreateAppointmentRequest,
  createAppointment,
} from "@/http/appointments/create-appointment"
import { createPublicCustomer } from "@/http/public/create-public-customer"
import type { PublicEstablishment } from "@/http/public/get-public-establishment"
import { getPublicServiceById } from "@/http/public/get-public-service-by-id"
import { getPublicServiceProfessionals } from "@/http/public/get-public-service-professionals"
import {
  forgetCustomer,
  saveCustomer,
  useRememberedCustomer,
} from "@/lib/customer-session"
import { cn, formatDate, formatPriceFromCents, onlyNumbers } from "@/lib/utils"
import type { CreateCustomerRequest } from "@/lib/validations/customer"
import { askPushPermissionOnConfirm } from "@/lib/web-push"
import {
  ClubIncludedBadge,
  useClubIncluded,
} from "../../-components/club-included"
import { BookingPrice } from "../../-components/service-loyalty"
import { CalendarBooking } from "./calendar-booking"
import { CreateCustomerForm } from "./customer-form"
import { CustomerPushOptIn } from "./customer-push-opt-in"

type Step = "professional" | "calendar" | "customer" | "summary" | "success"

interface SchedulingProps {
  slug: string
  serviceId: string
  establishment: PublicEstablishment
  /**
   * "Incluir na agenda" do painel: a equipe marca para o cliente. Não usa nem
   * salva o cliente lembrado neste aparelho e não ativa os avisos dele aqui.
   */
  staff?: { onDone: (day?: Date) => void; onAnother: () => void }
}

const steps = [
  { key: "professional", label: "Profissional" },
  { key: "calendar", label: "Horário" },
  { key: "customer", label: "Seus dados" },
  { key: "summary", label: "Resumo" },
  { key: "success", label: "Concluído" },
] as const

export function SchedulingFromService({
  slug,
  serviceId,
  establishment,
  staff,
}: SchedulingProps) {
  const [loading, setLoading] = React.useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [step, setStep] = React.useState<Step>("professional")
  const [selectedProfessionalId, setSelectedProfessionalId] = React.useState<
    string | null
  >(null)
  const [selectedDate, setSelectedDate] = React.useState<Date>()
  const [selectedTime, setSelectedTime] = React.useState<string | null>(null)
  const [createdAppointmentId, setCreatedAppointmentId] = React.useState<
    string | undefined
  >()
  const [customerData, setCustomerData] =
    React.useState<CreateCustomerRequest | null>(null)

  const customerFormRef = React.useRef<any>(null)

  // Login automático: cliente lembrado neste aparelho pula "Seus dados".
  // No painel o slug vazio desliga: o lembrado pode ser outra pessoa.
  const remembered = useRememberedCustomer(staff ? "" : slug)
  const isIncludedInClub = useClubIncluded(
    slug,
    customerData?.phoneNumber ?? remembered.customer?.data.phoneNumber
  )

  function chooseTime(time: string | null) {
    setSelectedTime(time)
    if (!time) return
    if (remembered.customer) {
      setCustomerData(remembered.customer.data)
      setStep("summary")
      return
    }
    setStep("customer")
  }

  function notMe() {
    if (!staff) forgetCustomer(slug)
    setCustomerData(null)
    setStep("customer")
  }

  const { data: service, isLoading: serviceLoading } = useQuery({
    queryKey: ["service", slug, serviceId],
    queryFn: () => getPublicServiceById({ slug, serviceId }),
  })

  const { data: professionals, isLoading: professionalsLoading } = useQuery({
    queryKey: ["service-professionals", slug, serviceId],
    queryFn: () => getPublicServiceProfessionals({ slug, serviceId }),
  })

  const { mutateAsync: createAppointmentMutate, isPending } = useMutation({
    mutationFn: createAppointment,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["public", "time-slots"],
      })
      queryClient.invalidateQueries({
        queryKey: ["appointments"],
      })
    },
  })

  const isLoading = serviceLoading || professionalsLoading
  const selectedProfessional = professionals?.find(
    p => p.id === selectedProfessionalId
  )

  async function handleConfirmBooking() {
    if (
      !selectedProfessionalId ||
      !selectedDate ||
      !selectedTime ||
      !customerData
    ) {
      return
    }

    // Pede os avisos dentro do toque; a confirmação chega sozinha.
    if (!staff) askPushPermissionOnConfirm()
    setLoading(true)

    try {
      const [hours, minutes] = selectedTime.split(":").map(Number)
      const startTime = set(selectedDate, {
        hours,
        minutes,
        seconds: 0,
        milliseconds: 0,
      })

      const customerCreated = await createPublicCustomer({
        ...customerData,
        slug,
      })
      if (!customerCreated) {
        return toast.error("Falha ao criar o usuário")
      }

      const payload: CreateAppointmentRequest = {
        employeeId: selectedProfessionalId,
        serviceId,
        date: selectedDate,
        startTime,
        customerPhone: onlyNumbers(customerData.phoneNumber!),
        establishmentId: establishment.id,
      }

      const createdId = await createAppointmentMutate(payload)
      setCreatedAppointmentId(createdId ?? undefined)
      if (!staff) {
        saveCustomer(slug, {
          phone: customerData.phoneNumber ?? "",
          name: customerData.name,
        })
      }
      setStep("success")
    } catch {
      toast.error("Falha ao criar o agendamento")
    } finally {
      setLoading(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="space-y-4 animate-pulse w-full max-w-md">
          <div className="h-20 bg-gray-200 rounded-lg"></div>
          <div className="h-32 bg-gray-200 rounded-lg"></div>
        </div>
      </div>
    )
  }

  const currentIndex = steps.findIndex(s => s.key === step)

  return (
    <div
      className={cn(
        "flex justify-center p-4",
        !staff && "min-h-screen items-center bg-muted/30"
      )}
    >
      <Card
        className={cn("w-full max-w-md shadow-lg", staff && "lg:max-w-none")}
      >
        <CardHeader className="flex flex-col items-center gap-4 pb-4">
          {staff ? null : establishment.logoUrl ? (
            <img
              src={establishment.logoUrl}
              alt={establishment.name}
              className="w-16 h-16 rounded-full object-cover border"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <User className="w-8 h-8 text-primary" />
            </div>
          )}
          {!staff && (
            <h2 className="text-lg font-semibold text-center">
              {establishment.name}
            </h2>
          )}

          <div className="flex items-start justify-between w-full max-w-sm px-2">
            {steps.map((s, index) => {
              const isActive = index === currentIndex
              const isCompleted = index < currentIndex

              return (
                <div key={s.key} className="flex flex-col items-center flex-1">
                  <div
                    className={`
                      flex items-center justify-center w-9 h-9 shrink-0 rounded-full border-2 transition-all
                      ${isActive ? "border-primary bg-primary text-white" : ""}
                      ${
                        isCompleted
                          ? "border-primary bg-primary/20 text-primary"
                          : ""
                      }
                      ${
                        !isActive && !isCompleted
                          ? "border-muted-foreground/30 text-muted-foreground"
                          : ""
                      }
                    `}
                  >
                    {isCompleted ? <Check className="w-4 h-4" /> : index + 1}
                  </div>

                  <span
                    className={`mt-1 text-[10px] font-medium text-center leading-tight min-h-[1rem] transition-colors duration-200 ${
                      isActive ? "text-primary" : "text-transparent"
                    }`}
                  >
                    {staff && s.key === "customer" ? "Cliente" : s.label}
                  </span>
                </div>
              )
            })}
          </div>
        </CardHeader>

        <CardContent className="p-6 pt-0 space-y-6">
          {service && (
            <div className="text-center space-y-1">
              <h3 className="font-medium text-base">{service.name}</h3>
              {isIncludedInClub(service.id) ? (
                <div className="flex flex-col items-center gap-1">
                  <span className="text-sm text-muted-foreground line-through">
                    {formatPriceFromCents(service.price)}
                  </span>
                  <ClubIncludedBadge kind={isIncludedInClub(service.id)} />
                </div>
              ) : (
                <span className="font-semibold text-primary">
                  {formatPriceFromCents(service.price)}
                </span>
              )}
            </div>
          )}

          {step === "professional" && (
            <div className="space-y-4">
              <h3 className="font-medium text-center">
                Escolha o profissional
              </h3>
              <div
                className={cn(
                  "space-y-3",
                  staff && "lg:grid lg:grid-cols-3 lg:gap-3 lg:space-y-0"
                )}
              >
                {professionals?.map(p => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition ${
                      selectedProfessionalId === p.id
                        ? "border-primary bg-primary/5"
                        : "hover:border-primary/50"
                    }`}
                    onClick={() => {
                      // Outra agenda: volta a abrir no primeiro dia livre.
                      if (p.id !== selectedProfessionalId) {
                        setSelectedDate(undefined)
                        setSelectedTime(null)
                      }
                      setSelectedProfessionalId(p.id)
                      setStep("calendar")
                    }}
                  >
                    {p.avatarUrl ? (
                      <img
                        src={p.avatarUrl}
                        alt={p.name}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <User className="w-5 h-5 text-primary" />
                      </div>
                    )}
                    <div>
                      <p className="font-medium">{p.name}</p>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {p.biography}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === "calendar" && (
            <CalendarBooking
              serviceId={serviceId}
              employeeId={selectedProfessionalId}
              establishmentId={establishment.id}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
              selectedTime={selectedTime}
              setSelectedTime={chooseTime}
              wide={!!staff}
            />
          )}

          {step === "customer" && (
            <CreateCustomerForm
              onSubmit={values => {
                setCustomerData(values)
                setStep("summary")
              }}
              formRef={customerFormRef}
              defaultValues={customerData ?? remembered.customer?.data}
              establishmentSlug={establishment.slug}
              signupMode={establishment.customerSignupMode}
              serviceId={serviceId}
              staff={!!staff}
            />
          )}

          {step === "summary" && (
            <div className="space-y-4">
              <h3 className="font-medium text-center">Resumo do agendamento</h3>
              <div className="text-sm space-y-2">
                <p>
                  <span className="font-medium">Serviço:</span> {service?.name}
                </p>
                <p>
                  <span className="font-medium">Profissional:</span>{" "}
                  {selectedProfessional?.name}
                </p>
                <p>
                  <span className="font-medium">Data:</span>{" "}
                  {selectedDate && formatDate(selectedDate, "dd/MM/yyyy")}
                </p>
                <p>
                  <span className="font-medium">Horário:</span> {selectedTime}
                </p>
                <p>
                  <span className="font-medium">Cliente:</span>{" "}
                  {customerData?.name}
                </p>
                <p>
                  <span className="font-medium">Telefone:</span>{" "}
                  {customerData?.phoneNumber}
                </p>
                <BookingPrice
                  slug={slug}
                  serviceId={serviceId}
                  price={service?.price}
                  phone={customerData?.phoneNumber}
                  staff={!!staff}
                />
                <button
                  type="button"
                  onClick={notMe}
                  className="cursor-pointer text-xs text-primary underline-offset-2 hover:underline"
                >
                  {staff ? "Trocar cliente" : "Não é você? Trocar cliente"}
                </button>
              </div>
            </div>
          )}

          {step === "success" && (
            <div className="text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-green-100 mx-auto flex items-center justify-center">
                <Check className="w-8 h-8 text-green-600" />
              </div>
              <h3 className="font-medium text-lg">Agendamento confirmado!</h3>
              <p className="text-sm text-muted-foreground">
                {staff
                  ? `O horário de ${customerData?.name} já está na agenda.`
                  : "Você receberá uma confirmação por WhatsApp."}
              </p>
              {!staff && (
                <CustomerPushOptIn
                  slug={slug}
                  phone={customerData?.phoneNumber}
                  appointmentId={createdAppointmentId}
                />
              )}
              <div className="text-sm space-y-1">
                <p>{service?.name}</p>
                <p>{selectedProfessional?.name}</p>
                {selectedDate && (
                  <p>
                    {formatDate(selectedDate, "dd/MM/yyyy")} às {selectedTime}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            {step === "professional" && (
              <Button
                className="w-full"
                disabled={!selectedProfessionalId}
                onClick={() => setStep("calendar")}
              >
                Escolher horário
              </Button>
            )}

            {step === "calendar" && (
              <>
                <Button
                  variant="outline"
                  onClick={() => setStep("professional")}
                >
                  <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
                </Button>
                <Button
                  className="flex-1"
                  disabled={!selectedDate || !selectedTime}
                  onClick={() => setStep("customer")}
                >
                  Continuar
                </Button>
              </>
            )}

            {step === "customer" && (
              <>
                <Button variant="outline" onClick={() => setStep("calendar")}>
                  <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
                </Button>
                <Button
                  className="flex-1"
                  onClick={() => customerFormRef.current?.submit()}
                >
                  Continuar
                </Button>
              </>
            )}

            {step === "summary" && (
              <>
                <Button variant="outline" onClick={() => setStep("customer")}>
                  <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
                </Button>
                <Button
                  className="flex-1"
                  onClick={handleConfirmBooking}
                  disabled={isPending || loading}
                >
                  {isPending || loading ? (
                    <Loader2 className="animate-spin w-4 h-4" />
                  ) : (
                    "Confirmar"
                  )}
                </Button>
              </>
            )}

            {step === "success" && staff && (
              <div className="grid w-full gap-2">
                <Button onClick={() => staff.onDone(selectedDate)}>
                  Ver na agenda
                </Button>
                <Button variant="outline" onClick={staff.onAnother}>
                  Incluir outro
                </Button>
              </div>
            )}

            {step === "success" && !staff && (
              <Button
                className="w-full"
                onClick={() => {
                  // Abre o link já na lista de serviços para escolher o próximo.
                  navigate({ to: "/$slug", params: { slug }, hash: "servicos" })
                }}
              >
                Fazer novo agendamento
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
