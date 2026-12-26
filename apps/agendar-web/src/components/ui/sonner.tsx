import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps, toast } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    // No celular, o toque no aviso conta como mouse parado em cima dele: o
    // sonner pausa o tempo e o aviso não some mais. Então tocar nele fecha.
    <div
      className="contents"
      onClick={() => toast.dismiss()}
      onPointerCancel={() => toast.dismiss()}
    >
      <Sonner
        theme={theme as ToasterProps["theme"]}
        className="toaster group"
        style={
          {
            "--normal-bg": "var(--popover)",
            "--normal-text": "var(--popover-foreground)",
            "--normal-border": "var(--border)",
          } as React.CSSProperties
        }
        {...props}
      />
    </div>
  )
}

export { Toaster }
