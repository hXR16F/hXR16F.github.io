(() => {
  const main = document.querySelector('main[data-markdown]');
  const article = main.querySelector('.md');
  const toc = main.querySelector('.toc');
  const repo = main.dataset.repo;

  const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const isRelative = url => url && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(url);

  function resolveUrls() {
    if (!repo) return;
    article.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href');
      if (isRelative(href)) a.href = new URL(href, `https://github.com/${repo}/blob/HEAD/`).href;
    });
    article.querySelectorAll('img[src], source[srcset]').forEach(node => {
      const attr = node.tagName === 'IMG' ? 'src' : 'srcset';
      const url = node.getAttribute(attr);
      if (isRelative(url)) node.setAttribute(attr, new URL(url, `https://raw.githubusercontent.com/${repo}/HEAD/`).href);
    });
  }

  function externalLinks() {
    article.querySelectorAll('a[href^="http"]').forEach(a => {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    });
  }

  function alerts() {
    article.querySelectorAll('blockquote').forEach(quote => {
      const p = quote.firstElementChild;
      const first = p?.firstChild;
      const match = first?.nodeType === 3 && first.textContent.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
      if (!match) return;
      const type = match[1].toLowerCase();
      first.textContent = first.textContent.slice(match[0].length);
      if (!first.textContent && p.firstElementChild?.tagName === 'BR') p.firstElementChild.remove();
      if (!p.textContent.trim() && !p.children.length) p.remove();
      quote.classList.add('alert', `alert-${type}`);
      quote.prepend(el('p', { className: 'alert-label', textContent: type }));
    });
  }

  function headings() {
    const used = new Set(['main']);
    const sections = [];
    article.querySelectorAll('h1, h2, h3, h4').forEach(h => {
      const text = h.textContent.trim();
      const base = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-') || 'section';
      let id = base;
      for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      h.id = id;
      const anchor = el('a', { className: 'anchor', href: `#${id}`, textContent: '#' });
      anchor.setAttribute('aria-label', `Link to ${text}`);
      h.append(anchor);
      sections.push({ h, text, id, level: +h.tagName[1] });
    });
    const top = [1, 2, 3, 4].find(level => sections.filter(x => x.level === level).length > 1);
    return sections.filter(x => x.level === top);
  }

  function codeBlocks() {
    article.querySelectorAll('pre > code').forEach(code => {
      const lang = code.className.match(/language-([\w+#-]+)/)?.[1];
      if (lang && hljs.getLanguage(lang)) hljs.highlightElement(code);
      const source = code.textContent.replace(/\n$/, '');
      const box = el('figure', { className: 'code' });
      const bar = el('figcaption');
      const button = el('button', { type: 'button', textContent: 'Copy' });
      button.setAttribute('aria-live', 'polite');
      let timer;
      button.addEventListener('click', async () => {
        clearTimeout(timer);
        try {
          await navigator.clipboard.writeText(source);
          button.textContent = 'Copied!';
        } catch {
          button.textContent = 'Press Ctrl+C';
          getSelection().selectAllChildren(code);
        }
        timer = setTimeout(() => button.textContent = 'Copy', 1500);
      });
      bar.append(el('span', { textContent: lang || 'text' }), button);
      code.parentElement.replaceWith(box);
      const pre = el('pre', { tabIndex: 0 });
      pre.append(code);
      box.append(bar, pre);
    });
  }

  function tables() {
    article.querySelectorAll('table').forEach(table => {
      const box = el('div', { className: 'table-wrap', tabIndex: 0 });
      table.replaceWith(box);
      box.append(table);
    });
  }

  function buildToc(sections) {
    if (sections.length < 2) return;
    const links = sections.map(({ text, id }) => {
      const li = el('li');
      const a = el('a', { href: `#${id}`, textContent: text });
      li.append(a);
      toc.querySelector('ul').append(li);
      return a;
    });
    toc.hidden = false;

    const details = toc.querySelector('details');
    const wide = matchMedia('(min-width: 56rem)');
    const sync = () => details.open = wide.matches;
    wide.addEventListener('change', sync);
    sync();
    toc.addEventListener('click', e => {
      if (e.target.closest('a') && !wide.matches) details.open = false;
    });

    const update = () => {
      let current = 0;
      sections.forEach(({ h }, i) => {
        if (h.getBoundingClientRect().top <= innerHeight * 0.35) current = i;
      });
      if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) current = sections.length - 1;
      links.forEach((a, i) => {
        a.classList.toggle('active', i === current);
        if (i === current) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    };
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    update();
  }

  function trimReadme(markdown) {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    let fenced = false;
    const headings = [];
    lines.forEach((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      const level = !fenced && line.match(/^(#{1,2}) \S/)?.[1].length;
      if (level) headings.push({ i, level });
    });
    const first = headings.find(h => h.level === 2) || headings.find(h => h.level === 1 && h.i > 0);
    const start = first ? first.i : 0;
    const intro = lines.slice(0, start).join('\n');
    const body = lines.slice(start).join('\n').replace(/^## Table of Contents[\s\S]*?(?=^## )/m, '');
    const media = intro.match(/<picture>[\s\S]*?<\/picture>/i)?.[0]
      || intro.match(/<img\b(?![^>]*shields\.io)[^>]*>/i)?.[0]
      || intro.match(/!\[[^\]]*\]\((?!https:\/\/img\.shields\.io)[^)]+\)/)?.[0];
    const alerts = intro.match(/^> \[!\w+\].*(\n>.*)*/gm) || [];
    return [media && (media.startsWith('<') ? `<p>${media.replace(/\n\s*/g, ' ')}</p>` : media), ...alerts, body].filter(Boolean).join('\n\n');
  }

  async function render() {
    try {
      const response = await fetch(main.dataset.markdown);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let text = await response.text();
      if (/^https?:/.test(main.dataset.markdown)) text = trimReadme(text);
      const html = marked.parse(text, { gfm: true });
      article.innerHTML = DOMPurify.sanitize(html, {
        FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'],
        FORBID_ATTR: ['style', 'id', 'name'],
      });
      article.querySelectorAll('img').forEach(img => {
        img.addEventListener('load', () => {
          if (img.naturalWidth >= 320 && img.naturalHeight >= 120) img.classList.add('shot');
        }, { once: true });
      });
      article.querySelectorAll('img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
      resolveUrls();
      externalLinks();
      alerts();
      const sections = headings();
      codeBlocks();
      tables();
      buildToc(sections);
      if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    } catch (error) {
      console.error(error);
      const note = el('p', { className: 'md-status', textContent: 'Could not load this page. ' });
      if (repo) note.append(el('a', { href: `https://github.com/${repo}#readme`, textContent: 'Read it on GitHub ↗' }));
      article.replaceChildren(note);
    } finally {
      article.removeAttribute('aria-busy');
    }
  }

  const nav = document.querySelector('nav');
  const onScroll = () => nav.classList.toggle('nav-scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  render();
})();
