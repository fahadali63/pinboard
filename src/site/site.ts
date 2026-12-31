import '@fontsource-variable/host-grotesk';
import '../tokens.css';
import './site.css';

const $ = <T extends Element>(s: string) => [...document.querySelectorAll<T>(s)];

// Sections rise into place once. Without scripting everything is simply visible.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const seen = new IntersectionObserver((list) => {
    list.filter((e) => e.isIntersecting).forEach((e, i) => { (e.target as HTMLElement).style.transitionDelay = `${i * 60}ms`; e.target.classList.add('in'); seen.unobserve(e.target); });
  }, { rootMargin: '0px 0px -8% 0px' });
  $('[data-rise]').forEach((e) => { e.classList.add('rise'); seen.observe(e); });
}

const menu = document.querySelector<HTMLDialogElement>('#menu')!;
const burger = document.querySelector<HTMLButtonElement>('.burger')!;
burger.onclick = () => { menu.showModal(); burger.setAttribute('aria-expanded', 'true'); };
menu.addEventListener('close', () => burger.setAttribute('aria-expanded', 'false'));
menu.addEventListener('click', (e) => { if ((e.target as Element).closest('a, [data-close]')) menu.close(); });
addEventListener('scroll', () => document.querySelector('.nav')!.classList.toggle('stuck', scrollY > 12), { passive: true });

// The sound moves while it is on screen.
new IntersectionObserver((l) => l.forEach((e) => e.target.classList.toggle('on', e.isIntersecting))).observe(document.querySelector('.talk')!);

// Point at the download for this device.
const ua = navigator.userAgent;
const os = /android/i.test(ua) ? 'android' : /iphone|ipad/i.test(ua) ? 'ios' : /windows/i.test(ua) ? 'windows' : /mac/i.test(ua) ? 'mac' : /linux/i.test(ua) ? 'linux' : '';
document.querySelector(`[data-os="${os}"]`)?.classList.add('yours');
