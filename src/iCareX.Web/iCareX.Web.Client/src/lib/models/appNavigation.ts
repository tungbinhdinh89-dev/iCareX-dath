import { matchesFrontendPath } from "./navigation.ts"

export type NavigationItem = {
  id: string
  label: string
  icon: string
  to?: string
  permission?: string
  globalRoles?: string[]
  children?: NavigationItem[]
}
export type NavigationGroup = {
  id: string
  label: string
  items: NavigationItem[]
}
export const overview: NavigationItem = {
  id: "overview",
  label: "Tổng quan",
  icon: "overview",
  to: "/",
}
export const navigationGroups: NavigationGroup[] = [
  {
    id: "vehicles",
    label: "Quản lý phương tiện",
    items: [
      {
        id: "vehicles",
        label: "Xe của tôi",
        icon: "vehicles",
        to: "/vehicles",
      },
      {
        id: "fuel",
        label: "Nhiên liệu",
        icon: "fuel",
        to: "/fuel",
        permission: "fuel.read",
      },
      {
        id: "maintenance",
        label: "Bảo dưỡng & dịch vụ",
        icon: "maintenance",
        children: [
          {
            id: "plans",
            label: "Kế hoạch bảo dưỡng",
            icon: "plans",
            to: "/maintenance-plans",
            permission: "maintenance_plan.read",
          },
          {
            id: "services",
            label: "Lịch sử dịch vụ",
            icon: "history",
            to: "/maintenance",
            permission: "maintenance.read",
          },
        ],
      },
    ],
  },
  {
    id: "analysis",
    label: "Phân tích",
    items: [
      {
        id: "reports",
        label: "Báo cáo",
        icon: "reports",
        to: "/reports",
        permission: "vehicle.read",
      },
      {
        id: "history",
        label: "Lịch sử hoạt động",
        icon: "history",
        to: "/history",
        permission: "vehicle.read",
      },
    ],
  },
  {
    id: "sharing",
    label: "Chia sẻ",
    items: [
      {
        id: "sharing",
        label: "Chia sẻ phương tiện",
        icon: "sharing",
        to: "/sharing",
      },
    ],
  },
  {
    id: "admin",
    label: "Quản trị",
    items: [
      {
        id: "catalog",
        label: "Danh mục xe",
        icon: "catalog",
        to: "/admin/catalog",
        globalRoles: ["SystemAdmin", "Admin"],
      },
    ],
  },
]
export const systemNavigation: NavigationItem[] = [
  { id: "help", label: "Trợ giúp", icon: "help", to: "/help" },
  { id: "settings", label: "Cài đặt", icon: "settings", to: "/settings" },
]
export function visibleNavigation(
  can: (permission: string) => boolean,
  globalRoles: string[] = [],
): NavigationGroup[] {
  const allowed = (item: NavigationItem) =>
    (!item.permission || can(item.permission)) &&
    (!item.globalRoles ||
      item.globalRoles.some((role) => globalRoles.includes(role)))
  return navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.flatMap((item) => {
        if (item.children) {
          const children = item.children.filter(allowed)
          return children.length ? [{ ...item, children }] : []
        }
        return allowed(item) ? [item] : []
      }),
    }))
    .filter((group) => group.items.length > 0)
}
export function navigationTitle(pathname: string): string {
  if (/^\/vehicles\/[^/]+\/members/.test(pathname))
    return "Thành viên & quyền truy cập"
  if (/^\/vehicles\/[^/]+/.test(pathname)) return "Chi tiết phương tiện"
  const items = [
    overview,
    ...navigationGroups.flatMap((g) =>
      g.items.flatMap((i) => i.children ?? [i]),
    ),
    ...systemNavigation,
  ]
  return (
    items.find((item) => item.to && matchesFrontendPath(pathname, item.to))
      ?.label ??
    (pathname.startsWith("/profile")
      ? "Hồ sơ cá nhân"
      : pathname === "/reminders"
        ? "Nhắc bảo dưỡng"
        : "iCareX")
  )
}
