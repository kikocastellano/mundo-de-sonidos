// Puerta para padres y zona de padres.
import { availableVoices, sayName, sfx } from '../audio';
import { billingStatus, billingBusy, buy, offer, canBuy, isAndroid, onBillingChange, price, refreshBilling, restore, testUnlockAllowed } from '../billing';
import { ANIMALS, type Lang } from '../data';
import { t, tr } from '../i18n';
import { save, startTrial, store, trialActive, trialAvailable, weekSummary } from '../store';
import { $, art, backBtn, esc, go, icon } from '../ui';

let unlockedUntil = 0;
export function lockParents() { unlockedUntil = 0; }
let offBilling: (() => void) | null = null;

export function parents(root: HTMLElement, next: string | null) {
  const show = () => next === 'premium' ? renderPremiumScreen(root) : parentArea(root, next);
  if (Date.now() < unlockedUntil) { show(); queueMicrotask(() => void refreshBilling(true)); return; }
  // Pregunta rápida para adultos: una suma que un niño pequeño no sabe hacer
  const a = 25 + Math.floor(Math.random() * 40), b = 17 + Math.floor(Math.random() * 40), ok = a + b;
  root.innerHTML = `
    <section class="screen parents gate">
      <header class="topbar">${backBtn('/')}<h2>${t('parents')}</h2><span class="spacer"></span></header>
      <div class="panel">
        <div class="gate-lock">${icon.lock}</div>
        <p class="hint">${t('gateHint')}</p>
        <p class="gate-q">${a} + ${b} = ?</p>
        <form class="gate-answer"><input class="kid-name" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="3" required aria-label="${tr('Resultado', 'Answer', 'Resultado')}" autocomplete="off" /><button class="pill" type="submit">${tr('Continuar', 'Continue', 'Continuar')}</button></form>
      </div>
    </section>`;
  root.querySelector('.gate-answer')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const answer = root.querySelector<HTMLInputElement>('.gate-answer input')?.value ?? '';
    if (answer.trim() && Number(answer) === ok) {
      unlockedUntil = Date.now() + 10 * 60_000; sfx('win'); show(); void refreshBilling(true);
    } else { sfx('oops'); go('/'); }
  });
}

function parentArea(root: HTMLElement, next: string | null) {
  root.innerHTML = `
    <section class="screen parents">
      <header class="topbar">${backBtn('/')}<h2>${t('parents')}</h2><span class="spacer"></span></header>
      ${weekPanel()}
      ${next === 'valorar' ? ratePanel() : ''}
      ${paywallPanel(next)}
      <div class="panel settings">
        <div class="row"><span>${t('language')}</span>
          <div class="seg">${(['es', 'en', 'pt'] as const).map((l) => `<button data-lang="${l}" class="${store.lang === l ? 'on' : ''}">${{ es: 'Español', en: 'English', pt: 'Português' }[l]}</button>`).join('')}</div></div>
        <div class="row"><span>${t('kidName')}</span><input class="kid-name" maxlength="20" value="${esc(store.kid)}" autocomplete="off" /></div>
        <div class="row"><span>${t('voice')}</span>
          <select class="voice-select" aria-label="${t('voice')}">${availableVoices().map((v, i) => `<option value="${v.name}" ${(store.voice[store.lang] ? store.voice[store.lang] === v.name : i === 0) ? 'selected' : ''}>${v.name.replace(/^(Microsoft|Google|Apple)\s*/i, '').replace(/\s*-\s*.*$/, '')} (${v.lang})</option>`).join('') || '<option>—</option>'}</select></div>
        <div class="row"><span>${t('sound')}</span>
          <button class="toggle ${store.muted ? '' : 'on'}" aria-pressed="${!store.muted}">${store.muted ? icon.mute : icon.speaker}</button></div>
      </div>
      <div class="panel credits"><h3>${t('credits')}</h3><p>${t('creditsBody')}</p><p class="muted">${t('privacy')}</p>
        <div class="link-row"><button class="pill" data-go="/creditos">${t('credits')}</button><a class="pill" href="./privacidad.html" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">${tr('Privacidad', 'Privacy', 'Privacidade')}</a></div></div>
      ${!testUnlockAllowed() ? '' : `<div class="panel settings"><div class="row"><span>${tr('Probar premium (solo pruebas, sin pago)', 'Try premium (testing only, no payment)', 'Testar premium (só testes, sem pagamento)')}</span>
        <button class="toggle premium-test ${store.premium ? 'on' : ''}" aria-pressed="${store.premium}">${icon.star}</button></div></div>`}
    </section>`;
  root.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    store.lang = b.dataset.lang as Lang; save(); document.documentElement.lang = store.lang; parentArea(root, next);
  }));
  bindPaywall(root, () => parentArea(root, next));
  root.querySelector<HTMLInputElement>('.kid-name')?.addEventListener('change', (e) => { store.kid = (e.target as HTMLInputElement).value.trim(); save(); parentArea(root, next); });
  root.querySelector('.rate-btn')?.addEventListener('click', () => { store.rated = Date.now(); save(); window.open('https://play.google.com/store/apps/details?id=com.kikocastellano.mundodesonidos', '_blank'); });
  root.querySelector<HTMLSelectElement>('.voice-select')?.addEventListener('change', (e) => {
    store.voice[store.lang] = (e.target as HTMLSelectElement).value; save(); sayName(t('voiceTry'));
  });
  $('.toggle', root).addEventListener('click', () => { store.muted = !store.muted; save(); parentArea(root, next); });
}

/** Resumen de la semana para los padres (calculado en el dispositivo, nunca sale de él). */
function weekPanel() {
  const w = weekSummary(); const es = store.lang === 'es';
  const who = store.kid || tr('Tu peque', 'Your child', 'Seu pequeno');
  const fav = w.fav ? ANIMALS.find((a) => a.id === w.fav) : undefined;
  const max = Math.max(1, ...w.perDay);
  const days = store.lang === 'pt' ? ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] : es ? ['L', 'M', 'X', 'J', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const label = (i: number) => days[(new Date(Date.now() - (6 - i) * 864e5).getDay() + 6) % 7];
  const total = Object.keys(store.seen).length;
  return `<div class="panel week">
    <h3>📊 ${t('weekTitle')}</h3>
    <p class="week-lead">${esc(who)} ${tr(`ha descubierto <b>${w.seen}</b> animales nuevos y ha acertado <b>${w.right}</b> preguntas.`, `discovered <b>${w.seen}</b> new animals and got <b>${w.right}</b> answers right.`, `descobriu <b>${w.seen}</b> animais novos e acertou <b>${w.right}</b> perguntas.`)}</p>
    <div class="week-stats">
      <div><b>${w.listen}</b><small>${tr('sonidos escuchados', 'sounds played', 'sons ouvidos')}</small></div>
      <div><b>${w.days}/7</b><small>${tr('días jugando', 'days playing', 'dias jogando')}</small></div>
      <div><b>${total}</b><small>${tr('pegatinas en total', 'stickers in total', 'figurinhas no total')}</small></div>
    </div>
    <div class="week-bars">${w.perDay.map((v, i) => `<div><i style="height:${Math.round((v / max) * 100)}%"></i><small>${label(i)}</small></div>`).join('')}</div>
    ${fav ? `<p class="muted">${tr('Su animal favorito esta semana', 'Favourite animal this week', 'Animal favorito da semana')}: <b>${art(fav, 'inline')} ${esc(fav.name[store.lang])}</b></p>` : ''}
    <p class="muted small">${tr('Estos datos solo se guardan en este dispositivo.', 'This data stays on this device only.', 'Estes dados ficam só neste aparelho.')}</p>
  </div>`;
}

function ratePanel() {
  return `<div class="panel rate highlight"><div class="premium-emojis">⭐⭐⭐⭐⭐</div><h3>${t('rateTitle')}</h3><p>${t('rateBody')}</p><button class="buy-btn rate-btn">${t('rateBtn')}</button></div>`;
}

/** Panel de compra (se usa en la zona de padres y en la pantalla «Premium»). */
function paywallPanel(next: string | null) {
  const premiumCount = ANIMALS.filter((a) => a.premium).length;
        const es = store.lang === 'es';
        const lockedList = ANIMALS.filter((a) => a.premium);
        const got = Object.keys(store.seen).length;
        const row = (list: typeof ANIMALS, dir: string) => `<div class="mq ${dir}"><div>${[...list, ...list].map((a) => `<span>${art(a)}</span>`).join('')}</div></div>`;
        const few = lockedList.filter((_, i) => i % 3 === 0).slice(0, 36);
        const half = Math.ceil(few.length / 2);
        const perks: [string, string][] = es ? [
          ['🦁', `<b>+${premiumCount} animales</b> de todo el mundo con su sonido real`],
          ['📒', `Completar el <b>álbum de ${ANIMALS.length} pegatinas</b> (ahora tiene ${got})`],
          ['🌙', '<b>Modo calma</b>: 10 sonidos para dormir con temporizador'],
          ['🧑‍🏫', '<b>Modo profe</b>: presentaciones y preguntas para clase'],
          ['✨', '<b>Animales nuevos</b> en el futuro, sin pagar más'],
          ['🚫', 'Sin anuncios y sin datos personales. <b>Nunca.</b>'],
        ] : store.lang === 'pt' ? [
          ['🦁', `<b>+${premiumCount} animais</b> do mundo todo com o som real`],
          ['📒', `Completar o <b>álbum de ${ANIMALS.length} figurinhas</b> (agora tem ${got})`],
          ['🌙', '<b>Modo calma</b>: 10 sons para dormir com temporizador'],
          ['🧑‍🏫', '<b>Modo professor</b>: apresentações e perguntas para a aula'],
          ['✨', '<b>Animais novos</b> no futuro, sem pagar mais'],
          ['🚫', 'Sem anúncios e sem dados pessoais. <b>Nunca.</b>'],
        ] : [
          ['🦁', `<b>+${premiumCount} animals</b> from around the world with real sounds`],
          ['📒', `Complete the <b>${ANIMALS.length}-sticker album</b> (now ${got})`],
          ['🌙', '<b>Calm mode</b>: 10 bedtime sounds with a timer'],
          ['🧑‍🏫', '<b>Teacher mode</b>: slideshows and quizzes for class'],
          ['✨', '<b>New animals</b> in the future at no extra cost'],
          ['🚫', 'No ads and no personal data. <b>Ever.</b>'],
        ];
        return store.premium ? `
      <div class="panel premium owned-panel"><div class="premium-emojis">🎉🦁🐘🐨🦜🐧</div><h3>${t('owned')}</h3><p class="muted small">${t('family')}</p>${isAndroid() ? `<button class="link-btn restore" ${billingBusy() ? 'disabled' : ''}>${t('restore')}</button><p class="billing-status">Google Play: ${esc(billingStatus)}</p>` : ''}</div>` : `
      <div class="panel premium paywall ${next === 'premium' ? 'highlight' : ''}">
        <button class="btn-round close" data-go="/" aria-label="${t('close')}">${icon.close}</button>
        <div class="marquee">${row(few.slice(0, half), 'l')}${row(few.slice(half), 'r')}</div>
        <h3>${t('premiumTitle')}</h3>
        <ul class="perks">${perks.map(([e, txt], k) => `<li style="--i:${k}"><span>${e}</span><p>${txt}</p></li>`).join('')}</ul>
        <div class="price-box">${offer() ? `<span class="deal">🔥 -${offer()!.pct}% · <s>${esc(offer()!.full)}</s></span>` : ''}<b>${esc(price())}</b><span>${tr('pago único · para siempre', 'one-time · forever', 'pagamento único · para sempre')}</span><small>${tr('Menos que un café ☕ y sin suscripciones', 'Less than a coffee ☕ and no subscriptions', 'Menos que um café ☕ e sem assinatura')}</small></div>
        ${trialActive() ? `<p class="trial-on">🎁 ${t('trialOn')} <b>${Math.max(1, Math.ceil((store.trialUntil - Date.now()) / 3600000))}</b> ${t('trialHours')}</p>` : ''}
        <button class="buy-btn" ${canBuy() ? '' : 'disabled'}>${t('buy')} <b>${esc(price())}</b></button>
        ${trialAvailable() ? `<button class="trial-btn">🎁 ${t('trialBtn')}</button><p class="muted small">${t('trialNote')}</p>` : ''}
        <p class="one-time">${t('oneTime')}</p>
        ${isAndroid() ? `<button class="link-btn restore" ${billingBusy() ? 'disabled' : ''}>${t('restore')}</button>` : `<p class="muted">${t('webOnly')}</p>`}
        <p class="muted small">${t('family')}</p>
        ${isAndroid() ? `<p class="billing-status">Google Play: ${esc(billingStatus)}</p>` : ''}
      </div>`;
}

function bindPaywall(root: HTMLElement, rerender: () => void) {
  function adultAction(action: () => void) {
    if (Date.now() >= unlockedUntil) { lockParents(); parents(root, location.hash.startsWith('#/premium') ? 'premium' : null); return; }
    action();
  }
  root.querySelector('.buy-btn:not(.rate-btn)')?.addEventListener('click', () => adultAction(() => void buy()));
  root.querySelector('.restore')?.addEventListener('click', () => adultAction(() => void restore()));
  root.querySelector('.trial-btn')?.addEventListener('click', () => adultAction(() => { if (startTrial()) { sfx('win'); go('/'); } }));
  root.querySelector('.premium-test')?.addEventListener('click', () => adultAction(() => { if (testUnlockAllowed()) { store.premium = !store.premium; save(); rerender(); } }));
  offBilling?.();
  const wasPremium = store.premium;
  offBilling = onBillingChange(() => {
    if (!document.body.contains(root)) { offBilling?.(); offBilling = null; return; }
    if (store.premium !== wasPremium) {
      offBilling?.(); offBilling = null;
      if (Date.now() < unlockedUntil) rerender(); else parents(root, location.hash.startsWith('#/premium') ? 'premium' : null);
      return;
    }
    const st = root.querySelector('.billing-status'); if (st) st.textContent = `Google Play: ${billingStatus}`;
    root.querySelectorAll('.price-box > b, .buy-btn:not(.rate-btn) b').forEach((b) => { b.textContent = price(); });
    const box = root.querySelector('.price-box'); const o = offer();
    if (box) {
      box.querySelector('.deal')?.remove();
      if (o) box.insertAdjacentHTML('afterbegin', `<span class="deal">🔥 -${o.pct}% · <s>${esc(o.full)}</s></span>`);
    }
    const btn = root.querySelector<HTMLButtonElement>('.buy-btn:not(.rate-btn)'); if (btn) btn.disabled = !canBuy();
    const restoreBtn = root.querySelector<HTMLButtonElement>('.restore'); if (restoreBtn) restoreBtn.disabled = billingBusy();
  });
}

/** Todos los enlaces, incluido un enlace directo, pasan por la puerta parental. */
export function premiumScreen(root: HTMLElement) { parents(root, 'premium'); }
function renderPremiumScreen(root: HTMLElement) {
  root.innerHTML = `
    <section class="screen parents">
      <header class="topbar">${backBtn('/')}<h2>⭐ Premium</h2><span class="spacer"></span></header>
      ${paywallPanel('premium')}
      ${!testUnlockAllowed() ? '' : `<div class="panel settings"><div class="row"><span>${tr('Probar premium (solo pruebas, sin pago)', 'Try premium (testing only, no payment)', 'Testar premium (só testes, sem pagamento)')}</span>
        <button class="toggle premium-test ${store.premium ? 'on' : ''}" aria-pressed="${store.premium}">${icon.star}</button></div></div>`}
    </section>`;
  bindPaywall(root, () => renderPremiumScreen(root));
}
