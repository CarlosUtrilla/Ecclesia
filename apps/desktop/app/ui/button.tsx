import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "data-[pressed=true]:scale-95 cursor-pointer transition-transform duration-100 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[13px] font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 active:bg-primary/80',
        destructive:
          'bg-destructive text-white shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60',
        outline:
          'border border-input bg-card shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50',
        secondary:
          'bg-primary/10 text-[color-mix(in_oklab,var(--primary)_78%,black)] hover:bg-primary/16 dark:text-[color-mix(in_oklab,var(--primary)_55%,white)]',
        ghost: 'hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50',
        link: 'text-primary underline-offset-4 hover:underline'
      },
      size: {
        default: 'h-9 px-4 py-2 has-[>svg]:px-3',
        sm: 'h-7 text-xs rounded-md gap-1.5 px-3 has-[>svg]:px-2.5',
        lg: 'h-10 rounded-lg px-6 has-[>svg]:px-4',
        icon: 'size-9'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  disabled,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : 'button'

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled}
      {...props}
      onMouseDown={(e) => {
        const el = e.currentTarget as HTMLElement
        if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return
        el.dataset.pressed = 'true'
        props.onMouseDown?.(e)
      }}
      onMouseUp={(e) => {
        const el = e.currentTarget as HTMLElement
        if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return
        el.dataset.pressed = 'false'
        props.onMouseUp?.(e)
      }}
      onKeyDown={(e) => {
        if (
          (e.key === 'Enter' || e.key === ' ') &&
          !(e.currentTarget as HTMLElement).hasAttribute('disabled')
        ) {
          const el = e.currentTarget
          el.dataset.pressed = 'true'
          setTimeout(() => {
            el.dataset.pressed = 'false'
          }, 100)
        }
      }}
    />
  )
}

export { Button, buttonVariants }
