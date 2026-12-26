import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { differenceInCalendarDays, format } from "date-fns"
import {
  Activity,
  Box,
  CalendarDays,
  CalendarOff,
  Crown,
  FolderTree,
  Gift,
  type LucideIcon,
  Package,
  ReceiptText,
  Scissors,
  ShoppingBag,
  Store,
  UserCog,
  UserSquare,
  Wallet,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/hooks/use-auth"
import { useEstablishment } from "@/hooks/use-establishment"
import { useSubscription } from "@/hooks/use-subscription"
import { updateEstablishment } from "@/http/establishment/update-establishment"
import { canAccess, type EmployeeArea } from "@/lib/employee-permissions"
import { getErrorMessage } from "@/lib/error-message"
import { inStoreApp } from "@/lib/store-app"
import { formatPrice } from "@/lib/utils"

export const Route = createFileRoute("/app/")({
  component: Home,
})

interface Shortcut {
  title: string
  hint: string
  to: string
  icon: LucideIcon
  color: string
}

// Atalhos do painel, no formato do PedeA: ícone com cor própria para achar
// de relance, título e uma dica curta.
const PARTNER_SHORTCUTS: Shortcut[] = [
  {
    title: "Agenda",
    hint: "Agendamentos do dia, pronto e comanda",
    to: "/app/agenda",
    icon: CalendarDays,
    color: "#E8590C",
  },
  {
    title: "Clientes",
    hint: "Contato, visitas e quanto já gastaram",
    to: "/app/customers",
    icon: UserSquare,
    color: "#1C7ED6",
  },
  {
    title: "Serviços",
    hint: "Preços e duração",
    to: "/app/services",
    icon: Scissors,
    color: "#D6336C",
  },
  {
    title: "Profissionais",
    hint: "Equipe, horários e comissões",
    to: "/app/employees",
    icon: UserCog,
    color: "#7048E8",
  },
  {
    title: "Produtos",
    hint: "Estoque e venda na comanda",
    to: "/app/products",
    icon: Package,
    color: "#9C6B30",
  },
  {
    title: "Caixa",
    hint: "Comandas do dia, abrir e fechar",
    to: "/app/cash-register",
    icon: Wallet,
    color: "#2B8A3E",
  },
  {
    title: "Vender produto",
    hint: "Lançar na comanda ou receber",
    to: "/app/products/sell",
    icon: ShoppingBag,
    color: "#F08C00",
  },
  {
    title: "Assinaturas",
    hint: "Mensalidade fixa para clientes",
    to: "/app/club",
    icon: Crown,
    color: "#E67700",
  },
  {
    title: "Pacotes de serviços",
    hint: "Combos de serviços",
    to: "/app/packages",
    icon: Box,
    color: "#0C8599",
  },
  {
    title: "Fidelidade",
    hint: "Pontos e recompensas",
    to: "/app/loyalty-programs",
    icon: Gift,
    color: "#C2255C",
  },
  {
    title: "Relatórios",
    hint: "Faturamento, serviços e produtos",
    to: "/app/dashboard",
    icon: Activity,
    color: "#2F9E44",
  },
  {
    title: "Despesas",
    hint: "Contas, folha e comissões do mês",
    to: "/app/expenses",
    icon: ReceiptText,
    color: "#E03131",
  },
  {
    title: "Categorias",
    hint: "Organize os serviços",
    to: "/app/categories",
    icon: FolderTree,
    color: "#5F3DC4",
  },
  {
    title: "Minha loja",
    hint: "Logo, link, horários e endereço",
    to: "/app/store",
    icon: Store,
    color: "#495057",
  },
]

// Área de cada atalho do dono: aparece para o profissional que tem o acesso.
const SHORTCUT_AREA: Record<string, EmployeeArea> = {
  "/app/cash-register": "caixa",
  "/app/customers": "clientes",
  "/app/services": "servicos",
  "/app/categories": "servicos",
  "/app/products": "produtos",
  "/app/club": "assinaturas",
  "/app/dashboard": "relatorios",
  "/app/store": "loja",
}

function employeeShortcuts(auth: Parameters<typeof canAccess>[0]) {
  const wholeAgenda = canAccess(auth, "agenda") || canAccess(auth, "caixa")
  const extras = PARTNER_SHORTCUTS.filter(item => {
    const area = SHORTCUT_AREA[item.to]
    return area && canAccess(auth, area)
  }).map(item =>
    item.to === "/app/products" && !canAccess(auth, "vender_produtos")
      ? { ...item, hint: "Cadastro e estoque" }
      : item
  )
  return EMPLOYEE_SHORTCUTS.flatMap(item => {
    if (item.to === "/app/agenda") {
      if (wholeAgenda) {
        return [
          {
            ...item,
            title: "Agenda",
            hint: "Atendimentos de todo o negócio",
          },
        ]
      }
      return canAccess(auth, "minha_agenda") ? [item] : []
    }
    if (item.to === "/app/my-dashboard") {
      return canAccess(auth, "meus_relatorios") ? [...extras, item] : extras
    }
    if (item.to === "/app/my-blocks") {
      return canAccess(auth, "bloquear_horarios") ? [item] : []
    }
    if (item.to === "/app/products/sell") {
      return canAccess(auth, "vender_produtos") ? [item] : []
    }
    return [item]
  })
}

const EMPLOYEE_SHORTCUTS: Shortcut[] = [
  {
    title: "Minha agenda",
    hint: "Seus atendimentos do dia",
    to: "/app/agenda",
    icon: CalendarDays,
    color: "#E8590C",
  },
  {
    title: "Meus bloqueios",
    hint: "Folgas, almoço e compromissos",
    to: "/app/my-blocks",
    icon: CalendarOff,
    color: "#E03131",
  },
  {
    title: "Vender produto",
    hint: "Lançar na comanda do cliente",
    to: "/app/products/sell",
    icon: ShoppingBag,
    color: "#F08C00",
  },
  {
    title: "Meus relatórios",
    hint: "Atendimentos e comissões",
    to: "/app/my-dashboard",
    icon: Activity,
    color: "#2F9E44",
  },
]

/** Painel inicial: loja, situação do teste, loja no ar e atalhos. */
function Home() {
  const { role, partner, employee, employeeEstablishment } = useAuth()
  const { establishment } = useEstablishment()
  const isEmployee = role === "employee"

  const storeName = isEmployee
    ? employeeEstablishment?.name
    : establishment?.name
  const logoUrl = isEmployee ? null : establishment?.logoUrl
  const firstName = (isEmployee ? employee?.name : partner?.name)?.split(" ")[0]

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6 lg:mx-0 lg:max-w-none">
      <div className="flex items-center gap-4">
        {logoUrl && (
          <img
            src={logoUrl}
            alt=""
            className="size-14 shrink-0 rounded-full border object-cover"
          />
        )}
        <h1 className="text-2xl font-bold leading-tight md:text-3xl">
          {storeName || "Seu negócio"}
        </h1>
      </div>

      {isEmployee && firstName && (
        <p className="text-muted-foreground">
          Olá, {firstName}! Você entrou como profissional.
        </p>
      )}

      {/* No computador, os dois avisos ficam lado a lado. */}
      {!isEmployee && (
        <div className="flex flex-col gap-4 empty:hidden lg:flex-row lg:*:flex-1">
          <TrialCard />
          <StoreStatusCard />
        </div>
      )}

      {/* No computador, até 7 atalhos por linha, preenchendo a largura. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fit,minmax(max(10rem,13%),1fr))]">
        {(isEmployee
          ? employeeShortcuts({ role, employee })
          : PARTNER_SHORTCUTS.filter(
              // Pacotes ou assinatura desligados em Minha loja: o atalho
              // some.
              item =>
                (item.to !== "/app/packages" ||
                  establishment?.packagesEnabled !== false) &&
                (item.to !== "/app/club" ||
                  establishment?.clubEnabled !== false)
            )
        )
          // Venda de produtos desligada: some também para o profissional.
          .filter(
            item =>
              !item.to.startsWith("/app/products") ||
              establishment?.productsEnabled !== false
          )
          .map(item => (
            <ShortcutCard key={item.to} {...item} />
          ))}
      </div>
    </div>
  )
}

function ShortcutCard({ title, hint, to, icon: Icon, color }: Shortcut) {
  return (
    <Link
      to={to}
      className="flex min-h-32 flex-col gap-1 rounded-2xl border bg-card p-4 transition active:scale-[0.98] hover:bg-muted/50"
    >
      <span
        className="mb-1 flex size-12 items-center justify-center rounded-xl"
        style={{ backgroundColor: `${color}1F` }}
      >
        <Icon className="size-6" style={{ color }} />
      </span>
      <span className="font-semibold leading-tight">{title}</span>
      <span className="text-sm leading-snug text-muted-foreground">{hint}</span>
    </Link>
  )
}

function TrialCard() {
  const { currentSubscription, isTrial } = useSubscription()
  if (!isTrial || !currentSubscription) return null

  const end = new Date(currentSubscription.currentPeriodEnd)
  const days = Math.max(0, differenceInCalendarDays(end, new Date()))
  const price = Number(currentSubscription.plan.price)

  return (
    <div className="space-y-1 rounded-2xl bg-muted p-4">
      <p className="font-semibold text-orange-600">
        Teste grátis: {days} {days === 1 ? "dia restante" : "dias restantes"}
      </p>
      <p className="text-sm text-muted-foreground">
        Seu teste vai até {format(end, "dd/MM/yyyy")}.
        {price > 0 &&
          !inStoreApp &&
          ` Depois, a assinatura de ${formatPrice(price)} por mês é necessária para continuar recebendo agendamentos.`}
      </p>
    </div>
  )
}

/** Loja no ar = link público aceitando agendamentos (o mesmo "Publicado"). */
function StoreStatusCard() {
  const queryClient = useQueryClient()
  const { establishment } = useEstablishment()

  const { mutate, isPending } = useMutation({
    mutationFn: updateEstablishment,
    onSuccess: (_data, variables) => {
      queryClient.setQueryData(["establishment"], (old: object) => ({
        ...old,
        active: variables.active,
      }))
      queryClient.invalidateQueries({ queryKey: ["establishment"] })
      toast.success(variables.active ? "Loja aberta!" : "Loja fechada")
    },
    onError: error => toast.error(getErrorMessage(error)),
  })

  if (!establishment) return null
  const open = establishment.active

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-muted p-4 lg:flex-row lg:items-center lg:justify-between">
      <p
        className={
          open
            ? "font-semibold text-green-700"
            : "font-semibold text-muted-foreground"
        }
      >
        {open
          ? "Loja aberta, recebendo agendamentos"
          : "Loja fechada, o link não aceita agendamentos"}
      </p>
      <Button
        className="h-12 w-full text-base lg:w-auto lg:px-8"
        variant={open ? "outline" : "default"}
        disabled={isPending}
        onClick={() => mutate({ id: establishment.id, active: !open })}
      >
        {open ? "Fechar a loja" : "Abrir a loja"}
      </Button>
    </div>
  )
}
