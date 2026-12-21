import type { Plan } from "../src/lib/models/garage.ts"
import { moneyPreview, numberPreview, odometerPreview } from "../src/lib/models/numberPreview.ts"
import { planFormDefaults, planFormSchema, planWriteRequest } from "../src/lib/models/maintenance.ts"
function samplePlan(override: Partial<Plan> = {}): Plan {
  return { id: 'schedule', vehicleId: 'vehicle-1', title: 'Thay dầu', mode: 'Either', baselineMeaning: 'TrackingStart',
    baselineDate: '2026-01-01', baselineOdo: 29000, cycleKm: 1000, cycleMonths: 1, thresholdKm: 100, thresholdDays: 5,
    isPaused: false, legacyNeedsConfiguration: false, version: 0,
    evaluation: { planId: override.id ?? 'schedule', status: 'Due', timeStatus: 'NotDue', distanceStatus: 'Due',
      reason: 'ODO bằng hạn bảo dưỡng.', reasonCodes: ['ODO_DUE'], dueDate: '2026-02-01', dueOdo: 30000,
      odometerUnit: 'Kilometres', remainingDays: 20, remainingKm: 0, lastOdoDate: '2026-01-12',
      isOdoStale: false, isPaused: false, isArchived: false, evaluatedAtUtc: '2026-01-11T17:00:00Z', evaluationDate: '2026-01-12', staleOdoDays: 30 }, ...override }
}
import assert from "node:assert/strict"
import test from "node:test"
test('numeric previews group thousands and respect currency, odometer units and empty inputs', () => {
  assert.equal(moneyPreview(50000), '50.000 đ')
  assert.equal(moneyPreview(50000, 'USD'), '50.000 $')
  assert.equal(moneyPreview(1234.5, 'USD'), '1.234,5 $')
  assert.equal(odometerPreview(50000, 'Kilometres'), '50.000 KM')
  assert.equal(odometerPreview(12345.67, 'Miles'), '12.345,67 mi')
  assert.equal(odometerPreview(50000, 'Hours'), '50.000 giờ')
  assert.equal(numberPreview(50000, 'KM'), '50.000 KM')
  assert.equal(moneyPreview(0), '0 đ')
  for (const value of [null, undefined, NaN, Infinity, -Infinity]) assert.equal(moneyPreview(value), undefined)
})

import { navigationTitle, overview, systemNavigation, visibleNavigation } from '../src/lib/models/appNavigation.ts'

test('grouped navigation filters capabilities and removes empty parent menus', () => {
  const groups = visibleNavigation(permission => ['vehicle.read', 'fuel.read', 'maintenance.read'].includes(permission))
  assert.deepEqual(groups.flatMap(group => group.items).find(item => item.id === 'maintenance')?.children?.map(item => item.id), ['services'])
  assert.ok(!visibleNavigation(() => false).flatMap(group => group.items).some(item => item.id === 'maintenance'))
  assert.equal(overview.to, '/')
  assert.deepEqual(systemNavigation.map(item => item.to), ['/help', '/settings'])
})
test('account and attention pages stay out of the primary navigation', () => {
  const routes = visibleNavigation(() => true).flatMap(group => group.items.flatMap(item => item.children ?? [item])).map(item => item.to)
  assert.ok(routes.includes('/sharing'))
  assert.ok(!routes.includes('/profile'))
  assert.ok(!routes.includes('/reminders'))
  assert.equal(navigationTitle('/maintenance-plans'), 'Kế hoạch bảo dưỡng')
  assert.equal(navigationTitle('/maintenance'), 'Lịch sử dịch vụ')
  assert.equal(navigationTitle('/vehicles/car/members'), 'Thành viên & quyền truy cập')
})
import { englishFrontendPath, legacyFrontendRoutes, matchesFrontendPath } from "../src/lib/models/navigation.ts"

test("navigation matches complete segments so maintenance does not select maintenance-plans", () => {
  assert.equal(matchesFrontendPath("/maintenance-plans", "/maintenance"), false)
  assert.equal(matchesFrontendPath("/maintenance-plans", "/maintenance-plans"), true)
  assert.equal(matchesFrontendPath("/vehicles/vehicle-1/members", "/vehicles"), true)
  assert.equal(matchesFrontendPath("/vehicles", "/"), false)
  assert.equal(matchesFrontendPath("/", "/"), true)
})

test("legacy frontend links use English paths without changing resource IDs", () => {
  for (const [previous, current] of legacyFrontendRoutes) {
    assert.equal(englishFrontendPath(previous.replace(":id", "vehicle-1")), current.replace(":id", "vehicle-1"))
  }
  assert.equal(englishFrontendPath("/vehicles/vehicle-1/members"), "/vehicles/vehicle-1/members")
  assert.equal(englishFrontendPath("/xe-other"), "/xe-other")
  assert.equal(englishFrontendPath("/XE/Vehicle-1/THANH-VIEN/"), "/vehicles/Vehicle-1/members")
})

test("login return normalizes bookmarks and blocks both old and English auth/token routes", () => {
  assert.equal(sessionReturnPath("/xe/vehicle-1?tab=odo#history"), "/vehicles/vehicle-1?tab=odo#history")
  for (const value of ["/dang-nhap", "/dang-ky", "/xac-thuc-email", "/quen-mat-khau", "/dat-lai-mat-khau", "/loi-moi/id", "/LOGIN", "/register/", "/forgot-password", "/reset-password", "/INVITATIONS/id", "/loi-moi/id#token=secret"]) {
    assert.equal(sessionReturnPath(value), "/")
  }
})
test('avatar upload uses only a multipart file and cookie CSRF; delete is current-account scoped', async () => {
  const original = globalThis.fetch
  const calls: {url:string, init?:RequestInit}[] = []
  resetSessionRequests()
  globalThis.fetch = (async (url, init) => {
    if (String(url).endsWith('/auth/csrf')) return Response.json({token:'avatar-csrf'})
    calls.push({url:String(url),init})
    return Response.json({avatarUrl:init?.method === 'DELETE' ? null : '/api/v1/auth/me/avatar?v=revision'})
  }) as typeof fetch
  try {
    const file = new File(['image'], 'avatar.png', {type:'image/png'})
    await api.changeAvatar(file)
    assert.equal(calls[0].url, '/api/v1/auth/me/avatar')
    assert.equal(calls[0].init?.method,'POST')
    const body = calls[0].init?.body as FormData
    assert.deepEqual([...body.keys()], ['file'])
    assert.equal((body.get('file') as File).name, 'avatar.png')
    assert.equal((calls[0].init?.headers as Record<string,string>)['Content-Type'], undefined)
    assert.equal((calls[0].init?.headers as Record<string,string>)['X-CSRF-TOKEN'], 'avatar-csrf')
    await api.changeAvatar(null)
    assert.equal(calls[1].init?.method,'DELETE')
    assert.equal(calls[1].init?.body,undefined)
    assert.ok(calls.every(c=>c.init?.credentials==='include'))
  } finally {globalThis.fetch=original;resetSessionRequests()}
})
import { recordRequestKey } from '../src/lib/models/recordRequest.ts'

test('cost command keeps its key for lost-response retry and changes it after editing', () => {
  const payload = { vehicleId: 'a', cost: 200000, liters: 10 }
  const first = recordRequestKey(null, payload)
  assert.equal(recordRequestKey(first, { ...payload }).key, first.key)
  assert.notEqual(recordRequestKey(first, { ...payload, cost: 200001 }).key, first.key)
  assert.notEqual(recordRequestKey(first, { ...payload, vehicleId: 'b' }).key, first.key)
})

test('fuel and multi-item service retries preserve command body and use cookie CSRF', async () => {
  const original = globalThis.fetch
  resetSessionRequests()
  const calls: { path: string; init?: RequestInit }[] = []
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input)
      if (path.endsWith('/csrf')) return Response.json({ token: 'csrf-cost' })
      calls.push({ path, init })
      if (calls.length === 1) throw new TypeError('Response lost')
      return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: 'saved' })
    }
    const request = { requestId: crypto.randomUUID(), date: '2026-11-02', odo: 10100, cost: 200000, liters: 10, note: '', version: null }
    await assert.rejects(api.saveFuel('car', undefined, request), /Response lost/)
    await api.saveFuel('car', undefined, request)
    assert.equal(calls[0].init?.body, calls[1].init?.body)
    await api.saveService('car', 'service-id', { requestId: crypto.randomUUID(), date: '2026-11-03', odo: 10200, note: '', version: 3,
      items: [{ type: 'Repair', title: 'Sửa xe', cost: 100000, planId: null }, { type: 'Maintenance', title: 'Thay dầu', cost: 150000, planId: null }] })
    assert.equal(calls[2].init?.method, 'PUT')
    const service = JSON.parse(String(calls[2].init?.body))
    assert.equal(service.items.reduce((sum: number, x: { cost: number }) => sum + x.cost, 0), 250000)
    assert.equal('cost' in service, false)
    assert.equal(service.version, 3)
    for (const call of calls) {
      assert.equal(call.init?.credentials, 'include')
      assert.equal((call.init?.headers as Record<string, string>)['X-CSRF-TOKEN'], 'csrf-cost')
    }
  } finally { globalThis.fetch = original; resetSessionRequests() }
})
import { canResendInvitation } from '../src/lib/models/invitations.ts'
import { matchesVehicleTab, vehicleFormDefaults, vehicleMaintenanceSummary } from '../src/lib/models/vehiclePresentation.ts'
import {
  odoOf,
  today,
  validateEntry,
  type Garage,
  type Vehicle,
} from "../src/lib/models/garage.ts"
import {
  api,
  ApiError,
  onUnauthorized,
  onVehicleAccessChanged,
  resetSessionRequests,
} from "../src/lib/apis/iCareXApi.ts"
import { sessionReturnPath } from "../src/lib/models/session.ts"
import {
  accessibleGarage,
  canPermission,
  vehicleAccess,
  withoutVehicle,
} from "../src/lib/models/access.ts"
import {
  credentialsSchema,
  newPasswordSchema,
  readSecretFragment,
  registrationNotice,
} from "../src/lib/models/auth.ts"
import type { CurrentUserPermissionsResponse } from "../../../iCareX.Shared/typescript/vehicle-contracts.ts"
const vehicle: Vehicle = {
  id: "vehicle-1",
  name: "Toyota Vios",
  plate: "51G-123.45",
  type: "Ô tô",
  vehicleTypeId: "type-car",
  vehicleBrandId: "brand-toyota",
  vehicleBrandName: "Toyota",
  vehicleModelId: "model-vios",
  vehicleModelName: "Vios",
  year: 2021,
  baseOdo: 30000, fuelType: "Gasoline", odometerUnit: "Kilometres",
  currentOdo: 30000,
  image: "/images/car.jpg",
  isArchived: false,
  version: 0,
}
const garage: Garage = {
  vehicles: [vehicle],
  entries: [],
  plans: [],
  profile: { name: "Test", email: "test@example.com", phone: "" },
  settings: { reminders: true, thresholdKm: 500, thresholdDays: 30 },
}

test("vehicle writes send only the Shared DTO fields, excluding form/catalog metadata", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const bodies: unknown[] = []
  try {
    globalThis.fetch = async (input, init) => {
      if (String(input).endsWith("/csrf")) return Response.json({ token: "csrf-test" })
      bodies.push(JSON.parse(String(init?.body)))
      return Response.json({ id: "saved-vehicle", vehicleTypeName: "Ô tô", vehicleType: "Car", odometer: 50000, currentOdo: 50000, fuelType: "Gasoline", odometerUnit: "Kilometres" })
    }
    const form = { name: "Ford EcoSport 2019", plate: "51G-87624",
      vehicleModelId: "30000000-0000-0000-0000-000000000003", year: 2019, baseOdo: 50000, purchaseDate: "2026-12-01",
      image: "/images/car.jpg", vehicleTypeId: "Car", vehicleBrandId: "internal-brand", fuelType: "Gasoline", odometerUnit: "Kilometres" }
    await api.createVehicle(form)
    await api.updateVehicle("saved-vehicle", { ...form, version: 3 })
    const expected = { name: form.name, plate: form.plate, vehicleModelId: form.vehicleModelId,
      purchaseDate: "2026-12-01", year: form.year, odometer: form.baseOdo, imageUrl: form.image, vehicleType: form.vehicleTypeId, vehicleBrandId: form.vehicleBrandId, fuelType: form.fuelType, odometerUnit: form.odometerUnit }
    assert.deepEqual(bodies, [expected, { ...expected, version: 3 }])
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("profile updates whitelist editable fields, send cookie CSRF and refetch current user", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const requests: Array<{ url: string; init?: RequestInit }> = []
  const saved = { id: "actor", name: "Tên mới", email: "original@example.test", phone: "0912345678", roles: ["User"], accountStatus: "Active", emailVerified: true }
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      requests.push({ url, init })
      return Response.json(url.endsWith("/csrf") ? { token: "csrf-profile" } : saved)
    }
    const result = await api.updateProfile({ name: saved.name, phone: saved.phone, userId: "victim", roles: ["SystemAdmin"] } as Parameters<typeof api.updateProfile>[0])
    assert.equal(result.email, saved.email)
    const write = requests.find((r) => r.init?.method === "PUT")!
    assert.equal(write.url, "/api/v1/auth/me")
    assert.equal(write.init?.credentials, "include")
    assert.equal((write.init?.headers as Record<string, string>)["X-CSRF-TOKEN"], "csrf-profile")
    assert.deepEqual(JSON.parse(String(write.init?.body)), { name: saved.name, phone: saved.phone })
    assert.equal(requests.at(-1)?.url, "/api/v1/auth/me")
    assert.equal(requests.at(-1)?.init?.method, undefined)
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("resending invitations is scoped to the chosen vehicle and rotates via version-only request", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const requests: Array<{ url: string; init?: RequestInit }> = []
  try {
    globalThis.fetch = async (input, init) => {
      requests.push({ url: String(input), init })
      return Response.json(String(input).endsWith('/csrf') ? { token: 'csrf-invite' } : { id: 'invite-B', vehicleId: 'vehicle-B', role: 'Contributor' })
    }
    const response = await api.resendVehicleInvitation('vehicle-B', 'invite-B', 3)
    assert.equal(response.role, 'Contributor')
    const sent = requests.at(-1)!
    assert.equal(sent.url, '/api/v1/vehicles/vehicle-B/invitations/invite-B/resend')
    assert.equal(sent.init?.method, 'POST')
    assert.equal(sent.init?.credentials, 'include')
    assert.equal((sent.init?.headers as Record<string, string>)['X-CSRF-TOKEN'], 'csrf-invite')
    assert.deepEqual(JSON.parse(String(sent.init?.body)), { version: 3 })
  } finally { globalThis.fetch = originalFetch; resetSessionRequests() }
})

test("resend button waits for the server deadline and rejects processed or expired invitations", () => {
  const now = Date.now()
  const invite = { status: 'Pending', expiresAtUtc: new Date(now + 86400000).toISOString(), resendAvailableAtUtc: new Date(now + 60000).toISOString() }
  assert.equal(canResendInvitation(invite, now), false)
  assert.equal(canResendInvitation(invite, now + 60000), true)
  assert.equal(canResendInvitation({ ...invite, status: 'Accepted' }, now + 60000), false)
  assert.equal(canResendInvitation({ ...invite, resendAvailableAtUtc: null }, now + 60000), false)
  assert.equal(canResendInvitation(invite, now + 86400000), false)
})

test("shared vehicle actions follow separate edit/create-ODO grants for each membership", () => {
  const snapshot = { userId: 'actor', globalRoles: ['User'], vehicles: [
    { vehicleId: 'owner-car', role: 'Owner', accessType: 'Owned', isArchived: false, permissions: ['vehicle.read', 'vehicle.update', 'odometer.create', 'odometer.update', 'odometer.delete'].map(code => ({ code, scope: 'all' })) },
    { vehicleId: 'managed-car', role: 'Manager', accessType: 'Shared', isArchived: false, permissions: ['vehicle.read', 'vehicle.update', 'odometer.create'].map(code => ({ code, scope: 'all' })) },
    { vehicleId: 'contributed-car', role: 'Contributor', accessType: 'Shared', isArchived: false, permissions: ['vehicle.read', 'odometer.create'].map(code => ({ code, scope: 'all' })) },
    { vehicleId: 'viewed-car', role: 'Viewer', accessType: 'Shared', isArchived: false, permissions: [{ code: 'vehicle.read', scope: 'all' }] },
  ] }
  assert.equal(canPermission(snapshot, 'actor', 'vehicle.update', 'managed-car'), true)
  assert.equal(canPermission(snapshot, 'actor', 'vehicle.update', 'contributed-car'), false)
  for (const id of ['owner-car', 'managed-car', 'contributed-car']) assert.equal(canPermission(snapshot, 'actor', 'odometer.create', id), true)
  assert.equal(canPermission(snapshot, 'actor', 'odometer.create', 'viewed-car'), false)
  assert.equal(canPermission(snapshot, 'actor', 'odometer.create', 'missing'), false)
  assert.equal(canPermission(snapshot, 'other-actor', 'odometer.create', 'managed-car'), false)
  for (const id of ['managed-car', 'contributed-car', 'viewed-car']) assert.equal(canPermission(snapshot, 'actor', 'odometer.update', id), false)
  const revoked = withoutVehicle(snapshot, 'managed-car')
  assert.equal(canPermission(revoked, 'actor', 'vehicle.update', 'managed-car'), false)
  assert.equal(canPermission(revoked, 'actor', 'odometer.create', 'managed-car'), false)
})

test("registration reports durable account creation separately from email delivery", () => {
  assert.match(registrationNotice(false), /Tài khoản đã được tạo/)
  assert.match(registrationNotice(false), /chưa thể gửi email/)
  assert.match(registrationNotice(false), /vẫn cần xác thực/)
  assert.match(registrationNotice(true), /Kiểm tra email/)
})

test("vehicle grouping uses membership role and keeps archives in their own tab", () => {
  assert.equal(matchesVehicleTab({ isArchived: false }, 'Owner', 'owned'), true)
  assert.equal(matchesVehicleTab({ isArchived: false }, 'Viewer', 'owned'), false)
  assert.equal(matchesVehicleTab({ isArchived: false }, 'Manager', 'shared'), true)
  assert.equal(matchesVehicleTab({ isArchived: true }, 'Owner', 'all'), false)
  assert.equal(matchesVehicleTab({ isArchived: true }, 'Viewer', 'archived'), true)
  assert.equal(matchesVehicleTab({ isArchived: false }, undefined, 'all'), false)
})

test("editing prefills optional metadata and VND prices while blank new fields stay optional", () => {
  const values = vehicleFormDefaults({ ...vehicle, registrationName: 'Xe của tôi', year: null,
    purchaseDate: '2026-12-01', fuelCapacity: 12.5, vin: 'ABC123', registrationId: 'DK123', purchasePrice: 120000000, salePrice: 0, notes: 'Đã có ghi chú' })
  assert.equal(values.name, 'Xe của tôi')
  assert.equal(values.year, null)
  assert.equal(values.purchaseDate, '2026-12-01')
  assert.equal(vehicleFormDefaults().purchaseDate, '')
  assert.equal(values.purchasePrice, 120000000)
  assert.equal(values.salePrice, 0)
  assert.equal(values.vin, 'ABC123')
  assert.equal(values.registrationId, 'DK123')
  assert.equal(values.fuelCapacity, 12.5)
  assert.equal(values.notes, 'Đã có ghi chú')
  assert.equal(vehicleFormDefaults().year, null)
  assert.equal(vehicleFormDefaults().plate, '')
  assert.equal('speedLimit' in values, false)
  assert.equal('hasTwoTanks' in values, false)
})

test("maintenance summary uses backend evaluation and only vehicles with plan.read", () => {
  const schedule = samplePlan({ vehicleId: vehicle.id })
  assert.equal(vehicleMaintenanceSummary({ ...garage, plans: [schedule] }, vehicle), null)
  const ready = { ...garage, maintenanceAvailable: true, maintenanceVehicleIds: [vehicle.id] }
  assert.equal(vehicleMaintenanceSummary(ready, vehicle)?.status, 'NoSchedule')
  assert.equal(vehicleMaintenanceSummary({ ...ready, plans: [schedule] }, vehicle)?.status, 'Due')
  assert.equal(vehicleMaintenanceSummary({ ...ready, plans: [{ ...schedule, evaluation: { ...schedule.evaluation, status: 'Unknown', isOdoStale: true } }] }, vehicle)?.status, 'Unknown')
  assert.equal(vehicleMaintenanceSummary({ ...ready, plans: [{ ...schedule, evaluation: { ...schedule.evaluation, status: 'Overdue' } }] }, vehicle)?.status, 'Overdue')
  assert.equal(vehicleMaintenanceSummary({ ...ready, maintenanceVehicleIds: [], plans: [] }, vehicle), null)
})

test("guest garage contains no seeded mock data", async () => {
  const data = await api.get(null)
  assert.deepEqual(data.vehicles, [])
  assert.deepEqual(data.entries, [])
  assert.deepEqual(data.plans, [])
})

test("plan transport clears hidden dimensions and strips identity fields", () => {
  const fields = { ...planFormDefaults(undefined, 'car', 10000), title: '  Thay dầu  ', actorId: 'forged', role: 'Owner' }
  assert.equal(planFormSchema.safeParse(fields).success, true)
  const time = planWriteRequest({ ...fields, mode: 'Time' }, 3)
  assert.deepEqual([time.baselineOdo, time.cycleKm, time.thresholdKm], [null, null, null])
  assert.equal(time.title, 'Thay dầu'); assert.equal(time.version, 3)
  assert.equal('actorId' in time, false); assert.equal('vehicleId' in time, false)
  const distance = planWriteRequest({ ...fields, mode: 'Distance' }, null)
  assert.deepEqual([distance.baselineDate, distance.cycleMonths, distance.thresholdDays], [null, null, null])
  assert.equal(planFormSchema.safeParse({ ...fields, cycleKm: 0 }).success, false)
  assert.equal(planFormSchema.safeParse({ ...fields, thresholdKm: 5001 }).success, false)
  assert.equal(planFormSchema.safeParse({ ...fields, baselineDate: '2999-01-01' }).success, false)
  assert.equal(planFormSchema.safeParse({ ...fields, mode: 'Time', baselineOdo: null, cycleKm: null, thresholdKm: null }).success, true)
})

test("plan HTTP mutations use cookie CSRF and explicit resource versions", async () => {
  const original = globalThis.fetch; resetSessionRequests()
  const calls: { path: string, init?: RequestInit }[] = []
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input); if (path.endsWith('/csrf')) return Response.json({ token: 'plan-csrf' })
      calls.push({ path, init })
      return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json(samplePlan())
    }
    const values = { ...planFormDefaults(undefined, 'car', 10000), title: 'Plan' }
    await api.savePlan('car', undefined, planWriteRequest(values, null))
    await api.savePlan('car', 'plan', planWriteRequest(values, 4))
    await api.pausePlan('car', 'plan', true, 5); await api.pausePlan('car', 'plan', false, 6)
    await api.deletePlan('car', 'plan', 7)
    assert.deepEqual(calls.map(x => x.init?.method), ['POST', 'PUT', 'POST', 'POST', 'DELETE'])
    assert.match(calls[2].path, /maintenance-plans\/plan\/pause$/)
    assert.equal(JSON.parse(String(calls[3].init?.body)).version, 6)
    assert.match(calls[4].path, /\?version=7$/)
    for (const call of calls) {
      assert.equal(call.init?.credentials, 'include')
      assert.equal((call.init?.headers as Record<string, string>)['X-CSRF-TOKEN'], 'plan-csrf')
    }
  } finally { globalThis.fetch = original; resetSessionRequests() }
})

test("authenticated garage loads server plans/evaluation only for plan.read vehicles; load error never becomes empty plans", async () => {
  const original = globalThis.fetch; resetSessionRequests()
  const seen: string[] = []; let fail = false
  const permissions: CurrentUserPermissionsResponse = { userId: 'actor', globalRoles: [], vehicles: [
    { vehicleId: 'owned', role: 'Owner', accessType: 'Owned', isArchived: false, permissions: ['vehicle.read','maintenance_plan.read'].map(code => ({ code, scope: 'all' })) },
    { vehicleId: 'viewed', role: 'Viewer', accessType: 'Shared', isArchived: false, permissions: [{ code: 'vehicle.read', scope: 'all' }] },
  ] }
  const actor = { id: 'actor', name: 'Actor', email: 'actor@example.test', phone: '', roles: [], accountStatus: 'Active', emailVerified: true }
  try {
    globalThis.fetch = async input => {
      const path = String(input); seen.push(path)
      if (path.includes('/vehicles?')) return Response.json({ vehicles: ['owned','viewed'].map(id => ({ id, odometer: 10000, currentOdo: 10000, vehicleType: 'Car', odometerUnit: 'Kilometres', fuelType: 'Gasoline' })) })
      if (path.endsWith('/evaluation')) return fail ? Response.json({ title: 'Evaluation unavailable' }, { status: 503 }) : Response.json(samplePlan().evaluation)
      if (path.endsWith('/maintenance-plans')) { const { evaluation, ...plan } = samplePlan({ vehicleId: 'owned' }); return Response.json([plan]) }
      return Response.json([])
    }
    const loaded = await api.get(actor, undefined, permissions)
    assert.equal(loaded.plans.length, 1); assert.equal(loaded.plans[0].evaluation.status, 'Due')
    assert.deepEqual(loaded.maintenanceVehicleIds, ['owned'])
    assert.equal(seen.some(path => path.includes('/viewed/maintenance-plans')), false)
    fail = true
    await assert.rejects(api.get(actor, undefined, permissions), error => error instanceof ApiError && error.status === 503)
  } finally { globalThis.fetch = original; resetSessionRequests() }
})

test("permission demotion removes vehicle maintenance summaries as well as plan records", () => {
  const populated: Garage = { ...garage, maintenanceAvailable: true, maintenanceVehicleIds: ['vehicle-1'], plans: [samplePlan()] }
  const reduced = accessibleGarage(populated, grants, 'user-1')!
  assert.deepEqual(reduced.maintenanceVehicleIds, [])
  assert.equal(reduced.plans.length, 0)
})

test("ODO validation rejects future dates and invalid values", () => {
  const entry = {
    id: "reading-1",
    vehicleId: vehicle.id,
    kind: "odo" as const,
    title: "ODO",
    date: today(),
    odo: 30000,
    cost: 0,
    liters: 0,
    note: "",
  }
  assert.doesNotThrow(() => validateEntry(garage, entry))
  assert.throws(
    () => validateEntry(garage, { ...entry, date: "2999-01-01" }),
    /tương lai/,
  )
  assert.throws(() => validateEntry(garage, { ...entry, odo: -1 }), /không âm/)
})

test("current ODO is derived from vehicle base and readings", () => {
  assert.equal(odoOf(vehicle, []), 30000)
  assert.equal(
    odoOf(vehicle, [
      {
        id: "reading-2",
        vehicleId: vehicle.id,
        kind: "odo",
        title: "ODO",
        date: today(),
        odo: 30125,
        cost: 0,
        liters: 0,
        note: "",
      },
    ]),
    30125,
  )
})

test("login return preserves internal filters and rejects external or recursive navigation", () => {
  assert.equal(
    sessionReturnPath("/vehicles/vehicle-1?tab=odo#history"),
    "/vehicles/vehicle-1?tab=odo#history",
  )
  for (const value of [
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/login",
    "/login?from=/vehicles",
    "/register",
    "/verify-email",
    "/invitations/123#token=secret",
    "/vehicles?token=secret",
    "/reset-password#token=secret",
    "/\nexample.com",
    null,
    {},
  ]) {
    assert.equal(sessionReturnPath(value), "/")
  }
})

test("session restoration distinguishes expired cookies from server and network errors", async () => {
  const originalFetch = globalThis.fetch
  try {
    for (const status of [401, 503]) {
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ detail: "Không thể xác thực." }), {
          status,
        })
      await assert.rejects(
        api.me(),
        (error: unknown) =>
          error instanceof ApiError && error.status === status,
      )
    }
    globalThis.fetch = async () => {
      throw new TypeError("Network unavailable")
    }
    await assert.rejects(
      api.me(),
      (error: unknown) =>
        error instanceof TypeError && !(error instanceof ApiError),
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("protected API expiry notifies session boundary while other failures keep the account", async () => {
  const originalFetch = globalThis.fetch
  let expired = 0
  const unsubscribe = onUnauthorized(() => {
    expired += 1
  })
  const account = {
    id: "account-1",
    name: "Test",
    email: "test@example.com",
    phone: "",
    roles: [],
    accountStatus: "Active",
    emailVerified: true,
  }
  try {
    globalThis.fetch = async () => new Response("{}", { status: 503 })
    await assert.rejects(api.get(account), ApiError)
    assert.equal(expired, 0)
    globalThis.fetch = async () => new Response("{}", { status: 401 })
    await assert.rejects(api.get(account), ApiError)
    assert.equal(expired, 1)
    unsubscribe()
    await assert.rejects(api.get(account), ApiError)
    assert.equal(expired, 1)
  } finally {
    unsubscribe()
    globalThis.fetch = originalFetch
  }
})

test("an expired response from a previous account cannot expire the new session", async () => {
  const originalFetch = globalThis.fetch
  let expired = 0
  const unsubscribe = onUnauthorized(() => {
    expired += 1
  })
  let complete: (response: Response) => void = () => {}
  try {
    globalThis.fetch = () =>
      new Promise<Response>((resolve) => {
        complete = resolve
      })
    const request = api.get({
      id: "previous-account",
      name: "Old",
      email: "old@example.com",
      phone: "",
      roles: [],
      accountStatus: "Active",
      emailVerified: true,
    })
    resetSessionRequests()
    complete(new Response("{}", { status: 401 }))
    await assert.rejects(request, ApiError)
    assert.equal(expired, 0)
  } finally {
    unsubscribe()
    globalThis.fetch = originalFetch
  }
})
const grants: CurrentUserPermissionsResponse = {
  userId: "user-1",
  globalRoles: ["User"],
  vehicles: [
    {
      vehicleId: "vehicle-1",
      role: "Contributor",
      accessType: "Shared",
      isArchived: false,
      permissions: [
        { code: "vehicle.read", scope: "all" },
        { code: "fuel.update", scope: "own" },
        { code: "reminder.complete", scope: "ownOrAssigned" },
      ],
    },
    {
      vehicleId: "vehicle-2",
      role: "Viewer",
      accessType: "Shared",
      isArchived: false,
      permissions: [{ code: "vehicle.read", scope: "all" }],
    },
  ],
}

test("vehicle grants remain scoped to account, vehicle and actual authorship", () => {
  assert.equal(
    canPermission(grants, "user-1", "fuel.update", "vehicle-1"),
    false,
  )
  assert.equal(
    canPermission(grants, "user-1", "fuel.update", "vehicle-1", {
      createdByUserId: "user-1",
    }),
    true,
  )
  assert.equal(
    canPermission(grants, "user-1", "fuel.update", "vehicle-1", {
      createdByUserId: "other",
      assignedToUserId: "user-1",
    }),
    false,
  )
  assert.equal(
    canPermission(grants, "user-1", "reminder.complete", "vehicle-1", {
      assignedToUserId: "user-1",
    }),
    true,
  )
  assert.equal(
    canPermission(grants, "user-1", "reminder.complete", "vehicle-2", {
      assignedToUserId: "user-1",
    }),
    false,
  )
  assert.equal(
    canPermission(grants, "user-1", "vehicle.archive", "vehicle-1"),
    false,
  )
  assert.equal(
    canPermission(grants, "other", "vehicle.read", "vehicle-1"),
    false,
  )
  assert.equal(vehicleAccess(grants, "user-1", "missing"), undefined)
  const invalid = {
    ...grants,
    vehicles: [
      {
        ...grants.vehicles[0],
        permissions: [{ code: "vehicle.read", scope: "anything" }],
      },
    ],
  }
  assert.equal(
    canPermission(invalid, "user-1", "vehicle.read", "vehicle-1"),
    false,
  )
})

test("revocation removes vehicle, entries and plans without carrying another account cache", () => {
  const populated: Garage = {
    ...garage,
    entries: [
      {
        id: "e",
        vehicleId: "vehicle-1",
        kind: "odo",
        title: "ODO",
        date: "2026-01-01",
        odo: 10,
        cost: 0,
        liters: 0,
        note: "",
      },
    ],
    plans: [samplePlan({ id: "p", vehicleId: "vehicle-1", title: "Plan" })],
  }
  const revoked = accessibleGarage(
    populated,
    withoutVehicle(grants, "vehicle-1"),
    "user-1",
  )!
  assert.equal(revoked.vehicles.length, 0)
  assert.equal(revoked.entries.length, 0)
  assert.equal(revoked.plans.length, 0)
  assert.equal(
    accessibleGarage(populated, grants, "different-account"),
    undefined,
  )
  assert.equal(accessibleGarage(populated, undefined, "user-1"), undefined)
})

test("role demotion also purges cached resource data whose read grant was removed", () => {
  const populated: Garage = {
    ...garage,
    entries: [{ id: "fuel", vehicleId: "vehicle-1", kind: "fuel", title: "Fuel", date: "2026-01-01", odo: 10, cost: 100, liters: 2, note: "" }],
    plans: [samplePlan({ id: "plan", vehicleId: "vehicle-1", title: "Plan" })],
  }
  const reduced = accessibleGarage(populated, grants, "user-1")!
  assert.equal(reduced.vehicles.length, 1)
  assert.equal(reduced.entries.length, 0)
  assert.equal(reduced.plans.length, 0)
})

test("member HTTP mutations send target role/version, cookie credentials and CSRF", async () => {
  const originalFetch = globalThis.fetch
  const calls: { path: string; init?: RequestInit }[] = []
  resetSessionRequests()
  try {
    globalThis.fetch = async (input, init) => {
      calls.push({ path: String(input), init })
      if (String(input).endsWith("/csrf"))
        return Response.json({ token: "test-csrf" })
      if (init?.method === "DELETE") return new Response(null, { status: 204 })
      return Response.json({
        userId: "target",
        role: "Viewer",
        name: "Member",
        version: 3,
        joinedAtUtc: "2026-01-01T00:00:00Z",
      })
    }
    await api.updateVehicleMember("vehicle-1", "target", {
      role: "Viewer",
      version: 2,
    })
    await api.revokeVehicleMember("vehicle-1", "target", 3)
    assert.equal(calls[1].path, "/api/v1/vehicles/vehicle-1/members/target")
    assert.equal(calls[1].init?.method, "PATCH")
    assert.equal(calls[1].init?.credentials, "include")
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), {
      role: "Viewer",
      version: 2,
    })
    assert.equal(
      (calls[1].init?.headers as Record<string, string>)["X-CSRF-TOKEN"],
      "test-csrf",
    )
    assert.equal(
      calls[2].path,
      "/api/v1/vehicles/vehicle-1/members/target?version=3",
    )
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("forbidden/not-found vehicle responses invalidate only the current account vehicle", async () => {
  const originalFetch = globalThis.fetch
  const invalidated: string[] = []
  const unsubscribe = onVehicleAccessChanged((id) => invalidated.push(id))
  try {
    globalThis.fetch = async () => new Response("{}", { status: 403 })
    await assert.rejects(api.vehicleMembers("vehicle-1"), ApiError)
    assert.deepEqual(invalidated, ["vehicle-1"])
    let complete: (response: Response) => void = () => {}
    globalThis.fetch = () =>
      new Promise<Response>((resolve) => {
        complete = resolve
      })
    const old = api.vehicleMembers("old-vehicle")
    resetSessionRequests()
    complete(new Response("{}", { status: 404 }))
    await assert.rejects(old, ApiError)
    assert.deepEqual(invalidated, ["vehicle-1"])
  } finally {
    unsubscribe()
    globalThis.fetch = originalFetch
  }
})

test("successful data from a previous session cannot repopulate the new session", async () => {
  const originalFetch = globalThis.fetch
  let complete: (response: Response) => void = () => {}
  try {
    globalThis.fetch = () =>
      new Promise<Response>((resolve) => {
        complete = resolve
      })
    const old = api.currentPermissions()
    resetSessionRequests()
    complete(Response.json(grants))
    await assert.rejects(
      old,
      (error: unknown) => error instanceof ApiError && error.status === 401,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("auth forms validate registration locally and secret fragments preserve encoded tokens", () => {
  assert.equal(newPasswordSchema.safeParse("weak").success, false)
  assert.equal(newPasswordSchema.safeParse("ValidPassword@123").success, true)
  assert.equal(
    credentialsSchema(true).safeParse({
      name: "A",
      email: "bad",
      phone: "1",
      password: "weak",
    }).success,
    false,
  )
  assert.equal(
    credentialsSchema(false).safeParse({
      name: "",
      email: "a@example.com",
      phone: "",
      password: "old-password",
    }).success,
    true,
  )
  assert.deepEqual(
    readSecretFragment("#email=a%40example.com&token=abc%2B%2F%3D"),
    { email: "a@example.com", token: "abc+/=" },
  )
})

test("recovery and invitation APIs keep one-use secrets in POST bodies and cookie CSRF", async () => {
  const originalFetch = globalThis.fetch
  const calls: { path: string; init?: RequestInit }[] = []
  resetSessionRequests()
  try {
    globalThis.fetch = async (input, init) => {
      const path = String(input)
      calls.push({ path, init })
      if (path.endsWith("/csrf")) return Response.json({ token: "csrf-value" })
      if (
        path.endsWith("/forgot-password") ||
        path.endsWith("/verification-email")
      )
        return Response.json({ message: "Accepted" }, { status: 202 })
      if (path.endsWith("/preview"))
        return Response.json({
          id: "invite",
          vehicleId: "vehicle",
          vehicleName: "Car",
          role: "Viewer",
          status: "Pending",
          expiresAtUtc: "2026-11-10T00:00:00Z",
          version: 0,
        })
      return new Response(null, { status: 204 })
    }
    await api.forgotPassword("a@example.com")
    await api.requestVerification("a@example.com")
    await api.verifyEmail({ email: "a@example.com", token: "verify-secret" })
    await api.resetPassword({
      email: "a@example.com",
      token: "reset-secret",
      newPassword: "NewPassword@123",
    })
    await api.previewInvitation("invite", "invite-secret")
    await api.acceptInvitation("invite", "invite-secret")
    await api.rejectInvitation("invite", "invite-secret")
    assert.equal(calls.filter((call) => call.path.endsWith("/csrf")).length, 1)
    assert.equal(
      calls.some((call) => /secret|password=|token=/.test(call.path)),
      false,
    )
    for (const call of calls.slice(1)) {
      assert.equal(call.init?.method, "POST")
      assert.equal(call.init?.credentials, "include")
      assert.equal(
        (call.init?.headers as Record<string, string>)["X-CSRF-TOKEN"],
        "csrf-value",
      )
    }
    assert.deepEqual(JSON.parse(String(calls[3].init?.body)), {
      email: "a@example.com",
      token: "verify-secret",
    })
    assert.deepEqual(JSON.parse(String(calls[6].init?.body)), {
      token: "invite-secret",
    })
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("concurrent first mutations share CSRF and an account change cancels a pending command", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  let csrfCalls = 0
  let mutations = 0
  let complete: (response: Response) => void = () => {}
  try {
    globalThis.fetch = async (input) => {
      if (String(input).endsWith("/csrf")) {
        csrfCalls += 1
        return new Promise<Response>((resolve) => {
          complete = resolve
        })
      }
      mutations += 1
      return new Response(null, { status: 204 })
    }
    const first = api.acceptInvitation("invite", "secret")
    const second = api.rejectInvitation("invite", "secret")
    assert.equal(csrfCalls, 1)
    resetSessionRequests()
    complete(Response.json({ token: "old-account-token" }))
    const results = await Promise.allSettled([first, second])
    assert.equal(
      results.every((result) => result.status === "rejected"),
      true,
    )
    assert.equal(mutations, 0)
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})


test("ODO today uses current reading while historical insertion and edits use chronology", async () => {
  const { validateOdometer, today } = await import('../src/lib/models/garage.ts')
  const car = { ...vehicle, baseOdo: 10000, currentOdo: 70000 }
  const current = { id: 'fuel-today', vehicleId: car.id, kind: 'fuel' as const, title: 'Fuel', date: today(), odo: 70000, cost: 100, liters: 1, note: '' }
  assert.throws(() => validateOdometer(car, [current], { id: 'new', date: today(), odo: 65000 }), /ODO hiện tại/)
  validateOdometer(car, [current], { id: 'new', date: today(), odo: 70000 })
  validateOdometer(car, [current], { id: 'new', date: today(), odo: 75000 })
  const yesterday = new Date(today() + 'T00:00:00Z'); yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  validateOdometer(car, [current], { id: 'old', date: yesterday.toISOString().slice(0,10), odo: 65000 })
  validateOdometer(car, [current], { ...current, odo: 65000 }, true)
  assert.throws(() => validateOdometer(car, [current], { id: 'old', date: yesterday.toISOString().slice(0,10), odo: 75000 }), /không nhất quán/)
})


test("reminder read, snooze and push subscription mutations use session CSRF and scoped URLs", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const requests: Array<{ url: string; init?: RequestInit }> = []
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.endsWith('/csrf')) return Response.json({ token: 'reminder-csrf' })
      requests.push({ url, init })
      return new Response(null, { status: 204 })
    }
    await api.readReminder('notice')
    await api.saveReminderPreference('plan', { snoozedUntilUtc: '2026-12-09T01:00:00Z', emailEnabled: true })
    await api.subscribePush({ endpoint: 'https://fcm.googleapis.com/example', p256dh: 'public-key', auth: 'auth-key' })
    await api.unsubscribePush()
    assert.deepEqual(requests.map(r => r.url), [
      '/api/v1/reminder-notifications/notice/read', '/api/v1/reminder-notifications/plans/plan/preference',
      '/api/v1/reminder-notifications/push', '/api/v1/reminder-notifications/push'
    ])
    for (const request of requests) {
      assert.equal(request.init?.credentials, 'include')
      assert.equal((request.init?.headers as Record<string,string>)['X-CSRF-TOKEN'], 'reminder-csrf')
    }
    assert.deepEqual(JSON.parse(String(requests[1].init?.body)), { snoozedUntilUtc: '2026-12-09T01:00:00Z', emailEnabled: true })
  } finally { globalThis.fetch = originalFetch; resetSessionRequests() }
})

test("i18n dictionaries stay in full parity between Vietnamese and English", async () => {
  const { vi } = await import("../src/lib/i18n/vi.ts")
  const { en } = await import("../src/lib/i18n/en.ts")
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort())
  for (const key of Object.keys(vi) as Array<keyof typeof vi>) {
    assert.ok(vi[key].trim().length > 0, `Empty vi translation for ${key}`)
    assert.ok(en[key].trim().length > 0, `Empty en translation for ${key}`)
  }
})

test("English locale switches distance, volume, date, and number formats to US units while preserving Hours", async () => {
  const f = await import("../src/lib/i18n/formatters.ts")
  assert.equal(f.unitSystemForLocale("vi"), "metric")
  assert.equal(f.unitSystemForLocale("en"), "us")
  assert.equal(f.displayDistance(160.9344, "Kilometres", "us"), 100)
  assert.equal(f.storageDistance(100, "Kilometres", "us"), 160.93)
  assert.equal(f.displayDistance(100, "Miles", "us"), 100)
  assert.equal(f.displayDistance(100, "Miles", "metric"), 160.93)
  assert.equal(f.displayDistance(250, "Hours", "us"), 250)
  assert.equal(f.distanceUnitLabel("Kilometres", "en", "us"), "mi")
  assert.equal(f.distanceUnitLabel("Hours", "en", "us"), "hrs")
  assert.equal(f.distanceUnitLabel("Hours", "vi", "metric"), "giờ")
  assert.equal(f.displayVolume(3.785411784, "us"), 1)
  assert.equal(f.storageVolume(1, "us"), 3.785)
  assert.equal(f.volumeUnitLabel("en", "us"), "gal")
  assert.equal(f.volumeUnitLabel("vi", "metric"), "lít")
  assert.equal(f.formatDate("2026-12-09", "vi"), "09/12/2026")
  assert.equal(f.formatDate("2026-12-09", "en"), "12/09/2026")
  assert.equal(f.formatMoney(500000, "en"), "500,000 VND")
  assert.equal(f.localizeEntryTitle("fuel", "Nhiên liệu", "en"), "Fuel")
  assert.equal(f.localizeEntryTitle("odo", "Cập nhật ODO", "en"), "Odometer Update")
  assert.equal(f.localizeVehicleType("Ô tô", "en"), "Car")
  assert.equal(f.localizeVehicleType("Ô tô", "vi"), "Ô tô")
  assert.equal(
    f.localizeEvaluationReason(["ODO_DUE", "PLAN_PAUSED"], "ODO bằng hạn bảo dưỡng.", "en"),
    "Odometer reached the maintenance due point. Plan is paused.",
  )
  assert.equal(
    f.localizeEvaluationReason(["ODO_DUE"], "ODO bằng hạn bảo dưỡng.", "vi"),
    "ODO bằng hạn bảo dưỡng.",
  )
  assert.equal(f.localizeMessage("Đã lưu thay đổi.", "en"), "Changes saved.")
  assert.equal(f.localizeMessage("Xin chào Jon Do!", "en"), "Welcome back, Jon Do!")
  assert.equal(f.localizeMessage("Email không hợp lệ.", "en"), "Please enter a valid email address.")
})

<<<<<<< HEAD
test("admin catalog navigation is visible only for SystemAdmin or Admin global roles", async () => {
  const { visibleNavigation } = await import("../src/lib/models/appNavigation.ts")
  const allPerms = () => true
  const regular = visibleNavigation(allPerms, [])
  assert.equal(regular.some((g) => g.id === "admin"), false)
  const sysAdmin = visibleNavigation(allPerms, ["SystemAdmin"])
  assert.equal(sysAdmin.some((g) => g.id === "admin" && g.items.some((i) => i.to === "/admin/catalog")), true)
  const admin = visibleNavigation(allPerms, ["Admin"])
  assert.equal(admin.some((g) => g.id === "admin"), true)
})

test("admin catalog API supports includeInactive reads and CSRF-protected brand/model mutations", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const calls: Array<{ url: string; init?: RequestInit }> = []
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.endsWith("/csrf")) return Response.json({ token: "catalog-csrf" })
      calls.push({ url, init })
      return Response.json({ id: "b1", vehicleType: "Car", vehicleBrandId: "b1", name: "VinFast", isActive: true, version: 1 })
    }
    await api.vehicleBrands("Car", true)
    await api.vehicleModels("b1", true)
    await api.createVehicleBrand({ vehicleType: "Car", name: "VinFast" })
    await api.updateVehicleBrand("b1", { vehicleType: "Car", name: "VinFast", isActive: false, version: 0 })
    await api.createVehicleModel({ vehicleBrandId: "b1", name: "VF 8" })
    await api.updateVehicleModel("m1", { vehicleBrandId: "b1", name: "VF 8", isActive: false, version: 0 })
    assert.deepEqual(
      calls.map((c) => `${c.init?.method ?? "GET"} ${c.url}`),
      [
        "GET /api/v1/vehicle-catalog/types/Car/brands?includeInactive=true",
        "GET /api/v1/vehicle-catalog/brands/b1/models?includeInactive=true",
        "POST /api/v1/vehicle-catalog/brands",
        "PUT /api/v1/vehicle-catalog/brands/b1",
        "POST /api/v1/vehicle-catalog/models",
        "PUT /api/v1/vehicle-catalog/models/m1",
      ],
    )
    for (const call of calls.slice(2)) {
      assert.equal(call.init?.credentials, "include")
      assert.equal((call.init?.headers as Record<string, string>)["X-CSRF-TOKEN"], "catalog-csrf")
    }
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("user settings API reads and updates remindersEnabled, staleOdoDays, thresholds, and version with CSRF", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const calls: Array<{ url: string; init?: RequestInit }> = []
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.endsWith("/csrf")) return Response.json({ token: "settings-csrf" })
      calls.push({ url, init })
      return Response.json({
        remindersEnabled: false,
        staleOdoDays: 45,
        thresholdDays: 14,
        thresholdKm: 1000,
        version: 2,
      })
    }
    const current = await api.settings()
    assert.equal(current.staleOdoDays, 45)
    const updated = await api.updateSettings({
      remindersEnabled: false,
      staleOdoDays: 45,
      thresholdDays: 14,
      thresholdKm: 1000,
      version: 1,
    })
    assert.equal(updated.version, 2)
    assert.deepEqual(
      calls.map((c) => `${c.init?.method ?? "GET"} ${c.url}`),
      ["GET /api/v1/settings", "PUT /api/v1/settings"],
    )
    assert.equal(calls[1].init?.credentials, "include")
    assert.equal(
      (calls[1].init?.headers as Record<string, string>)["X-CSRF-TOKEN"],
      "settings-csrf",
    )
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), {
      remindersEnabled: false,
      staleOdoDays: 45,
      thresholdDays: 14,
      thresholdKm: 1000,
      version: 1,
    })
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("activities and reportSummary APIs serialize date range, includeArchived, and paging query params", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const urls: string[] = []
  try {
    globalThis.fetch = async (input, init) => {
      urls.push(String(input))
      assert.equal(init?.credentials, "include")
      return Response.json({
        items: [],
        page: 2,
        pageSize: 20,
        totalCount: 0,
        totalPages: 0,
        totalCost: 0,
        totalLiters: 0,
        fuelCost: 0,
        serviceCost: 0,
        distanceKm: 0,
        fuelCount: 0,
        serviceCount: 0,
        transactionCount: 0,
        odoCount: 0,
        byVehicle: [],
        byMonth: [],
      })
    }
    await api.activities({
      vehicleId: "v1",
      from: "2026-01-01",
      to: "2026-12-31",
      kind: "fuel",
      q: "ron95",
      includeArchived: true,
      order: "asc",
      page: 2,
      pageSize: 20,
    })
    await api.reportSummary({
      vehicleId: "all",
      from: "2026-06-01",
      to: "2026-06-30",
      includeArchived: true,
    })
    assert.deepEqual(urls, [
      "/api/v1/activities?vehicleId=v1&from=2026-01-01&to=2026-12-31&kind=fuel&q=ron95&includeArchived=true&order=asc&page=2&pageSize=20",
      "/api/v1/reports/summary?from=2026-06-01&to=2026-06-30&includeArchived=true",
    ])
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("reminder delivery status and test-send APIs use scoped URLs, credentials, and CSRF", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const calls: Array<{ url: string; init?: RequestInit }> = []
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.endsWith("/csrf")) return Response.json({ token: "delivery-csrf" })
      calls.push({ url, init })
      return Response.json({
        workerEnabled: true,
        pollSeconds: 60,
        smtpConfigured: true,
        webPushConfigured: true,
        accountHasExternalEmail: true,
        accountRemindersEnabled: true,
        sessionHasPushSubscription: true,
        pendingDeliveries: 0,
        sentDeliveries: 2,
        channel: "Email",
        delivered: true,
        message: "OK",
      })
    }
    const status = await api.deliveryStatus()
    assert.equal(status.workerEnabled, true)
    await api.sendTestEmail()
    await api.sendTestPush()
    assert.deepEqual(
      calls.map((c) => `${c.init?.method ?? "GET"} ${c.url}`),
      [
        "GET /api/v1/reminder-notifications/delivery-status",
        "POST /api/v1/reminder-notifications/test-email",
        "POST /api/v1/reminder-notifications/test-push",
      ],
    )
    for (const call of calls.slice(1)) {
      assert.equal(call.init?.credentials, "include")
      assert.equal((call.init?.headers as Record<string, string>)["X-CSRF-TOKEN"], "delivery-csrf")
    }
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("ownership transfer APIs use scoped URLs, versions, cookie credentials, and CSRF", async () => {
  const originalFetch = globalThis.fetch
  resetSessionRequests()
  const calls: Array<{ url: string; init?: RequestInit }> = []
  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.endsWith("/csrf")) return Response.json({ token: "transfer-csrf" })
      calls.push({ url, init })
      return init?.method === "DELETE" || url.endsWith("/accept") || url.endsWith("/reject")
        ? new Response(null, { status: 204 })
        : Response.json([])
    }
    await api.vehicleOwnershipTransfers("v1")
    await api.initiateOwnershipTransfer("v1", { toUserId: "u2" })
    await api.cancelOwnershipTransfer("v1", "t1", 0)
    await api.ownershipTransferInbox()
    await api.acceptOwnershipTransfer("t1", 0)
    await api.rejectOwnershipTransfer("t2", 1)
    assert.deepEqual(
      calls.map((c) => `${c.init?.method ?? "GET"} ${c.url}`),
      [
        "GET /api/v1/vehicles/v1/ownership-transfers",
        "POST /api/v1/vehicles/v1/ownership-transfers",
        "DELETE /api/v1/vehicles/v1/ownership-transfers/t1?version=0",
        "GET /api/v1/ownership-transfers/inbox",
        "POST /api/v1/ownership-transfers/t1/accept",
        "POST /api/v1/ownership-transfers/t2/reject",
      ],
    )
    for (const call of [calls[1], calls[2], calls[4], calls[5]]) {
      assert.equal(call.init?.credentials, "include")
      assert.equal((call.init?.headers as Record<string, string>)["X-CSRF-TOKEN"], "transfer-csrf")
    }
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { toUserId: "u2" })
    assert.deepEqual(JSON.parse(String(calls[4].init?.body)), { version: 0 })
  } finally {
    globalThis.fetch = originalFetch
    resetSessionRequests()
  }
})

test("receipt upload and delete use multipart FormData, version, cookie credentials, and CSRF", async () => {
  const original = globalThis.fetch
  const calls: { url: string; init?: RequestInit }[] = []
  resetSessionRequests()
  globalThis.fetch = (async (url, init) => {
    if (String(url).endsWith("/auth/csrf")) return Response.json({ token: "receipt-csrf" })
    calls.push({ url: String(url), init })
    return Response.json({
      receiptUrl: init?.method === "DELETE" ? null : "/api/v1/vehicles/car-1/fuel-records/rec-1/receipt?v=abc",
      version: 2,
    })
  }) as typeof fetch
  try {
    const file = new File(["jpg"], "receipt.jpg", { type: "image/jpeg" })
    const uploaded = await api.uploadReceipt("car-1", "fuel", "rec-1", file, 1)
    assert.equal(calls[0].url, "/api/v1/vehicles/car-1/fuel-records/rec-1/receipt")
    assert.equal(calls[0].init?.method, "POST")
    const body = calls[0].init?.body as FormData
    assert.deepEqual([...body.keys()], ["file", "version"])
    assert.equal(body.get("version"), "1")
    assert.equal((calls[0].init?.headers as Record<string, string>)["X-CSRF-TOKEN"], "receipt-csrf")
    assert.equal(uploaded.version, 2)
    const deleted = await api.deleteReceipt("car-1", "service", "svc-1", 2)
    assert.equal(calls[1].url, "/api/v1/vehicles/car-1/service-records/svc-1/receipt?version=2")
    assert.equal(calls[1].init?.method, "DELETE")
    assert.equal(deleted.receiptUrl, null)
    assert.ok(calls.every((c) => c.init?.credentials === "include"))
  } finally {
    globalThis.fetch = original
    resetSessionRequests()
  }
})
