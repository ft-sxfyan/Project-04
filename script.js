const API_KEY = 'e63b7a65de8ec964cce8422be6d07126';
const BASE    = 'https://api.openweathermap.org/data/2.5';

let useCelsius = true;
let rawData    = null; // { current, forecast, uv }
let savedCities = ['Karachi','Lahore','London','Dubai','Hyderabad'];
let lightningTimer;

// ── UNIT helpers ──
function toF(c){ return Math.round(c*9/5+32); }
function fmt(c){ return useCelsius ? Math.round(c)+'°' : toF(c)+'°'; }
function fmtSpeed(ms){ return Math.round(ms*3.6)+' km/h'; }

// ── WEATHER ICON mapper ──
function getIcon(id, isDay=true){
  if(id>=200&&id<300) return '⛈';
  if(id>=300&&id<400) return '🌦';
  if(id>=500&&id<510) return isDay?'🌧':'🌧';
  if(id===511)        return '🌨';
  if(id>=520&&id<600) return '🌧';
  if(id>=600&&id<700) return id===611||id===612?'🌨':'❄️';
  if(id===701)        return '🌫';
  if(id===711||id===721||id===731||id===741) return '🌫';
  if(id>=700&&id<800) return '🌫';
  if(id===800)        return isDay?'☀️':'🌙';
  if(id===801)        return isDay?'🌤':'🌙';
  if(id===802)        return '⛅';
  if(id>=803)         return '☁️';
  return '🌡';
}

// ── SKY TYPE ──
function getSkyType(id, isDay){
  if(id>=200&&id<300) return 'stormy';
  if(id>=300&&id<600) return 'rainy';
  if(id>=600&&id<700) return 'snowy';
  if(id===741||id===721||id===701) return 'foggy';
  if(id>=700&&id<800) return 'hazy';
  if(id===800||id===801) return isDay?'clear-day':'clear-night';
  return 'cloudy';
}

// ── FORMAT TIME ──
function fmtTime(unix, tz=0){
  const d = new Date((unix+tz)*1000);
  return d.toUTCString().slice(17,22);
}
function fmtHour(unix, tz=0){
  const d = new Date((unix+tz)*1000);
  const h = d.getUTCHours();
  const ampm = h>=12?'PM':'AM';
  return (h%12||12)+' '+ampm;
}
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function fmtDay(unix, tz=0){
  const d = new Date((unix+tz)*1000);
  return DAYS[d.getUTCDay()];
}

// ── FETCH ──
async function fetchWeather(city){
  showLoading(true);
  hideError();
  try {
    // Step 1: Current weather
    const curRes = await fetch(`${BASE}/weather?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`);
    if(!curRes.ok){
      const e = await curRes.json();
      throw new Error(e.message === 'city not found' ? `City "${city}" not found. Try a different name.` : e.message||'Failed to fetch weather.');
    }
    const cur = await curRes.json();

    // Step 2: 5-day forecast (free tier)
    const forRes  = await fetch(`${BASE}/forecast?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`);
    if(!forRes.ok) throw new Error('Failed to fetch forecast.');
    const forecast = await forRes.json();

    // Step 3: UV via One Call API 3.0 (no extra subscription needed for basic)
    // Fallback gracefully if UV fails — it's not critical
    const {lat,lon} = cur.coord;
    let uvVal = 0;
    try {
      const uvRes  = await fetch(`https://api.openweathermap.org/data/3.0/onecall?lat=${lat}&lon=${lon}&exclude=minutely,hourly,daily,alerts&appid=${API_KEY}&units=metric`);
      if(uvRes.ok){
        const uvData = await uvRes.json();
        uvVal = uvData.current?.uvi || 0;
      }
    } catch(_){ uvVal = 0; }

    rawData = { cur, forecast, uv: uvVal };
    render(rawData);

    // Save city to tabs
    const name = cur.name;
    if(!savedCities.find(c=>c.toLowerCase()===name.toLowerCase())){
      savedCities.unshift(name);
      if(savedCities.length>6) savedCities.pop();
    }
    renderTabs(name);

  } catch(e){
    showError(e.message || 'Could not fetch weather. Check your internet connection.');
    showLoading(false);
  }
}

// ── RENDER ──
function render({ cur, forecast, uv }){
  showLoading(false);

  const tz    = cur.timezone;
  const nowU  = cur.dt;
  const isDay = nowU > cur.sys.sunrise && nowU < cur.sys.sunset;
  const id    = cur.weather[0].id;
  const type  = getSkyType(id, isDay);

  // Sky & particles
  setupSky(type);

  // Main
  document.getElementById('loc-name').textContent  = cur.name+', '+cur.sys.country;
  document.getElementById('loc-sub').textContent   = new Date().toLocaleDateString('en',{weekday:'long',month:'long',day:'numeric'});
  document.getElementById('temp-big').textContent  = Math.round(cur.main.temp);
  document.getElementById('temp-unit').textContent = useCelsius?'°C':'°F';
  document.getElementById('cond-icon').textContent = getIcon(id,isDay);
  document.getElementById('cond-text').textContent = cur.weather[0].description;
  document.getElementById('temp-hi').textContent   = fmt(cur.main.temp_max);
  document.getElementById('temp-lo').textContent   = fmt(cur.main.temp_min);
  document.getElementById('feels').textContent     = fmt(cur.main.feels_like);

  // Stats
  document.getElementById('s-hum').textContent  = cur.main.humidity+'%';
  document.getElementById('s-wind').textContent = fmtSpeed(cur.wind.speed);
  document.getElementById('s-vis').textContent  = cur.visibility ? (cur.visibility/1000).toFixed(1)+' km' : '—';

  // Hourly (next 8 from forecast list)
  const hourly = forecast.list.slice(0,8);
  document.getElementById('hourly-scroll').innerHTML = hourly.map((h,i)=>{
    const hId   = h.weather[0].id;
    const hDay  = h.dt > cur.sys.sunrise && h.dt < cur.sys.sunset;
    const rain  = h.pop ? Math.round(h.pop*100)+'%' : '';
    return `<div class="hour-card glass ${i===0?'now':''}">
      <div class="hour-time">${i===0?'Now':fmtHour(h.dt,tz)}</div>
      <div class="hour-ico">${getIcon(hId,hDay)}</div>
      <div class="hour-temp">${fmt(h.main.temp)}</div>
      <div class="hour-rain">${rain}</div>
    </div>`;
  }).join('');

  // Weekly — group by day
  const dayMap = {};
  forecast.list.forEach(f=>{
    const key = fmtDay(f.dt, tz);
    if(!dayMap[key]) dayMap[key]={ hi:-999, lo:999, icons:[], pops:[], desc:'' };
    dayMap[key].hi   = Math.max(dayMap[key].hi, f.main.temp_max);
    dayMap[key].lo   = Math.min(dayMap[key].lo, f.main.temp_min);
    dayMap[key].icons.push(f.weather[0].id);
    dayMap[key].pops.push(f.pop||0);
    dayMap[key].desc = f.weather[0].description;
  });
  const days = Object.entries(dayMap).slice(0,7);
  document.getElementById('week-card').innerHTML = days.map(([day,v],i)=>{
    const mainId = v.icons[Math.floor(v.icons.length/2)];
    const rain   = Math.round(Math.max(...v.pops)*100);
    return `<div class="day-row">
      <span class="day-name">${i===0?'Today':day}</span>
      <span class="day-ico">${getIcon(mainId,true)}</span>
      <span class="day-desc">${v.desc}</span>
      <span class="day-rain">${rain?rain+'%':''}</span>
      <div class="day-temps"><span class="day-lo">${fmt(v.lo)}</span><span class="day-hi">${fmt(v.hi)}</span></div>
    </div>`;
  }).join('');

  // UV
  const uvVal = Math.round(uv);
  document.getElementById('d-uv').textContent    = uvVal;
  const uvLabels=['Low','Low','Low','Moderate','Moderate','Moderate','High','High','Very High','Very High','Very High','Extreme'];
  document.getElementById('d-uv-lbl').textContent = uvLabels[Math.min(uvVal,11)];
  setTimeout(()=>{ document.getElementById('uv-dot').style.left = Math.min(uvVal/11*100,96)+'%'; },200);

  // Pressure
  const pres = cur.main.pressure;
  document.getElementById('d-pres').textContent    = pres+' hPa';
  document.getElementById('d-pres-lbl').textContent= pres>1013?'High — Fair weather':pres<1000?'Low — Unsettled':'Normal';

  // Wind direction
  const wdeg  = cur.wind.deg||0;
  const wdirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  document.getElementById('d-wdir').textContent = wdirs[Math.round(wdeg/22.5)%16];
  setTimeout(()=>{ document.getElementById('compass-needle').style.transform=`rotate(${wdeg}deg)`; },200);

  // Sunrise / sunset
  const riseStr = fmtTime(cur.sys.sunrise, tz);
  const setStr  = fmtTime(cur.sys.sunset,  tz);
  document.getElementById('d-rise').textContent = riseStr;
  document.getElementById('d-set').textContent  = setStr;
  const nowMin   = new Date().getUTCHours()*60 + new Date().getUTCMinutes() + tz/60;
  const [rh,rm]  = riseStr.split(':').map(Number);
  const [sh,sm]  = setStr.split(':').map(Number);
  const rMin=rh*60+rm, sMin=sh*60+sm;
  const prog = Math.max(0,Math.min(100,(nowMin-rMin)/(sMin-rMin)*100));
  const dLen = sMin-rMin;
  document.getElementById('d-daylen').textContent = `${Math.floor(dLen/60)}h ${dLen%60}m daylight`;
  setTimeout(()=>{
    document.getElementById('sun-prog').style.width = prog+'%';
    document.getElementById('sun-dot').style.left   = prog+'%';
  },200);
}

// ── RE-RENDER on unit toggle (no refetch) ──
function rerenderUnits(){
  if(!rawData) return;
  const cur = rawData.cur;
  const tz  = cur.timezone;
  const nowU= cur.dt;
  const isDay=nowU>cur.sys.sunrise&&nowU<cur.sys.sunset;
  const id  = cur.weather[0].id;

  document.getElementById('temp-big').textContent  = useCelsius?Math.round(cur.main.temp):toF(cur.main.temp);
  document.getElementById('temp-unit').textContent = useCelsius?'°C':'°F';
  document.getElementById('temp-hi').textContent   = fmt(cur.main.temp_max);
  document.getElementById('temp-lo').textContent   = fmt(cur.main.temp_min);
  document.getElementById('feels').textContent     = fmt(cur.main.feels_like);

  const hourly = rawData.forecast.list.slice(0,8);
  document.getElementById('hourly-scroll').innerHTML = hourly.map((h,i)=>{
    const hId=h.weather[0].id, hDay=h.dt>cur.sys.sunrise&&h.dt<cur.sys.sunset;
    const rain=h.pop?Math.round(h.pop*100)+'%':'';
    return `<div class="hour-card glass ${i===0?'now':''}">
      <div class="hour-time">${i===0?'Now':fmtHour(h.dt,tz)}</div>
      <div class="hour-ico">${getIcon(hId,hDay)}</div>
      <div class="hour-temp">${fmt(h.main.temp)}</div>
      <div class="hour-rain">${rain}</div>
    </div>`;
  }).join('');

  const dayMap={};
  rawData.forecast.list.forEach(f=>{
    const key=fmtDay(f.dt,tz);
    if(!dayMap[key]) dayMap[key]={hi:-999,lo:999,icons:[],pops:[],desc:''};
    dayMap[key].hi=Math.max(dayMap[key].hi,f.main.temp_max);
    dayMap[key].lo=Math.min(dayMap[key].lo,f.main.temp_min);
    dayMap[key].icons.push(f.weather[0].id);
    dayMap[key].pops.push(f.pop||0);
    dayMap[key].desc=f.weather[0].description;
  });
  const days=Object.entries(dayMap).slice(0,7);
  document.getElementById('week-card').innerHTML=days.map(([day,v],i)=>{
    const mainId=v.icons[Math.floor(v.icons.length/2)];
    const rain=Math.round(Math.max(...v.pops)*100);
    return `<div class="day-row">
      <span class="day-name">${i===0?'Today':day}</span>
      <span class="day-ico">${getIcon(mainId,true)}</span>
      <span class="day-desc">${v.desc}</span>
      <span class="day-rain">${rain?rain+'%':''}</span>
      <div class="day-temps"><span class="day-lo">${fmt(v.lo)}</span><span class="day-hi">${fmt(v.hi)}</span></div>
    </div>`;
  }).join('');
}

// ── SKY & PARTICLES ──
function clearParticles(){
  document.getElementById('particles').innerHTML='';
  document.getElementById('fog').style.opacity='0';
  document.getElementById('sun').style.opacity='0';
  document.getElementById('moon').style.opacity='0';
  clearTimeout(lightningTimer);
}

function setupSky(type){
  const sky=document.getElementById('sky');
  sky.className='sky '+type;
  clearParticles();
  const p=document.getElementById('particles');

  if(type==='clear-day'){
    document.getElementById('sun').style.opacity='1';
    for(let i=0;i<3;i++){
      const c=document.createElement('div'); c.className='cloud';
      c.style.cssText=`width:${120+i*60}px;height:${40+i*20}px;top:${8+i*12}%;animation-duration:${35+i*15}s;animation-delay:${-i*10}s;opacity:${0.05+i*0.02}`;
      p.appendChild(c);
    }
  } else if(type==='clear-night'){
    document.getElementById('moon').style.opacity='1';
    drawStars();
  } else if(type==='cloudy'){
    for(let i=0;i<5;i++){
      const c=document.createElement('div'); c.className='cloud';
      c.style.cssText=`width:${150+i*50}px;height:${55+i*18}px;top:${5+i*10}%;animation-duration:${30+i*10}s;animation-delay:${-i*7}s;opacity:${0.1+i*0.02}`;
      p.appendChild(c);
    }
  } else if(type==='rainy'){
    for(let i=0;i<3;i++){
      const c=document.createElement('div'); c.className='cloud';
      c.style.cssText=`width:${160+i*40}px;height:${60+i*20}px;top:${3+i*8}%;animation-duration:${28+i*10}s;animation-delay:${-i*8}s;opacity:0.14`;
      p.appendChild(c);
    }
    for(let i=0;i<60;i++){
      const r=document.createElement('div'); r.className='rain-drop';
      const h=14+Math.random()*36;
      r.style.cssText=`left:${Math.random()*100}%;top:${-60}px;height:${h}px;animation-duration:${0.5+Math.random()*0.5}s;animation-delay:${-Math.random()*1.5}s`;
      p.appendChild(r);
    }
  } else if(type==='stormy'){
    for(let i=0;i<4;i++){
      const c=document.createElement('div'); c.className='cloud';
      c.style.cssText=`width:${180+i*40}px;height:${70+i*20}px;top:${2+i*7}%;animation-duration:${22+i*8}s;animation-delay:${-i*5}s;opacity:0.18`;
      p.appendChild(c);
    }
    for(let i=0;i<80;i++){
      const r=document.createElement('div'); r.className='rain-drop';
      r.style.cssText=`left:${Math.random()*100}%;top:-60px;height:${18+Math.random()*30}px;animation-duration:${0.35+Math.random()*0.3}s;animation-delay:${-Math.random()}s`;
      p.appendChild(r);
    }
    startLightning();
  } else if(type==='snowy'){
    for(let i=0;i<50;i++){
      const s=document.createElement('div'); s.className='snowflake';
      const sz=2+Math.random()*5;
      s.style.cssText=`left:${Math.random()*100}%;width:${sz}px;height:${sz}px;animation-duration:${4+Math.random()*6}s;animation-delay:${-Math.random()*8}s`;
      p.appendChild(s);
    }
  } else if(type==='foggy'||type==='hazy'){
    document.getElementById('fog').style.opacity='1';
    for(let i=0;i<3;i++){
      const c=document.createElement('div'); c.className='cloud';
      c.style.cssText=`width:${200+i*60}px;height:${80+i*30}px;top:${30+i*15}%;animation-duration:${40+i*15}s;animation-delay:${-i*12}s;opacity:0.15;filter:blur(20px)`;
      p.appendChild(c);
    }
  }
}

function startLightning(){
  const l=document.getElementById('lightning');
  function flash(){ l.classList.add('flash'); setTimeout(()=>l.classList.remove('flash'),200); lightningTimer=setTimeout(flash,3000+Math.random()*7000); }
  lightningTimer=setTimeout(flash,2000);
}

function drawStars(){
  const c=document.getElementById('stars-canvas');
  c.width=window.innerWidth; c.height=window.innerHeight;
  const ctx=c.getContext('2d');
  for(let i=0;i<220;i++){
    const x=Math.random()*c.width, y=Math.random()*c.height*0.7, r=Math.random()*1.5;
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=`rgba(255,255,255,${0.3+Math.random()*0.7})`; ctx.fill();
  }
}

// ── TABS ──
function renderTabs(active=''){
  document.getElementById('city-tabs').innerHTML = savedCities.map(c=>`
    <div class="city-tab ${c.toLowerCase()===active.toLowerCase()?'active':''}" onclick="fetchWeather('${c}')">${c}</div>
  `).join('');
}

// ── UI HELPERS ──
function showLoading(v){
  document.getElementById('loading').style.display = v?'block':'none';
}
function showError(msg){
  const el=document.getElementById('error-msg');
  el.textContent=msg; el.classList.add('show');
}
function hideError(){
  document.getElementById('error-msg').classList.remove('show');
}

// ── EVENTS ──
document.getElementById('search-btn').addEventListener('click',()=>{
  const v=document.getElementById('search-input').value.trim();
  if(v){ fetchWeather(v); document.getElementById('search-input').value=''; }
});
document.getElementById('search-input').addEventListener('keydown',e=>{
  if(e.key==='Enter'){ const v=e.target.value.trim(); if(v){ fetchWeather(v); e.target.value=''; } }
});
document.getElementById('unit-toggle').addEventListener('click',()=>{
  useCelsius=!useCelsius;
  document.getElementById('unit-toggle').classList.toggle('c-active',useCelsius);
  rerenderUnits();
});
document.getElementById('loc-pin').addEventListener('click',()=>{
  if(!navigator.geolocation){ showError('Geolocation not supported by your browser.'); return; }
  showLoading(true); hideError();
  navigator.geolocation.getCurrentPosition(
    pos=>{
      fetch(`${BASE}/weather?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&appid=${API_KEY}&units=metric`)
        .then(r=>{ if(!r.ok) throw new Error('Location lookup failed'); return r.json(); })
        .then(cur=>fetchWeather(cur.name))
        .catch(e=>{ showError(e.message||'Could not get weather for your location.'); showLoading(false); });
    },
    ()=>{ showError('Location access denied. Please allow location and try again.'); showLoading(false); });
});

// ── INIT ──
setupSky('clear-day');
renderTabs('Hyderabad');
fetchWeather('Hyderabad');