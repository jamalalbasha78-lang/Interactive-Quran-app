// pwa-bridge.js — يربط الواجهة الثابتة على GitHub Pages بـ Google Apps Script ويدير العمل بدون إنترنت والمشاركة
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbzuLZU8_D8hkU4ZUm1ZC75tBUat3sDls1_9MTpkIjIguUvS8Cyxxx07iyQZuvQgAtAe/exec';

(function () {
  const OFFLINE_CACHE_FNS = { getKnowledgeData: 1, getExtrasData: 1 };
  const PIN_KEY = 'QURAN_PWA_PIN';
  let deferredPrompt = null;

  function getPin() { try { return localStorage.getItem(PIN_KEY) || ''; } catch (e) { return ''; } }
  function setPin(v) { try { localStorage.setItem(PIN_KEY, v || ''); } catch (e) {} }

  function readLocalFallback(fn) {
    try {
      if (fn === 'getDataVersion') {
        const c = JSON.parse(localStorage.getItem('QURAN_APP_CACHE_V8') || 'null');
        return c && c.version ? c.version : '0';
      }
      if (fn === 'getUserData') {
        const c = JSON.parse(localStorage.getItem('QURAN_APP_CACHE_V8') || 'null');
        if (c) return {
          mutashabihat: c.mutashabihat || [], notes: c.notes || [], miracles: c.miracles || [],
          lexicon: c.lexicon || [], quranByQuran: c.quranByQuran || [], quranByHadith: c.quranByHadith || []
        };
      }
      if (OFFLINE_CACHE_FNS[fn]) {
        const raw = localStorage.getItem('PWA_CACHE_' + fn);
        if (raw) return JSON.parse(raw);
      }
    } catch (e) {}
    return undefined;
  }

  async function callGas(fn, args) {
    if (!navigator.onLine) {
      const cached = readLocalFallback(fn);
      if (cached !== undefined) return cached;
      throw new Error('أنت في وضع بدون إنترنت — هذه العملية تحتاج اتصالاً بالشبكة.');
    }

    try {
      const res = await fetch(GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ fn: fn, args: args || [], pin: getPin() }),
        redirect: 'follow'
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json || !json.ok) {
        const msg = (json && json.error) ? json.error : 'خطأ غير معروف من الخادم';
        if (msg.indexOf('AUTH_PIN_REQUIRED') === 0) window.pwaAskPin();
        throw new Error(msg.replace('AUTH_PIN_REQUIRED: ', ''));
      }
      if (OFFLINE_CACHE_FNS[fn]) {
        try { localStorage.setItem('PWA_CACHE_' + fn, JSON.stringify(json.data)); } catch (e) {}
      }
      return json.data;
    } catch (err) {
      const cached = readLocalFallback(fn);
      if (cached !== undefined) return cached;
      throw err;
    }
  }

  if (!window.google || !window.google.script || !window.google.script.run) {
    function createRunner(onOk, onErr) {
      return new Proxy({}, {
        get(_, prop) {
          if (prop === 'withSuccessHandler') return fn => createRunner(fn, onErr);
          if (prop === 'withFailureHandler') return fn => createRunner(onOk, fn);
          return function (...args) {
            callGas(String(prop), args)
              .then(data => { if (typeof onOk === 'function') onOk(data); })
              .catch(err => {
                if (typeof onErr === 'function') onErr(err);
                else console.error('PWA Bridge:', err);
              });
          };
        }
      });
    }
    window.google = window.google || {};
    window.google.script = { run: createRunner(null, null) };
  }

  window.pwaAskPin = function () {
    const cur = getPin();
    const entered = prompt('أدخل رمز الحماية للحفظ في Google Sheets (اتركه فارغاً إذا لم تفعّل رمزاً):', cur);
    if (entered !== null) {
      setPin(entered.trim());
      if (typeof toast === 'function') toast(entered.trim() ? '🔐 تم حفظ رمز الحماية في هذا الجهاز' : '🔓 تم مسح رمز الحماية');
    }
  };

  window.pwaShareApp = async function () {
    const shareUrl = (window.location.origin + window.location.pathname).replace(/index\.html$/i, '');
    const shareTitle = 'تطبيق مع القرآن الكريم';
    const shareText = '📖 تطبيق مع القرآن الكريم — المصحف التفاعلي (يعمل بدون إنترنت) مع التفسير والحديث والأذكار المأثورة:\n';
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText + shareUrl);
        if (typeof toast === 'function') toast('📋 تم نسخ رابط التطبيق — يمكنك لصقه ومشاركته الآن');
        return;
      }
    } catch (e) {}
    prompt('انسخ رابط التطبيق للمشاركة:', shareUrl);
  };

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(e => console.log('SW:', e));
    });
  }

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById('pwaInstallBtn');
    if (btn) btn.style.display = 'inline-block';
  });

  window.pwaInstallApp = async function () {
    if (!deferredPrompt) {
      if (typeof toast === 'function') toast('من قائمة المتصفح ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»');
      return;
    }
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    const btn = document.getElementById('pwaInstallBtn');
    if (btn) btn.style.display = 'none';
  };

  function updateNetBadge() {
    const b = document.getElementById('pwaNetBadge');
    if (!b) return;
    const on = navigator.onLine;
    b.textContent = on ? '🟢 متصل' : '📴 بدون إنترنت';
    b.style.background = on ? 'rgba(255,255,255,0.16)' : '#b45309';
  }

  window.addEventListener('online', updateNetBadge);
  window.addEventListener('offline', updateNetBadge);
  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.querySelector('header > div:last-child');
    if (!bar) return;
    bar.insertAdjacentHTML('afterbegin',
      '<span id="pwaNetBadge" class="sync-btn" style="cursor:default;">🟢 متصل</span>' +
      '<button id="pwaInstallBtn" type="button" class="sync-btn" style="display:none;" onclick="pwaInstallApp()">📲 تثبيت</button>' +
      '<button type="button" class="sync-btn" onclick="pwaShareApp()" title="مشاركة رابط التطبيق">📤 مشاركة</button>' +
      '<button type="button" class="sync-btn" onclick="pwaAskPin()" title="رمز حماية الكتابة في الشيت">🔐</button>'
    );
    updateNetBadge();
  });
})();
