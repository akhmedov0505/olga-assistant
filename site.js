/* ==== KIT (поведение без оформления; этот блок не редактировать, свой код — ниже метки /KIT) ==== */
const doc = document;
const root = doc.documentElement;
root.classList.add('js');
const $ = (s, r = doc) => r.querySelector(s);
const $$ = (s, r = doc) => Array.from(r.querySelectorAll(s));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const SITE = root.dataset.site || 'site';

/* localStorage с префиксом сайта: на github.io все сайты делят один origin */
const store = {
  get(key, fallback = null) { try { const v = localStorage.getItem(SITE + ':' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(SITE + ':' + key, JSON.stringify(value)); return true; } catch { return false; } },
  del(key) { try { localStorage.removeItem(SITE + ':' + key); } catch { /* нет доступа к хранилищу */ } },
};

const fmtNum = (n) => Number(n).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ');
const fmtSum = (n) => fmtNum(n) + ' сум';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Telegram: открыть чат с готовым текстом (отправляет сам человек) */
const tgUrl = (user, text) => 'https://t.me/' + String(user).replace(/^@/, '') + (text ? '?text=' + encodeURIComponent(text) : '');
function openTelegram(user, text) {
  const url = tgUrl(user, text);
  const a = doc.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  doc.body.appendChild(a); a.click(); a.remove();
  return url;
}

function initNav() {
  const btn = $('[data-nav-toggle]');
  const nav = $('[data-nav]');
  if (!btn || !nav) return;
  const set = (open) => { btn.setAttribute('aria-expanded', String(open)); root.classList.toggle('nav-open', open); };
  set(false);
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('nav-open')) { set(false); btn.focus(); } });
  const wide = matchMedia('(min-width: ' + (btn.dataset.navBreak || '900') + 'px)');
  wide.addEventListener('change', (e) => { if (e.matches) set(false); });
}

function markCurrent() {
  const here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  $$('[data-nav] a[href]').forEach((a) => {
    const href = (a.getAttribute('href') || '').split('#')[0].split('?')[0].toLowerCase();
    if (!href || /^[a-z]+:/.test(href)) return;
    if (href === here || (here === 'index.html' && href === './')) a.setAttribute('aria-current', 'page');
  });
}

function initHeaderState() {
  const header = $('[data-header]');
  if (!header || !('IntersectionObserver' in window)) return;
  const s = doc.createElement('i');
  s.setAttribute('aria-hidden', 'true');
  s.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:32px;pointer-events:none;visibility:hidden';
  doc.body.prepend(s);
  new IntersectionObserver(([e]) => header.classList.toggle('is-stuck', !e.isIntersecting)).observe(s);
}

function initReveal(scope = doc) {
  const els = $$('[data-reveal]:not(.is-in)', scope);
  if (!els.length) return;
  const show = (el) => el.classList.add('is-in');
  if (reducedMotion.matches || !('IntersectionObserver' in window)) { els.forEach(show); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const d = Number(e.target.dataset.revealDelay || 0);
      if (d) setTimeout(show, d, e.target); else show(e.target);
      io.unobserve(e.target);
    }
  }, { rootMargin: '99999px 0px 0px 0px', threshold: 0 }); /* верхний запас: блок выше экрана (прыжок по якорю) тоже считается показанным */
  els.forEach((el) => io.observe(el));
}

/* <div data-accordion="single"> <button data-acc-btn aria-controls="id" aria-expanded="false"> … <div id="id" data-acc-panel><div>…</div></div> */
function initAccordion(scope = doc) {
  $$('[data-accordion]', scope).forEach((acc) => {
    if (acc.dataset.accReady) return;
    acc.dataset.accReady = '1';
    const single = acc.dataset.accordion === 'single';
    const pairs = $$('[data-acc-btn]', acc).map((btn) => [btn, doc.getElementById(btn.getAttribute('aria-controls'))]).filter((p) => p[1]);
    const set = (btn, panel, open) => {
      btn.setAttribute('aria-expanded', String(open));
      panel.toggleAttribute('data-open', open);
      panel.inert = !open;
    };
    pairs.forEach(([btn, panel]) => {
      set(btn, panel, btn.getAttribute('aria-expanded') === 'true');
      btn.addEventListener('click', () => {
        const open = btn.getAttribute('aria-expanded') !== 'true';
        if (single && open) pairs.forEach(([b, p]) => { if (b !== btn) set(b, p, false); });
        set(btn, panel, open);
      });
    });
  });
}

/* <div data-tabs> <div role="tablist"> <button role="tab" aria-controls="p1" aria-selected="true"> … <div role="tabpanel" id="p1"> */
function initTabs(scope = doc) {
  $$('[data-tabs]', scope).forEach((box) => {
    if (box.dataset.tabsReady) return;
    box.dataset.tabsReady = '1';
    const tabs = $$('[role="tab"]', box);
    if (!tabs.length) return;
    const select = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const p = doc.getElementById(t.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) tab.focus();
      box.dispatchEvent(new CustomEvent('tabs:change', { detail: { tab, id: tab.getAttribute('aria-controls') }, bubbles: true }));
      initReveal(box);
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t, false));
      t.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
        else if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
        else if (d) { e.preventDefault(); select(tabs[(i + d + tabs.length) % tabs.length], true); }
      });
    });
    select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0], false);
  });
}

/* <button data-dialog-open="id"> … <dialog id="id"> … <button data-dialog-close> */
function initDialogs() {
  doc.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-dialog-open]');
    if (opener) {
      const d = doc.getElementById(opener.dataset.dialogOpen);
      if (d) {
        e.preventDefault();
        d.dispatchEvent(new CustomEvent('dialog:open', { detail: { opener }, bubbles: true }));
        if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
      }
      return;
    }
    const closer = e.target.closest('[data-dialog-close]');
    const dlg = e.target.closest('dialog');
    if (dlg && (closer || e.target === dlg)) { if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open'); }
  });
}

/* Заявка в Telegram.
   <form data-tg-form data-tg="username" data-title="Заявка с сайта …"> поля с name и подписью (label или data-label) … <p data-form-status role="status"></p>
   События на форме: tg:compose (detail.lines — массив строк, можно дополнять), tg:sent (detail.text, detail.url). */
function formLines(form) {
  const groups = new Map();
  for (const el of Array.from(form.elements)) {
    if (!el.name || el.disabled || el.dataset.skip !== undefined) continue;
    if (['submit', 'button', 'reset', 'file'].includes(el.type)) continue;
    if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
    let v = String(el.value || '').trim();
    if (!v) continue;
    if (el.tagName === 'SELECT') v = (el.selectedOptions[0] && el.selectedOptions[0].textContent.trim()) || v;
    if (el.type === 'date') { const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) v = m[3] + '.' + m[2] + '.' + m[1]; }
    const group = el.closest('fieldset');
    const legend = (el.type === 'checkbox' || el.type === 'radio') && group ? group.querySelector('legend') : null;
    const lab = el.dataset.label || (legend && legend.textContent) || (el.id && form.querySelector('label[for="' + el.id + '"]') || el.closest('label') || {}).textContent || el.name;
    const key = lab.replace(/\s+/g, ' ').replace(/[*:]\s*$/, '').trim();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(v + (el.dataset.unit ? ' ' + el.dataset.unit : ''));
  }
  return Array.from(groups, ([k, vals]) => k + ': ' + vals.join(', '));
}

function initTgForms(scope = doc) {
  $$('form[data-tg-form]', scope).forEach((form) => {
    if (form.dataset.tgReady) return;
    form.dataset.tgReady = '1';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const lines = formLines(form);
      form.dispatchEvent(new CustomEvent('tg:compose', { detail: { lines }, bubbles: true }));
      const text = [form.dataset.title || 'Заявка с сайта', ...lines].join('\n').slice(0, 3200);
      const url = openTelegram(form.dataset.tg, text);
      const status = $('[data-form-status]', form);
      if (status) {
        status.innerHTML = 'Открываем Telegram с готовым текстом — останется нажать «Отправить». Не открылся? <a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Открыть чат вручную</a>';
        status.hidden = false;
      }
      form.dispatchEvent(new CustomEvent('tg:sent', { detail: { text, url, lines }, bubbles: true }));
    });
  });
}

/* Фото с серверов Telegram может не загрузиться: рамка [data-media] получает класс is-broken */
function initMediaFallback() {
  const mark = (img) => { const box = img.closest('[data-media]'); if (box) box.classList.add('is-broken'); };
  doc.addEventListener('error', (e) => { if (e.target && e.target.tagName === 'IMG') mark(e.target); }, true);
  $$('img').forEach((img) => { if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) mark(img); });
}

/* 3D: scene.js подгружается только рядом с экраном и только если WebGL есть */
function webglOK() {
  try {
    const c = doc.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch { return false; }
}
function initScenes() {
  const hosts = $$('[data-scene]');
  if (!hosts.length) return;
  const fail = (h) => h.classList.add('is-fallback');
  if (!('IntersectionObserver' in window) || !webglOK()) { hosts.forEach(fail); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const host = e.target;
      io.unobserve(host);
      import('./scene.js')
        .then((m) => m.mount(host, host.dataset.scene))
        .then((api) => { host.__scene = api || {}; host.dispatchEvent(new CustomEvent('scene:ready', { detail: host.__scene, bubbles: true })); })
        .catch((err) => { fail(host); if (window.__kitDebug) console.warn('3D:', err); });
    }
  }, { rootMargin: '300px 0px' });
  hosts.forEach((h) => io.observe(h));
}
/* вызвать метод сцены сейчас или когда она загрузится */
function sceneCall(host, method, ...args) {
  if (!host) return;
  const run = (api) => { if (api && typeof api[method] === 'function') api[method](...args); };
  if (host.__scene) run(host.__scene); else host.addEventListener('scene:ready', (e) => run(e.detail), { once: true });
}

function initKit() {
  initNav(); markCurrent(); initHeaderState(); initAccordion(); initTabs(); initDialogs(); initTgForms(); initMediaFallback(); initScenes(); initReveal();
  root.classList.add('kit-ready');
}
initKit();
/* ==== /KIT ==== */

/* ==== Ольга: общий черновик для главной, формы и памятки ==== */
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = isoOf(new Date());
const readDraft = () => {
  const d = store.get('draft', {}) || {};
  if (d.date && d.date < today) delete d.date; /* прошедший срок не восстанавливаем */
  return d;
};
const patchDraft = (part) => { const d = { ...readDraft(), ...part }; store.set('draft', d); return d; };
const CATS = ['Документы и переписка', 'Календарь и встречи', 'Поездки и брони', 'Покупки и заказы', 'Поиск информации', 'Другое'];
const amount = (text, full) => Math.min(1, String(text || '').trim().length / full);

/* главная: первая фраза попадает в черновик, строки проступают на карточке */
const starter = $('[data-starter]');
if (starter) {
  const scene = $('[data-scene="hero"]');
  const show = () => sceneCall(scene, 'setFill', starter.value.trim() ? amount(starter.value, 90) : .5);
  starter.value = readDraft().what || '';
  if (starter.value) show();
  starter.addEventListener('input', () => { patchDraft({ what: starter.value }); show(); });
}

/* форма: сборка текста, предпросмотр, черновик, сцена */
const form = $('#task-form');
if (form) {
  const scene = $('[data-scene="task"]');
  const preview = $('[data-preview]');
  const status = $('[data-form-status]', form);
  const freqBox = $('[data-freq]', form);
  const week = $('[data-week]', form);
  const f = form.elements;
  const TEXTS = ['what', 'date', 'freq', 'have', 'limits', 'access', 'result'];
  let sent = false, lastCat = null, lastDate = null;

  f.date.min = today;
  const start = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const b = doc.createElement('button');
    b.type = 'button';
    b.dataset.day = isoOf(d);
    b.setAttribute('aria-label', d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }));
    b.innerHTML = '<small>' + ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][d.getDay()] + '</small><b>' + d.getDate() + '</b>';
    week.append(b);
  }
  week.hidden = false;

  /* текст длиннее окна предпросмотра: нижний край растворяется, пока не прокручен до конца */
  const hintMore = () => preview.classList.toggle('has-more', preview.scrollHeight - preview.scrollTop - preview.clientHeight > 4);
  preview.addEventListener('scroll', hintMore, { passive: true });
  addEventListener('resize', hintMore);
  const collect = () => {
    const d = { category: f.category.value, repeat: f.repeat.value, files: f.files.checked };
    TEXTS.forEach((k) => { d[k] = f[k].value; });
    return d;
  };
  const fill = (d) => {
    TEXTS.forEach((k) => { f[k].value = d[k] || ''; });
    f.files.checked = !!d.files;
    $$('input[type="radio"]', form).forEach((r) => { r.checked = d[r.name] === r.value; });
  };
  const render = () => {
    const regular = f.repeat.value === 'Регулярно';
    freqBox.hidden = !regular;
    f.freq.disabled = !regular;
    $$('button', week).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.day === f.date.value)));
    preview.innerHTML = [form.dataset.title, ...formLines(form)].map((line, i) => {
      const at = i ? line.indexOf(': ') + 1 : 0;
      return at ? '<b>' + esc(line.slice(0, at)) + '</b>' + esc(line.slice(at)) : esc(line);
    }).join('\n');
    hintMore();
    const cat = CATS.indexOf(f.category.value);
    if (cat !== lastCat) { sceneCall(scene, 'setCategory', cat, cat < 0 ? '' : CATS[cat]); lastCat = cat; }
    const date = f.date.validity.valid ? f.date.value : '';
    if (date !== lastDate) { sceneCall(scene, 'setDate', date); lastDate = date; }
    const parts = [amount(f.what.value, 80) * 2, f.repeat.value ? 1 : 0, f.have.value.trim() || f.files.checked ? 1 : 0, f.result.value.trim() ? 1 : 0, f.limits.value.trim() || f.access.value.trim() ? 1 : 0];
    sceneCall(scene, 'setFill', Math.min(1, parts.reduce((a, b) => a + b, 0) / 5));
  };
  const changed = () => {
    if (sent) { sent = false; sceneCall(scene, 'setSent', false); status.hidden = true; }
    store.set('draft', collect());
    render();
  };

  fill(readDraft());
  if (f.limits.value || f.access.value) { const b = $('[data-more]', form); if (b.getAttribute('aria-expanded') !== 'true') b.click(); }
  render();
  form.addEventListener('input', changed);
  week.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    f.date.value = f.date.value === b.dataset.day ? '' : b.dataset.day;
    changed();
  });
  form.addEventListener('tg:sent', () => { sent = true; sceneCall(scene, 'setSent', true); });
  $('[data-clear]', form).addEventListener('click', () => {
    const old = collect();
    fill({});
    changed();
    store.del('draft'); store.del('checks');
    status.innerHTML = 'Форма очищена. <button type="button">Вернуть текст</button>';
    status.hidden = false;
    $('button', status).addEventListener('click', () => { fill(old); changed(); status.hidden = true; f.what.focus(); });
  });
}

/* памятка: поля пишут в тот же черновик, отметки хранятся отдельно */
const memo = $('[data-memo]');
if (memo) {
  const items = $$('[data-item]', memo);
  const checks = store.get('checks', {}) || {};
  const draft = readDraft();
  const count = $('[data-count]');
  const render = () => {
    let n = 0;
    items.forEach((li) => {
      const on = $('input[type="checkbox"]', li).checked;
      n += on;
      const row = $('[data-row="' + li.dataset.item + '"]');
      row.classList.toggle('is-done', on);
      $('.sr-only', row).textContent = on ? ', готово' : '';
    });
    count.textContent = 'Готово ' + n + ' из ' + items.length;
  };
  items.forEach((li) => {
    const key = li.dataset.item;
    const field = $('.field', li);
    const box = $('input[type="checkbox"]', li);
    if (field.type === 'date') field.min = today;
    field.value = draft[key] || '';
    box.checked = checks[key] ?? !!field.value.trim();
    const save = () => { checks[key] = box.checked; store.set('checks', checks); render(); };
    field.addEventListener('input', () => { patchDraft({ [key]: field.value }); box.checked = !!field.value.trim(); save(); });
    box.addEventListener('change', save);
  });
  render();
}
