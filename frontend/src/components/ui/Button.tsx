import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly kind?: 'primary' | 'secondary' | 'quiet'
  readonly children: ReactNode
}

export function Button({ kind = 'secondary', className = '', ...rest }: ButtonProps) {
  return <button type="button" data-kind={kind} className={`button ${className}`} {...rest} />
}

/** A square control whose label is exposed as its name and tooltip. */
export function IconButton({ label, ...rest }: Omit<ButtonProps, 'aria-label' | 'title'> & { readonly label: string }) {
  return <Button kind="quiet" data-square="" aria-label={label} title={label} {...rest} />
}
