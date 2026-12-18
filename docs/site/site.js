(function () {
  var KEY = 'elpis-context.language';
  var root = document.documentElement;

  // ---- language: the same key the gallery and the dossiers use ----
  var lang;
  try {
    lang = localStorage.getItem(KEY);
  } catch (_) {
    /* ignore */
  }
  if (lang !== 'en' && lang !== 'zh') {
    lang = /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
  }
  function setLang(value) {
    root.dataset.lang = value;
    root.lang = value === 'zh' ? 'zh-CN' : 'en';
    try {
      localStorage.setItem(KEY, value);
    } catch (_) {
      /* ignore */
    }
  }
  setLang(lang);
  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-set]');
    if (button) setLang(button.dataset.set);
  });

  // ---- copy the install line ----
  document.querySelectorAll('[data-copy]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(button.getAttribute('data-copy') || '').then(function () {
        button.classList.add('done');
        var spans = button.querySelectorAll('span');
        var before = [];
        spans.forEach(function (span) {
          before.push(span.textContent);
          span.textContent = span.dataset.l === 'zh' ? '已复制' : 'Copied';
        });
        setTimeout(function () {
          spans.forEach(function (span, index) {
            span.textContent = before[index];
          });
        }, 1600);
      });
    });
  });

  // ---- blocks rise into place the first time they are scrolled to ----
  function reveal(targets) {
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !('IntersectionObserver' in window)) return;
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    targets.forEach(function (el) {
      var index = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.style.setProperty('--d', (index % 4) * 70 + 'ms');
      el.classList.add('reveal');
      observer.observe(el);
    });
  }
  reveal(document.querySelectorAll('.head, .promise, .chapter, .step, .panel, .facts, .band'));

  // ---- cases: read from the list the gallery keeps ----
  var COLORS = ['#68a5fc', '#5ee6ff', '#7fd1c1', '#f87171', '#c79bf2', '#4ade80', '#f2a0c4', '#8b9bb8', '#fbbf24', '#8b7bff', '#fb923c'];
  var host = document.getElementById('cases');
  if (!host || !window.fetch) return;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function both(parent, en, zh) {
    var a = el('span', '', en);
    a.dataset.l = 'en';
    var b = el('span', '', zh);
    b.dataset.l = 'zh';
    parent.appendChild(a);
    parent.appendChild(b);
    return parent;
  }

  fetch('gallery/gallery.json')
    .then(function (response) {
      return response.ok ? response.json() : { reports: [] };
    })
    .then(function (list) {
      var reports = (list.reports || []).slice().sort(function (a, b) {
        return b.items - a.items;
      });
      if (reports.length === 0) return;
      host.textContent = '';
      reports.slice(0, 6).forEach(function (entry) {
        var slash = entry.name.lastIndexOf('/');
        var lead = 0;
        entry.sections.forEach(function (section, index) {
          if (section.count > entry.sections[lead].count) lead = index;
        });
        var card = el('a', 'case');
        card.href = 'gallery/r/' + entry.slug + '/';
        card.style.setProperty('--c', COLORS[lead]);
        card.appendChild(el('small', '', slash === -1 ? '' : entry.name.slice(0, slash) + ' /'));
        card.appendChild(el('h3', '', entry.displayTitle || (slash === -1 ? entry.name : entry.name.slice(slash + 1))));
        var headline = el('p');
        if (entry.headlineOther) {
          var zhFirst = entry.language === 'zh';
          both(headline, zhFirst ? entry.headlineOther : entry.headline, zhFirst ? entry.headline : entry.headlineOther);
        } else {
          headline.textContent = entry.headline;
        }
        card.appendChild(headline);
        var cover = el('div', 'cover');
        entry.sections.forEach(function (section, index) {
          var bar = el('i');
          if (section.count > 0) bar.style.background = COLORS[index];
          cover.appendChild(bar);
        });
        card.appendChild(cover);
        var foot = el('p', 'foot');
        both(
          foot.appendChild(el('span')),
          entry.items + ' knowledge items · ' + entry.evidence + ' citations',
          entry.items + ' 条知识 · ' + entry.evidence + ' 处证据',
        );
        both(foot.appendChild(el('b')), 'Read the dossier →', '阅读档案 →');
        card.appendChild(foot);
        host.appendChild(card);
      });
      reveal(host.querySelectorAll('.case'));
    })
    .catch(function () {
      /* the link to the gallery below still works */
    });
})();
