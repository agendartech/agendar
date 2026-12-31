import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { format, parseISO } from "date-fns"
import { Crown, Loader2, Pencil, Plus, Search, UserPlus } from "lucide-react"
import { useDeferredValue, useState } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MaskInput } from "@/components/ui/mask-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  addClubMember,
  type ClubMember,
  type ClubPaymentType,
  type ClubPlan,
  cancelClubMember,
  createClubPlan,
  getClub,
  getClubMembers,
  payClubMember,
  setClubEnabled,
  updateClubPlan,
} from "@/http/club/club"
import { searchSaleCustomers } from "@/http/products/sales"
import { getServices } from "@/http/services/get-services"
import { getErrorMessage } from "@/lib/error-message"
import { displayPhone } from "@/lib/masks"
import { requireArea } from "@/lib/route-guards"
import {
  convertCentsToUnmasked,
  convertUnmaskedToCents,
  formatPriceFromCents,
} from "@/lib/utils"

export const Route = createFileRoute("/app/club/")({
  beforeLoad: requireArea("assinaturas"),
  component: Club,
})

const today = () => format(new Date(), "yyyy-MM-dd")
const br = (day: string) => format(parseISO(day), "dd/MM/yyyy")

function memberState(member: ClubMember) {
  if (member.status === "canceled") {
    return { label: "Cancelada", className: "bg-muted text-muted-foreground" }
  }
  if (member.status === "pending" || !member.paidUntil) {
    return { label: "Aguardando pagamento", className: "bg-amber-500" }
  }
  if (member.autoRenew) {
    return {
      label:
        member.paidUntil < today()
          ? "Renovando no cartão"
          : `Cartão automático · paga até ${br(member.paidUntil)}`,
      className: "bg-green-600",
    }
  }
  if (member.paidUntil < today()) {
    return {
      label: `Vencida em ${br(member.paidUntil)}`,
      className: "bg-destructive",
    }
  }
  return {
    label: `Ativa até ${br(member.paidUntil)}`,
    className: "bg-green-600",
  }
}

/**
 * Clube de assinatura: o dono ativa, cria os planos (mensalidade fixa com
 * serviços cobertos) e registra as mensalidades pagas no salão.
 */
function Club() {
  const queryClient = useQueryClient()
  const { data: club, isLoading } = useQuery({
    queryKey: ["club"],
    queryFn: getClub,
  })
  const { data: members = [] } = useQuery({
    queryKey: ["club", "members"],
    queryFn: getClubMembers,
  })
  const [editingPlan, setEditingPlan] = useState<ClubPlan | "new" | null>(null)
  const [paying, setPaying] = useState<ClubMember | null>(null)
  const [canceling, setCanceling] = useState<ClubMember | null>(null)
  const [adding, setAdding] = useState(false)
  const [showCanceled, setShowCanceled] = useState(false)

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["club"] })

  const toggle = useMutation({
    mutationFn: setClubEnabled,
    onSuccess: (_, enabled) => {
      toast.success(
        enabled
          ? "Assinaturas ativadas: os planos aparecem no seu link"
          : "Assinaturas desativadas"
      )
      refresh()
      queryClient.invalidateQueries({ queryKey: ["establishment"] })
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const cancel = useMutation({
    mutationFn: cancelClubMember,
    onSuccess: () => {
      toast.success("Assinatura cancelada")
      refresh()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const activePlans = club?.plans.filter(plan => plan.active) ?? []
  const visibleMembers = members.filter(
    member => showCanceled || member.status !== "canceled"
  )
  const activeCount = members.filter(
    m => m.status === "active" && m.paidUntil && m.paidUntil >= today()
  ).length
  const monthlyCents = members
    .filter(m => m.status === "active" && m.paidUntil && m.paidUntil >= today())
    .reduce((sum, m) => sum + Number(m.plan.price), 0)

  if (isLoading || !club) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-10 md:p-6 lg:max-w-none">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Assinaturas</h1>
        <p className="text-muted-foreground">
          Clientes pagam um valor fixo por mês e têm os serviços cobertos
        </p>
      </div>

      <Card className="py-4">
        <CardContent className="flex items-center justify-between gap-4 px-4">
          <div>
            <p className="font-semibold">
              {club.enabled
                ? "Assinaturas ativadas"
                : "Assinaturas desativadas"}
            </p>
            <p className="text-sm text-muted-foreground">
              {club.enabled
                ? "Os planos aparecem no seu link e a comanda já desconta"
                : "Ative para mostrar os planos no seu link de agendamento"}
            </p>
          </div>
          <Switch
            checked={club.enabled}
            disabled={toggle.isPending}
            onCheckedChange={enabled => toggle.mutate(enabled)}
            aria-label="Ativar assinaturas"
          />
        </CardContent>
      </Card>

      {members.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <Card className="py-3">
            <CardContent className="px-4">
              <p className="text-sm text-muted-foreground">Assinantes em dia</p>
              <p className="text-2xl font-bold">{activeCount}</p>
            </CardContent>
          </Card>
          <Card className="py-3">
            <CardContent className="px-4">
              <p className="text-sm text-muted-foreground">Receita mensal</p>
              <p className="text-2xl font-bold">
                {formatPriceFromCents(String(monthlyCents))}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Planos</h2>
          <Button size="sm" onClick={() => setEditingPlan("new")}>
            <Plus className="size-4" /> Novo plano
          </Button>
        </div>
        {club.plans.length === 0 ? (
          <p className="rounded-md border p-4 text-sm text-muted-foreground">
            Crie um plano, por exemplo "Corte ilimitado" por R$ 99,90 ao mês.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {club.plans.map(plan => (
              <Card key={plan.id} className="py-4">
                <CardContent className="space-y-2 px-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Crown className="size-5 shrink-0 text-amber-500" />
                      <h3 className="truncate font-semibold">{plan.name}</h3>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label={`Editar ${plan.name}`}
                      onClick={() => setEditingPlan(plan)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </div>
                  <p className="text-xl font-bold text-green-600">
                    {formatPriceFromCents(plan.price)}
                    <span className="text-sm font-normal text-muted-foreground">
                      {" "}
                      / mês
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {plan.monthlyLimit === null
                      ? "Serviços ilimitados"
                      : `Até ${plan.monthlyLimit} atendimentos por mês`}{" "}
                    · {plan.activeMembers}{" "}
                    {plan.activeMembers === 1 ? "assinante" : "assinantes"}
                  </p>
                  <p className="text-sm">
                    <span className="text-muted-foreground">Inclui: </span>
                    {plan.services.length === 0
                      ? "todos os serviços"
                      : plan.services.map(service => service.name).join(", ")}
                  </p>
                  {plan.description && (
                    <p className="text-sm">{plan.description}</p>
                  )}
                  {!plan.active && <Badge variant="secondary">Inativo</Badge>}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Assinantes</h2>
          <Button
            size="sm"
            variant="outline"
            disabled={activePlans.length === 0}
            onClick={() => setAdding(true)}
          >
            <UserPlus className="size-4" /> Adicionar
          </Button>
        </div>
        {visibleMembers.length === 0 ? (
          <p className="rounded-md border p-4 text-sm text-muted-foreground">
            Nenhum assinante ainda. Quem assinar pelo seu link aparece aqui
            aguardando o pagamento.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {visibleMembers.map(member => {
              const state = memberState(member)
              return (
                <li key={member.id} className="space-y-2 p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {member.customer.name}
                      </p>
                      <p className="text-muted-foreground">
                        {displayPhone(member.customer.phoneNumber)} ·{" "}
                        {member.plan.name}
                      </p>
                    </div>
                    <Badge className={`shrink-0 ${state.className}`}>
                      {state.label}
                    </Badge>
                  </div>
                  {member.status !== "canceled" && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => setPaying(member)}>
                        Registrar pagamento
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        disabled={cancel.isPending}
                        onClick={() => setCanceling(member)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {members.some(m => m.status === "canceled") && (
          <Button
            variant="link"
            size="sm"
            className="px-0"
            onClick={() => setShowCanceled(value => !value)}
          >
            {showCanceled ? "Esconder canceladas" : "Mostrar canceladas"}
          </Button>
        )}
      </section>

      {editingPlan && (
        <PlanDialog
          plan={editingPlan === "new" ? null : editingPlan}
          onClose={() => setEditingPlan(null)}
          onSaved={refresh}
        />
      )}
      {paying && (
        <PayDialog
          member={paying}
          onClose={() => setPaying(null)}
          onSaved={refresh}
        />
      )}
      <AlertDialog
        open={!!canceling}
        onOpenChange={open => !open && setCanceling(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Cancelar a assinatura de {canceling?.customer.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {canceling?.autoRenew
                ? "A cobrança no cartão para e a parte não usada do mês é devolvida ao cliente pelo Mercado Pago."
                : "Se o mês foi pago online, a parte não usada é devolvida ao cliente pelo Mercado Pago. O que foi pago na loja você acerta com ele."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => canceling && cancel.mutate(canceling.id)}
            >
              Cancelar assinatura
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {adding && (
        <AddMemberDialog
          plans={activePlans}
          onClose={() => setAdding(false)}
          onSaved={refresh}
        />
      )}
    </div>
  )
}

function PlanDialog({
  plan,
  onClose,
  onSaved,
}: {
  plan: ClubPlan | null
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(plan?.name ?? "")
  const [description, setDescription] = useState(plan?.description ?? "")
  const [price, setPrice] = useState(
    plan ? convertCentsToUnmasked(plan.price) : ""
  )
  const [unlimited, setUnlimited] = useState(!plan?.monthlyLimit)
  const [limit, setLimit] = useState(
    plan?.monthlyLimit ? String(plan.monthlyLimit) : ""
  )
  const [allServices, setAllServices] = useState(
    !plan || plan.services.length === 0
  )
  const [serviceIds, setServiceIds] = useState<string[]>(
    plan?.services.map(service => service.id) ?? []
  )
  const [active, setActive] = useState(plan?.active ?? true)

  const { data: services = [] } = useQuery({
    queryKey: ["services"],
    queryFn: getServices,
  })

  function toggleService(id: string, checked: boolean) {
    setServiceIds(current =>
      checked ? [...current, id] : current.filter(item => item !== id)
    )
  }

  const save = useMutation({
    mutationFn: async () => {
      const input = {
        name: name.trim(),
        description: description.trim() || null,
        price: convertUnmaskedToCents(price),
        monthlyLimit: unlimited ? null : Number(limit),
        active,
        serviceIds: allServices ? [] : serviceIds,
      }
      if (plan) await updateClubPlan({ id: plan.id, ...input })
      else await createClubPlan(input)
    },
    onSuccess: () => {
      toast.success(plan ? "Plano atualizado" : "Plano criado")
      onSaved()
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  const valid =
    name.trim().length > 0 &&
    Number(convertUnmaskedToCents(price)) > 0 &&
    (unlimited || Number(limit) > 0) &&
    (allServices || serviceIds.length > 0)

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{plan ? "Editar plano" : "Novo plano"}</DialogTitle>
          <DialogDescription>
            O assinante tem os serviços cobertos enquanto a mensalidade estiver
            em dia.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="club-name">Nome (obrigatório)</Label>
            <Input
              id="club-name"
              placeholder="Ex: Corte ilimitado"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="club-price">Mensalidade (obrigatório)</Label>
            <MaskInput
              id="club-price"
              mask="currency"
              currency="BRL"
              locale="pt-BR"
              inputMode="decimal"
              value={price}
              onValueChange={(_masked, unmasked) => setPrice(unmasked)}
            />
          </div>
          <div className="space-y-2">
            <Label>Serviços incluídos</Label>
            <ChoiceToggle
              value={allServices}
              onChange={setAllServices}
              yes="Todos os serviços"
              no="Escolher serviços"
            />
            {!allServices && (
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-md border p-3">
                {services.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Nenhum serviço cadastrado.
                  </p>
                )}
                {services.map(service => (
                  <div key={service.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`club-service-${service.id}`}
                      checked={serviceIds.includes(service.id)}
                      onCheckedChange={checked =>
                        toggleService(service.id, checked === true)
                      }
                    />
                    <Label
                      htmlFor={`club-service-${service.id}`}
                      className="min-w-0 flex-1 truncate font-normal"
                    >
                      {service.name}
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      {formatPriceFromCents(service.price)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label>Quantidade de atendimentos</Label>
            <ChoiceToggle
              value={unlimited}
              onChange={setUnlimited}
              yes="Ilimitado"
              no="Quantidade por mês"
            />
            {!unlimited && (
              <div className="flex items-center gap-2">
                <Input
                  id="club-limit"
                  aria-label="Atendimentos por mês"
                  className="w-24"
                  inputMode="numeric"
                  placeholder="Ex: 4"
                  value={limit}
                  onChange={event =>
                    setLimit(event.target.value.replace(/\D/g, "").slice(0, 3))
                  }
                />
                <span className="text-sm text-muted-foreground">
                  atendimentos por mês
                </span>
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="club-description">Descrição (opcional)</Label>
            <Textarea
              id="club-description"
              placeholder="Ex: Corte e barba quantas vezes quiser"
              value={description}
              onChange={event => setDescription(event.target.value)}
            />
          </div>
          {plan && (
            <div className="flex items-center justify-between gap-3 text-sm">
              <Label htmlFor="club-active">Plano ativo (aparece no link)</Label>
              <Switch
                id="club-active"
                checked={active}
                onCheckedChange={setActive}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            disabled={!valid || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ChoiceToggle({
  value,
  onChange,
  yes,
  no,
}: {
  value: boolean
  onChange: (value: boolean) => void
  yes: string
  no: string
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {[true, false].map(option => (
        <Button
          key={String(option)}
          type="button"
          variant={value === option ? "default" : "outline"}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {option ? yes : no}
        </Button>
      ))}
    </div>
  )
}

function PayDialog({
  member,
  onClose,
  onSaved,
}: {
  member: ClubMember
  onClose: () => void
  onSaved: () => void
}) {
  const [paymentType, setPaymentType] = useState<ClubPaymentType>("pix")
  const pay = useMutation({
    mutationFn: () =>
      payClubMember({ id: member.id, paymentType, date: today() }),
    onSuccess: ({ paidUntil }) => {
      toast.success(`Pagamento registrado: ativa até ${br(paidUntil)}`)
      onSaved()
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar pagamento</DialogTitle>
          <DialogDescription>
            {member.customer.name} · {member.plan.name} ·{" "}
            {formatPriceFromCents(member.plan.price)}. A assinatura fica ativa
            por mais um mês.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label>Forma de pagamento</Label>
          <Select
            value={paymentType}
            onValueChange={value => setPaymentType(value as ClubPaymentType)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pix">Pix</SelectItem>
              <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
              <SelectItem value="debit_card">Cartão de Débito</SelectItem>
              <SelectItem value="cash">Dinheiro</SelectItem>
              <SelectItem value="other">Outro</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button disabled={pay.isPending} onClick={() => pay.mutate()}>
            {pay.isPending && <Loader2 className="size-4 animate-spin" />}
            Confirmar pagamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AddMemberDialog({
  plans,
  onClose,
  onSaved,
}: {
  plans: ClubPlan[]
  onClose: () => void
  onSaved: () => void
}) {
  const [search, setSearch] = useState("")
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [planId, setPlanId] = useState(plans[0]?.id ?? "")
  const deferred = useDeferredValue(search.trim())
  const { data: customers = [], isFetching } = useQuery({
    queryKey: ["sale-customers", deferred],
    queryFn: () => searchSaleCustomers(deferred),
  })

  const add = useMutation({
    mutationFn: () => addClubMember({ customerId: customerId!, planId }),
    onSuccess: () => {
      toast.success("Assinante adicionado. Registre o pagamento para ativar.")
      onSaved()
      onClose()
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="overflow-x-hidden">
        <DialogHeader>
          <DialogTitle>Adicionar assinante</DialogTitle>
          <DialogDescription>
            Escolha o cliente e o plano. Ele fica aguardando o primeiro
            pagamento.
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar cliente por nome ou celular"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </div>
          <ul className="max-h-48 divide-y overflow-y-auto rounded-md border">
            {isFetching && customers.length === 0 ? (
              <li className="flex justify-center p-3">
                <Loader2 className="size-4 animate-spin" />
              </li>
            ) : (
              customers.map(customer => (
                <li key={customer.id}>
                  <button
                    type="button"
                    className={`flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-muted ${
                      customerId === customer.id ? "bg-primary/10" : ""
                    }`}
                    onClick={() => setCustomerId(customer.id)}
                  >
                    <span className="truncate font-medium">
                      {customer.name}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {displayPhone(customer.phoneNumber)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <Select value={planId} onValueChange={setPlanId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Plano" />
            </SelectTrigger>
            <SelectContent>
              {plans.map(plan => (
                <SelectItem key={plan.id} value={plan.id}>
                  {plan.name} · {formatPriceFromCents(plan.price)}/mês
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            disabled={!customerId || !planId || add.isPending}
            onClick={() => add.mutate()}
          >
            Adicionar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
