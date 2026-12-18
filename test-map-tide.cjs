const {chromium}=require('playwright'),assert=require('node:assert/strict'),cp=require('node:child_process');
(async()=>{
 let p=cp.spawn('python3',['-m','http.server','8766','--directory','public'],{stdio:'ignore'}),browser;
 try{
  await new Promise(r=>setTimeout(r,300));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,permissions:['geolocation'],geolocation:{latitude:34.65,longitude:135.433}});
  const page=await ctx.newPage();let errs=[];page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log(m.type(),m.text().slice(0,180))});
  await page.goto('http://127.0.0.1:8766/');
  const frame=page.frameLocator('#fishingMapFrame');
  // Network-independent data and tide; test map integration when Leaflet can load.
  await page.locator('[data-page=tide]').click();
  await page.locator('#tideResult').waitFor({state:'visible',timeout:25000});
  assert.match(await page.locator('#tideChartTitle').innerText(),/大阪/);
  assert(await page.locator('#tideChart svg').count());
  assert.equal(await page.locator('#tideHourList div').count(),24);
  await page.locator('#tideStationSearch').fill('伊東');
  await page.locator('#tideStation').selectOption('Z3');
  await page.locator('#tideDate').fill('2027-01-01');
  await page.waitForFunction(()=>document.querySelector('#tideChartTitle')?.textContent.includes('伊東')&&document.querySelector('#tideChartTitle')?.textContent.includes('01/01')&&!document.querySelector('#tideResult').hidden);
  assert.match(await page.locator('#tideHigh').innerText(),/cm/);
  await page.screenshot({path:'/tmp/castory-tide-mobile.png'});
  await page.locator('[data-page=map]').click();
  await frame.locator('#toggleTools').click();
  await frame.locator('#pointsInfo').waitFor({state:'visible'});
  console.log('point info',await frame.locator('#pointsInfo').innerText());
  console.log('base status',await frame.locator('#baseStatus').innerText());
  if((await frame.locator('#pointsInfo').innerText()).includes('全国')){
   await frame.locator('#toggleTools').click();
   await frame.getByRole('textbox',{name:'釣り場検索'}).fill('大蔵海岸');
   console.log('search',await frame.locator('#spots').innerText());
   await page.screenshot({path:'/tmp/castory-map-mobile.png'});
  }
  console.log('errors',errs);console.log('PASS: tide 2026/2027 with nearby station, station filter, graph, hourly and extrema');
 }finally{await browser?.close();p.kill()}
})().catch(e=>{console.error(e);process.exit(1)});
