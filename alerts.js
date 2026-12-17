/* HavaShenas - weather alert cards (alerts.js)
   Uses Open-Meteo (forecast + marine + air quality). Reads `cities` and `citySelect` from index.html. */
(function () {
  'use strict';
  if (window.__hsAlerts) return;
  window.__hsAlerts = true;

  var LEVELS = {
    1: { name: 'توجه', color: '#ffd54a' },
    2: { name: 'خطر', color: '#ff9a3c' },
    3: { name: 'خطرناک', color: '#ff5252' }
  };

  var CSS = '' +
    '.hsa-wrap{margin-top:16px;animation:fadeInUp .8s ease-out .15s both}' +
    '.hsa-track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none;border-radius:var(--radius,24px)}' +
    '.hsa-track::-webkit-scrollbar{display:none}' +
    '.hsa-card{flex:0 0 100%;scroll-snap-align:center;box-sizing:border-box;min-height:118px;padding:18px 20px;' +
    'background:var(--glass-bg,rgba(255,255,255,.06));border:1px solid var(--glass-border,rgba(255,255,255,.12));' +
    'border-radius:var(--radius,24px);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);' +
    'box-shadow:var(--shadow,0 8px 32px rgba(0,0,0,.35));border-right:5px solid var(--hsa-c,#4facfe)}' +
    '.hsa-head{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--hsa-c,#4facfe)}' +
    '.hsa-head .ico{font-size:20px}' +
    '.hsa-msg{font-size:16px;font-weight:700;margin-top:8px;line-height:1.8}' +
    '.hsa-sub{font-size:12px;color:var(--text-dim,rgba(255,255,255,.65));margin-top:6px;line-height:1.7}' +
    '.hsa-bar{height:8px;border-radius:8px;background:rgba(255,255,255,.12);margin-top:10px;overflow:hidden;direction:ltr}' +
    '.hsa-bar>i{display:block;height:100%;border-radius:8px;background:var(--hsa-c,#4facfe)}' +
    '.hsa-dots{display:flex;justify-content:center;gap:8px;margin-top:10px}' +
    '.hsa-dots b{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.3);transition:all .25s}' +
    '.hsa-dots b.on{background:#fff;transform:scale(1.25)}';

  var st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  var wrap = document.createElement('div');
  wrap.className = 'hsa-wrap';
  wrap.id = 'alertsSection';
  wrap.style.display = 'none';
  var hero = document.getElementById('heroCard');
  if (hero && hero.parentNode) hero.insertAdjacentElement('afterend', wrap);
  else return;

  function fa(n, d) {
    return Number(n).toLocaleString('fa-IR', { maximumFractionDigits: d == null ? 0 : d, useGrouping: false });
  }
  function hhmm(iso) {
    return new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function lvl(v, t1, t2, t3) { return v >= t3 ? 3 : v >= t2 ? 2 : v >= t1 ? 1 : 0; }
  function lvlLow(v, t1, t2, t3) { return v < t3 ? 3 : v < t2 ? 2 : v < t1 ? 1 : 0; }

  // returns {val, idx} for max over window
  function peak(arr, s, n) {
    var best = null, bi = -1;
    for (var i = s; i < Math.min(arr.length, s + n); i++) {
      var v = arr[i];
      if (typeof v === 'number' && isFinite(v) && (best === null || v > best)) { best = v; bi = i; }
    }
    return best === null ? null : { val: best, idx: bi };
  }
  function trough(arr, s, n) {
    var best = null, bi = -1;
    for (var i = s; i < Math.min(arr.length, s + n); i++) {
      var v = arr[i];
      if (typeof v === 'number' && isFinite(v) && (best === null || v < best)) { best = v; bi = i; }
    }
    return best === null ? null : { val: best, idx: bi };
  }
  function startIdx(times, curTime) {
    var ref = String(curTime).slice(0, 13) + ':00';
    var i = times.findIndex(function (t) { return t >= ref; });
    return i < 0 ? 0 : i;
  }

  var seq = 0;

  async function build() {
    var my = ++seq;
    if (typeof cities === 'undefined' || typeof citySelect === 'undefined') return;
    var c = cities[citySelect.value];
    if (!c) return;

    var base = 'latitude=' + c.lat + '&longitude=' + c.lon + '&timezone=auto&forecast_days=2';
    var urls = {
      wx: 'https://api.open-meteo.com/v1/forecast?' + base +
        '&current=weather_code&wind_speed_unit=kn' +
        '&hourly=wind_speed_10m,wind_gusts_10m,apparent_temperature,visibility,weather_code',
      sea: 'https://marine-api.open-meteo.com/v1/marine?' + base +
        '&hourly=wave_height,wave_period&cell_selection=sea',
      air: 'https://air-quality-api.open-meteo.com/v1/air-quality?' + base +
        '&current=us_aqi,pm10&hourly=pm10'
    };

    var res = await Promise.all([
      getJSON(urls.wx).catch(function () { return null; }),
      getJSON(urls.sea).catch(function () { return null; }),
      getJSON(urls.air).catch(function () { return null; })
    ]);
    if (my !== seq) return;

    var wx = res[0], sea = res[1], air = res[2];
    var alerts = [];
    var N = 24;

    if (wx && wx.hourly && wx.current) {
      var h = wx.hourly;
      var s = startIdx(h.time, wx.current.time);

      var wind = peak(h.wind_speed_10m, s, N);
      var gust = peak(h.wind_gusts_10m, s, N);
      var lw = wind ? lvl(wind.val, 20, 27, 34) : 0;
      var lg = gust ? lvl(gust.val, 27, 34, 41) : 0;
      var lW = Math.max(lw, lg);
      if (lW > 0) {
        var pk = lg >= lw && gust ? gust : wind;
        alerts.push({
          level: lW, icon: '💨',
          title: 'هشدار باد',
          msg: 'باد تا ' + fa(wind.val) + ' گره' + (gust ? ' و تندباد تا ' + fa(gust.val) + ' گره' : '') + ' پیش‌بینی می‌شود.',
          sub: 'اوج: حدود ساعت ' + hhmm(h.time[pk.idx]) + (lW >= 2 ? ' • دریانوردی با قایق کوچک توصیه نمی‌شود.' : ''),
          marine: true
        });
      }

      var heat = peak(h.apparent_temperature, s, N);
      if (heat) {
        var lh = lvl(heat.val, 40, 45, 50);
        if (lh > 0) alerts.push({
          level: lh, icon: '🥵',
          title: 'هشدار گرما',
          msg: 'دمای احساسی تا ' + fa(heat.val) + ' درجه می‌رسد.',
          sub: 'اوج: حدود ساعت ' + hhmm(h.time[heat.idx]) + ' • در ساعات گرم از فعالیت سنگین در فضای باز پرهیز کنید.'
        });
      }

      var vis = trough(h.visibility, s, N);
      if (vis) {
        var lv = lvlLow(vis.val, 5000, 2000, 1000);
        if (lv > 0) alerts.push({
          level: lv, icon: '🌫️',
          title: 'دید افقی کم',
          msg: 'دید افقی تا ' + fa(vis.val / 1000, 1) + ' کیلومتر کاهش می‌یابد.',
          sub: 'کمترین دید: حدود ساعت ' + hhmm(h.time[vis.idx]) + ' • مه یا گردوغبار؛ در رانندگی و دریانوردی احتیاط کنید.',
          marine: true
        });
      }

      var tl = 0, ti = -1;
      for (var i = s; i < Math.min(h.weather_code.length, s + 12); i++) {
        var code = h.weather_code[i];
        var l = code === 99 || code === 96 ? 3 : code === 95 ? 2 : 0;
        if (l > tl) { tl = l; ti = i; }
      }
      if (tl > 0) alerts.push({
        level: tl, icon: '⛈️',
        title: 'رعد و برق',
        msg: 'احتمال رعدوبرق در ساعات آینده وجود دارد.',
        sub: 'حدود ساعت ' + hhmm(h.time[ti]) + ' • از قرار گرفتن در فضای باز و دریا پرهیز کنید.',
        marine: true
      });
    }

    if (sea && sea.hourly && sea.hourly.wave_height) {
      var sh = sea.hourly;
      var ss = startIdx(sh.time, (wx && wx.current && wx.current.time) || new Date().toISOString());
      var wave = peak(sh.wave_height, ss, N);
      if (wave) {
        var lwv = lvl(wave.val, 1, 1.5, 2.5);
        if (lwv > 0) {
          var per = sh.wave_period && typeof sh.wave_period[wave.idx] === 'number' ? ' • دوره موج ' + fa(sh.wave_period[wave.idx]) + ' ثانیه' : '';
          alerts.push({
            level: lwv, icon: '🌊',
            title: 'هشدار موج',
            msg: 'ارتفاع موج تا ' + fa(wave.val, 1) + ' متر پیش‌بینی می‌شود.',
            sub: 'اوج: حدود ساعت ' + hhmm(sh.time[wave.idx]) + per + (lwv >= 2 ? ' • برای قایق کوچک خطرناک است.' : ''),
            marine: true
          });
        }
      }
    }

    var aqiCard = null;
    if (air && air.current && typeof air.current.us_aqi === 'number') {
      var aqi = Math.round(air.current.us_aqi);
      var lab, col;
      if (aqi <= 50) { lab = 'کیفیت هوا خوب است'; col = '#4ade80'; }
      else if (aqi <= 100) { lab = 'کیفیت هوا قابل قبول است'; col = '#ffd54a'; }
      else if (aqi <= 150) { lab = 'ناسالم برای گروه‌های حساس'; col = '#ff9a3c'; }
      else if (aqi <= 200) { lab = 'کیفیت هوا ناسالم است'; col = '#ff5252'; }
      else { lab = 'کیفیت هوا بسیار ناسالم است'; col = '#c04dff'; }
      aqiCard = { aqi: aqi, lab: lab, col: col, pm10: air.current.pm10 };

      if (air.hourly && air.hourly.pm10) {
        var as = startIdx(air.hourly.time, air.current.time);
        var dust = peak(air.hourly.pm10, as, N);
        if (dust) {
          var ld = lvl(dust.val, 150, 250, 350);
          if (ld > 0) alerts.push({
            level: ld, icon: '🌪️',
            title: 'هشدار گردوغبار',
            msg: 'غلظت ذرات معلق (PM10) تا ' + fa(dust.val) + ' می‌رسد.',
            sub: 'اوج: حدود ساعت ' + hhmm(air.hourly.time[dust.idx]) + ' • افراد حساس بیرون از منزل مراقب باشند و ماسک بزنند.'
          });
        }
      }
    }

    alerts.sort(function (a, b) { return b.level - a.level; });

    var cards = [];
    alerts.forEach(function (a) {
      var L = LEVELS[a.level];
      cards.push({ color: L.color, head: a.icon + ' ' + a.title + ' • سطح ' + L.name, ico: '', msg: a.msg, sub: a.sub, marine: a.marine });
    });
    if (aqiCard) {
      cards.push({
        color: aqiCard.col, head: '🍃 کیفیت هوا', msg: 'شاخص ' + fa(aqiCard.aqi) + ' — ' + aqiCard.lab,
        sub: '', bar: Math.min(aqiCard.aqi / 300, 1)
      });
    }
    if (!alerts.length) {
      cards.unshift({ color: '#4ade80', head: '✅ بدون هشدار', msg: 'در ۲۴ ساعت آینده هشدار مهمی برای این منطقه نیست.', sub: 'آستانه‌ها: باد، موج، گرما، دید و رعدوبرق' });
    }
    if (alerts.some(function (a) { return a.marine; })) {
      cards[0].note = true;
    }

    render(cards, alerts.some(function (a) { return a.marine; }));
  }

  function render(cards, hasMarine) {
    wrap.innerHTML = '';
    var track = document.createElement('div');
    track.className = 'hsa-track';
    var dots = document.createElement('div');
    dots.className = 'hsa-dots';

    cards.forEach(function (cd, i) {
      var el = document.createElement('div');
      el.className = 'hsa-card';
      el.style.setProperty('--hsa-c', cd.color);

      var head = document.createElement('div');
      head.className = 'hsa-head';
      head.textContent = cd.head;
      el.appendChild(head);

      var msg = document.createElement('div');
      msg.className = 'hsa-msg';
      msg.textContent = cd.msg;
      el.appendChild(msg);

      if (cd.bar != null) {
        var bar = document.createElement('div');
        bar.className = 'hsa-bar';
        var fill = document.createElement('i');
        fill.style.width = Math.round(cd.bar * 100) + '%';
        bar.appendChild(fill);
        el.appendChild(bar);
      }

      var subTxt = cd.sub || '';
      if (cd.marine && hasMarine) subTxt += (subTxt ? ' • ' : '') + 'داده مدل عددی است؛ برای تصمیم نهایی هشدار رسمی را هم ببینید.';
      if (subTxt) {
        var sub = document.createElement('div');
        sub.className = 'hsa-sub';
        sub.textContent = subTxt;
        el.appendChild(sub);
      }

      track.appendChild(el);
      var d = document.createElement('b');
      if (i === 0) d.className = 'on';
      dots.appendChild(d);
    });

    track.addEventListener('scroll', function () {
      var w = track.clientWidth || 1;
      var idx = Math.round(Math.abs(track.scrollLeft) / w);
      Array.prototype.forEach.call(dots.children, function (b, i) {
        b.classList.toggle('on', i === idx);
      });
    }, { passive: true });

    wrap.appendChild(track);
    if (cards.length > 1) wrap.appendChild(dots);
    wrap.style.display = '';
  }

  function safeBuild() { build().catch(function (e) { console.error('alerts error:', e); }); }

  if (typeof citySelect !== 'undefined') citySelect.addEventListener('change', safeBuild);
  safeBuild();
  setInterval(safeBuild, 10 * 60 * 1000);
})();
