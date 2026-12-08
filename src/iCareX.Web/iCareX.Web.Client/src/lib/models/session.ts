/** Only allow internal application paths when restoring navigation after login. */
import { englishFrontendPath } from "./navigation.ts"

export function sessionReturnPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u0020]/.test(value)
  )
    return "/"
  const previousPath = value.split(/[?#]/, 1)[0]
  const pathname = englishFrontendPath(previousPath)
  if (
    [
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/verify-email",
    ].some((path) => pathname.toLowerCase() === path || pathname.toLowerCase().startsWith(`${path}/`))
  )
    return "/"
  if (
    pathname.toLowerCase().startsWith("/invitations/") ||
    /[?&#](?:token|code|password)=/i.test(value)
  )
    return "/"
  return pathname + value.slice(previousPath.length)
}
