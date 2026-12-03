const { chromium, request } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:8464';
const apiBase = 'http://127.0.0.1:5164';
const pass = 'IsolatedTest@123';
const results = [];
const sql = s => execFileSync('docker', ['exec','-i','icarex-t02-db','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-c',s],{encoding:'utf8'});
async function main() {
 const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true});
 const actors = {};
 for(const role of ['Owner','Manager','Contributor','Viewer']) {
  const ctx = await request.newContext({baseURL:apiBase});
  const csrf = (await (await ctx.get('/api/v1/auth/csrf')).json()).token;
  const email = `t02-${role.toLowerCase()}-${Date.now()}@example.test`;
  const reg = await ctx.post('/api/v1/auth/register',{headers:{'X-CSRF-TOKEN':csrf},data:{name:role,email,password:pass,phone:''}});
  assert.equal(reg.status(),201,await reg.text()); const account=await reg.json();
  sql(`UPDATE "AspNetUsers" SET "EmailConfirmed"=true WHERE "Id"='${account.id}'`);
  if(role==='Owner') assert.equal((await ctx.post('/api/v1/auth/login',{headers:{'X-CSRF-TOKEN':csrf},data:{email,password:pass}})).status(),200);
  actors[role]={ctx,email,id:account.id,csrf};
 }
 const owner=actors.Owner;
 const brandId=crypto.randomUUID(),modelId=crypto.randomUUID();
 sql(`INSERT INTO vehicle_brands ("Id","VehicleType","Name","NormalizedName","IsActive","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${brandId}','Car','T02 Brand','T02 BRAND ${brandId}',true,now(),now(),0); INSERT INTO vehicle_models ("Id","VehicleBrandId","Name","NormalizedName","IsActive","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${modelId}','${brandId}','T02 Model','T02 MODEL',true,now(),now(),0)`);
 const carResponse=await owner.ctx.post('/api/v1/vehicles',{headers:{'X-CSRF-TOKEN':owner.csrf},data:{name:'T02 Browser Car',vehicleType:'Car',vehicleBrandId:brandId,vehicleModelId:modelId,fuelType:'Gasoline',odometerUnit:'Kilometres',odometer:10000}});
 assert.equal(carResponse.status(),201,await carResponse.text()); const car=await carResponse.json();
 for(const role of ['Manager','Contributor','Viewer']) sql(`INSERT INTO vehicle_members ("Id","VehicleId","UserId","Role","JoinedAtUtc","CreatedAtUtc","Version") VALUES ('${crypto.randomUUID()}','${car.id}','${actors[role].id}','${role}',now(),now(),0)`);
 async function pageFor(role) {
  const context=await browser.newContext({viewport:{width:1440,height:1000}}); const page=await context.newPage(); page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(20000);
  page.on('pageerror', e=>console.log('PAGE ERROR',e.message));
  await page.goto(base+'/dang-nhap'); await page.screenshot({path:'.tmp/t02-login.png'}); console.log('login page',role, await page.title()); await page.getByLabel(/^Email/).fill(actors[role].email); await page.getByLabel(/^Mật khẩu/).fill(pass);
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await page.waitForURL(base+'/'); await page.goto(base+'/xe/'+car.id); await page.getByRole('heading',{name:'T02 Browser Car',exact:true}).waitFor(); console.log('vehicle page',role);
  return page;
 }
 const page=await pageFor('Owner');
 await page.getByRole('button',{name:/^(Đổ nhiên liệu|Thêm nhiên liệu)$/}).click();
 const dialog=page.getByRole('dialog'); await dialog.getByLabel('Chi phí (VNĐ)',{exact:true}).fill('200000'); await dialog.getByLabel('Lượng nhiên liệu (lít)',{exact:true}).fill('10');
 await dialog.getByLabel('ODO (km)',{exact:true}).fill('10100');
 let lost=false;
 await page.route('**/fuel-records',async route=>{if(route.request().method()==='POST'&&!lost){lost=true;await route.fetch();await new Promise(resolve=>setTimeout(resolve,1000));await route.abort('failed');}else await route.continue();});
 await dialog.getByRole('button',{name:'Lưu bản ghi',exact:true}).click();
 assert.equal(await dialog.getByRole('button',{name:'Đang lưu...',exact:true}).isDisabled(),true);
 assert.equal(await dialog.getByRole('button',{name:'Đóng hộp thoại',exact:true}).isDisabled(),true);
 await dialog.getByRole('alert').waitFor();
 assert.equal(await dialog.getByLabel('Chi phí (VNĐ)',{exact:true}).inputValue(),'200000');
 assert.equal((await (await owner.ctx.get(`/api/v1/vehicles/${car.id}/fuel-records`)).json()).length,1);
 await dialog.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await dialog.waitFor({state:'hidden'});
 assert.equal((await (await owner.ctx.get(`/api/v1/vehicles/${car.id}/fuel-records`)).json()).length,1); results.push('Owner fuel create: lost response then retry preserves form and creates exactly one DB record');
 await page.getByRole('button',{name:'Thêm dịch vụ',exact:true}).click();
 await dialog.getByLabel('ODO (km)',{exact:true}).fill('10200'); await dialog.getByLabel('Nội dung 1',{exact:true}).fill('Thay dầu'); await dialog.getByLabel('Chi phí 1 (VNĐ)',{exact:true}).fill('150000');
 await dialog.getByRole('button',{name:'Thêm hạng mục',exact:true}).click(); await dialog.getByLabel('Nội dung 2',{exact:true}).fill('Sửa phanh'); await dialog.getByLabel('Chi phí 2 (VNĐ)',{exact:true}).fill('100000');
 await dialog.getByLabel('Loại hạng mục 2',{exact:true}).click(); await page.getByRole('option',{name:'Sửa chữa',exact:true}).click();
 await dialog.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await dialog.waitFor({state:'hidden'});
 const services=await (await owner.ctx.get(`/api/v1/vehicles/${car.id}/service-records`)).json(); assert.equal(services[0].items.length,2); assert.equal(services[0].cost,250000);
 assert.equal((await (await owner.ctx.get(`/api/v1/vehicles/${car.id}`)).json()).currentOdo,10200);
 await page.reload(); await page.getByRole('heading',{name:'T02 Browser Car',exact:true}).waitFor();
 await page.screenshot({path:'.tmp/t02-owner.png',fullPage:true}); results.push('Owner service multi-item Repair/Maintenance committed: cost 250000 and current ODO 10200 survive reload');
 for(const width of [768,360]) {
  await page.setViewportSize({width,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
  await page.screenshot({path:'.tmp/t02-'+width+'.png',fullPage:true});
 }
 await page.setViewportSize({width:1440,height:1000}); results.push('768px and 360px vehicle/history layouts have no page overflow');
 for(const role of ['Manager','Contributor','Viewer']) {
  const p=await pageFor(role);
  if(role==='Viewer') {assert.equal(await p.getByRole('button',{name:/^(Đổ nhiên liệu|Thêm nhiên liệu)$/}).count(),0); assert.equal(await p.getByRole('button',{name:'Thêm dịch vụ',exact:true}).count(),0);}
  else {await p.getByRole('button',{name:/^(Đổ nhiên liệu|Thêm nhiên liệu)$/}).click();await p.getByRole('dialog').waitFor();await p.getByRole('button',{name:'Hủy',exact:true}).click();}
  await p.goto(base+'/lich-su'); await p.getByRole('heading',{name:'Lịch sử hoạt động',exact:true}).waitFor();
  if(role==='Contributor'||role==='Viewer') assert.equal(await p.getByRole('button',{name:'Sửa Nhiên liệu',exact:true}).count(),0);
  await p.screenshot({path:'.tmp/t02-'+role.toLowerCase()+'.png',fullPage:true}); results.push(role+' browser permission checks passed');
 }
 for(const role of ['Owner','Manager','Contributor']) {
  const p=await pageFor(role); const d=p.getByRole('dialog');
  await p.goto(base+'/nhien-lieu'); await p.getByRole('button',{name:'Thêm nhiên liệu',exact:true}).click();
  await d.getByLabel('Chi phí (VNĐ)',{exact:true}).fill('123000'); await d.getByLabel('Lượng nhiên liệu (lít)',{exact:true}).fill('5'); await d.getByLabel('ODO (km)',{exact:true}).fill('9000');
  await d.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await d.getByRole('alert').waitFor();
  assert.equal(await d.getByLabel('Chi phí (VNĐ)',{exact:true}).inputValue(),'123000');
  await d.getByLabel('ODO (km)',{exact:true}).fill('10300'); await d.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await d.waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Sửa Nhiên liệu',exact:true}).filter({visible:true}).first().click();
  await d.getByLabel('Chi phí (VNĐ)',{exact:true}).fill('124000'); await d.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await d.waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Xóa Nhiên liệu',exact:true}).filter({visible:true}).first().click();
  await d.getByRole('button',{name:'Xác nhận xóa',exact:true}).click(); await d.waitFor({state:'hidden'});
  await p.goto(base+'/bao-duong'); await p.getByRole('button',{name:'Thêm dịch vụ',exact:true}).click();
  await d.getByLabel('ODO (km)',{exact:true}).fill('10400'); await d.getByLabel('Nội dung 1',{exact:true}).fill(role+' Service'); await d.getByLabel('Chi phí 1 (VNĐ)',{exact:true}).fill('50000');
  await d.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await d.waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Sửa '+role+' Service',exact:true}).filter({visible:true}).click(); await d.getByLabel('Chi phí 1 (VNĐ)',{exact:true}).fill('60000'); await d.getByRole('button',{name:'Lưu bản ghi',exact:true}).click(); await d.waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Xóa '+role+' Service',exact:true}).filter({visible:true}).click(); await d.getByRole('button',{name:'Xác nhận xóa',exact:true}).click(); await d.waitFor({state:'hidden'});
  results.push(role+' browser fuel + service create/update/delete and backend validation form retention passed');
 }
 assert.equal((await (await owner.ctx.get(`/api/v1/vehicles/${car.id}/fuel-records`)).json()).length,1);
 assert.equal((await (await owner.ctx.get(`/api/v1/vehicles/${car.id}/service-records`)).json()).length,1);
 assert.equal((await (await owner.ctx.get(`/api/v1/vehicles/${car.id}`)).json()).currentOdo,10200);
 fs.writeFileSync('.tmp/t02-browser-results.json',JSON.stringify({results},null,2)); await browser.close(); console.log(JSON.stringify(results,null,2));
}
main().catch(e=>{console.error(e);process.exit(1)});
