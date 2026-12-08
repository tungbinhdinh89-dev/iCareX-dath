/** Existing bookmarks and email links redirect to the English route. */
export const legacyFrontendRoutes = [
  ["/dang-nhap", "/login"],
  ["/dang-ky", "/register"],
  ["/xac-thuc-email", "/verify-email"],
  ["/quen-mat-khau", "/forgot-password"],
  ["/dat-lai-mat-khau", "/reset-password"],
  ["/loi-moi/:id", "/invitations/:id"],
  ["/xe/:id/thanh-vien", "/vehicles/:id/members"],
  ["/xe/:id", "/vehicles/:id"],
  ["/xe", "/vehicles"],
  ["/nhien-lieu", "/fuel"],
  ["/bao-duong", "/maintenance"],
  ["/ke-hoach", "/maintenance-plans"],
  ["/nhac-bao-duong", "/reminders"],
  ["/lich-su", "/history"],
  ["/bao-cao", "/reports"],
  ["/ho-so/doi-mat-khau", "/profile/change-password"],
  ["/ho-so", "/profile"],
  ["/loi-moi", "/sharing"],
  ["/invitations", "/sharing"],
  ["/cai-dat", "/settings"],
] as const

export function matchesFrontendPath(pathname: string, route: string): boolean {
  return pathname === route || (route !== "/" && pathname.startsWith(`${route}/`))
}

export function englishFrontendPath(pathname: string): string {
  const segments = pathname.replace(/\/$/, "").split("/")
  for (const [previous, current] of legacyFrontendRoutes) {
    const pattern = previous.split("/")
    if (
      pattern.length === segments.length &&
      pattern.every((segment, index) =>
        segment === ":id" ? !!segments[index] : segment.toLowerCase() === segments[index].toLowerCase(),
      )
    ) {
      const id = segments[pattern.indexOf(":id")]
      return current.replace(":id", id ?? "")
    }
  }
  return pathname
}
