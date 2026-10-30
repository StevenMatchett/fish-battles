// Center-screen event banners + toasts.
import { h } from '../ui/dom.js';

export class Banners {
  constructor(parent) {
    this.el = h('div.banner-wrap');
    this.small = h('div.small-banners');
    parent.appendChild(this.el);
    parent.appendChild(this.small);
    this.queue = [];
    this.current = null;
  }

  /**
   * @param {string} title
   * @param {{sub?:string, kind?:'event'|'danger'|'gold'|'ally'|'frenzy', icon?:string, duration?:number}} o
   */
  show(title, o = {}) {
    this.queue.push({ title, ...o });
    if (this.queue.length > 3) this.queue.shift();
    if (!this.current) this.next();
  }

  next() {
    const b = this.queue.shift();
    if (!b) {
      this.current = null;
      return;
    }
    const el = h(
      'div.banner.' + (b.kind || 'event'),
      {},
      b.icon ? h('div.banner-icon', {}, b.icon) : null,
      h('div.banner-title', { html: b.title }),
      b.sub ? h('div.banner-sub', { html: b.sub }) : null,
    );
    this.el.appendChild(el);
    this.current = el;
    const dur = b.duration || 2300;
    setTimeout(() => el.classList.add('out'), dur);
    setTimeout(() => {
      el.remove();
      this.next();
    }, dur + 350);
  }

  /** Small banner under the timer (zone captures etc). */
  note(html, color) {
    const el = h('div.note', { html });
    if (color) el.style.setProperty('--c', color);
    this.small.prepend(el);
    while (this.small.children.length > 3) this.small.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3000);
  }

  clear() {
    this.queue = [];
    this.el.innerHTML = '';
    this.small.innerHTML = '';
    this.current = null;
  }
}

export class Toasts {
  constructor(parent) {
    this.el = parent;
  }

  /**
   * @param {string} html
   * @param {{kind?:string, duration?:number, actions?:{label:string, kind?:string, onClick:()=>void}[], key?:string}} o
   * @returns {{close:()=>void, el:HTMLElement}}
   */
  show(html, o = {}) {
    if (o.key) {
      const old = this.el.querySelector(`[data-key="${o.key}"]`);
      if (old) old.remove();
    }
    const el = h('div.toast.' + (o.kind || 'info'), { 'data-key': o.key || null }, h('div.toast-body', { html }));
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
    };
    if (o.actions) {
      const row = h('div.toast-actions');
      for (const a of o.actions) {
        row.appendChild(
          h('button.btn.small.' + (a.kind || 'ghost'), {
            onclick: (e) => {
              e.stopPropagation();
              a.onClick();
              close();
            },
          }, a.label),
        );
      }
      el.appendChild(row);
    }
    const dur = o.duration ?? 3500;
    if (dur > 0) {
      const bar = h('div.toast-timer');
      bar.style.animationDuration = dur + 'ms';
      el.appendChild(bar);
      setTimeout(close, dur);
    }
    this.el.appendChild(el);
    while (this.el.children.length > 5) this.el.firstChild.remove();
    return { close, el };
  }
}
