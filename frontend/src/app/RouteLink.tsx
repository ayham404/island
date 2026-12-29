import type { AnchorHTMLAttributes, MouseEvent } from 'react'
import { navigate, type Route } from './router'

interface RouteLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  readonly to: Route
}

/** A real link that skips the page load. Modified clicks keep their browser behavior. */
export function RouteLink({ to, ...rest }: RouteLinkProps) {
  function follow(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to)
  }
  return <a href={to} onClick={follow} {...rest} />
}
