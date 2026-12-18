(function () {
  var listSection = document.getElementById('analyses');
  var listCount = document.getElementById('analyses-count');
  var searchWrap = document.getElementById('analyses-search-wrap');
  var filterInput = document.getElementById('analyses-filter');
  var rowsEl = document.getElementById('analyses-rows');
  var stateLoading = document.getElementById('analyses-loading');
  var stateError = document.getElementById('analyses-error');
  var stateEmpty = document.getElementById('analyses-empty');
  var retryBtn = document.getElementById('analyses-retry');
  if (!listSection || !rowsEl) return;

  var entries = [];
  var query = '';
  var now = Date.now();
  var loaded = false;

  function getLang() {
    return document.documentElement.dataset.lang === 'zh' ||
      (document.documentElement.lang && document.documentElement.lang.toLowerCase().indexOf('zh') === 0)
      ? 'zh'
      : 'en';
  }

  function syncPlaceholder() {
    if (filterInput) {
      filterInput.placeholder = getLang() === 'zh' ? '按名称筛选…' : 'Filter by name…';
    }
  }

  function formatDuration(ms, lang) {
    var total = Math.max(0, Math.round(ms / 1000));
    if (total < 60) {
      return lang === 'zh' ? total + ' 秒' : total + ' s';
    }
    var minutes = Math.floor(total / 60);
    var seconds = total % 60;
    return lang === 'zh' ? minutes + ' 分 ' + seconds + ' 秒' : minutes + ' min ' + seconds + ' s';
  }

  function formatAgo(iso, lang) {
    var then = Date.parse(iso);
    if (Number.isNaN(then)) return '';
    if (typeof Intl === 'undefined' || !Intl.RelativeTimeFormat) {
      return iso.slice(0, 10);
    }
    var fmt = new Intl.RelativeTimeFormat(lang === 'zh' ? 'zh-CN' : 'en', { numeric: 'auto' });
    var seconds = Math.round((then - now) / 1000);
    var steps = [
      ['year', 365 * 24 * 3600],
      ['month', 30 * 24 * 3600],
      ['day', 24 * 3600],
      ['hour', 3600],
      ['minute', 60],
    ];
    for (var i = 0; i < steps.length; i += 1) {
      if (Math.abs(seconds) >= steps[i][1]) {
        return fmt.format(Math.round(seconds / steps[i][1]), steps[i][0]);
      }
    }
    return fmt.format(0, 'minute');
  }

  function formatFull(iso, lang) {
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en');
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render() {
    var lang = getLang();
    syncPlaceholder();
    var shown = entries.filter(function (item) {
      return !query || item.search.indexOf(query) !== -1;
    });

    listCount.textContent = String(entries.length);
    listCount.hidden = entries.length === 0;
    searchWrap.hidden = entries.length === 0;
    stateLoading.hidden = true;
    stateError.hidden = true;

    if (shown.length === 0) {
      rowsEl.hidden = true;
      rowsEl.textContent = '';
      stateEmpty.hidden = false;
      return;
    }

    stateEmpty.hidden = true;
    rowsEl.textContent = '';

    shown.forEach(function (item) {
      var li = document.createElement('li');
      var link = el('a', 'analyses-row');
      link.href = 'gallery/r/' + encodeURIComponent(item.slug) + '/';

      var who = el('div', 'analyses-who');
      var nameP = el('p', 'analyses-name');
      if (item.owner) {
        nameP.appendChild(el('span', 'analyses-owner', item.owner + ' /'));
      }
      nameP.appendChild(el('span', 'analyses-repo', item.repo));
      who.appendChild(nameP);

      var metaP = el('p', 'analyses-meta');
      metaP.appendChild(el('span', '', 'GitHub'));
      if (item.commit) {
        metaP.appendChild(el('span', '', '@' + item.commit));
      }
      who.appendChild(metaP);
      link.appendChild(who);

      var what = el('div', 'analyses-what');
      var countText =
        lang === 'zh'
          ? item.items + ' 条知识'
          : item.items + ' knowledge ' + (item.items === 1 ? 'item' : 'items');
      what.appendChild(el('p', 'main', countText));
      if (item.tookMs > 0) {
        var dur = formatDuration(item.tookMs, lang);
        what.appendChild(el('p', 'sub', lang === 'zh' ? '耗时 ' + dur : 'took ' + dur));
      }
      link.appendChild(what);

      var pill = el('span', 'analyses-pill');
      var dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      pill.appendChild(dot);
      pill.appendChild(document.createTextNode(lang === 'zh' ? '已完成' : 'done'));
      link.appendChild(pill);

      var when = el('time', 'analyses-when', formatAgo(item.createdAt, lang));
      if (item.createdAt) {
        when.dateTime = item.createdAt;
        when.title = formatFull(item.createdAt, lang);
      }
      link.appendChild(when);

      var go = el('span', 'analyses-go', '→');
      go.setAttribute('aria-hidden', 'true');
      link.appendChild(go);

      li.appendChild(link);
      rowsEl.appendChild(li);
    });

    rowsEl.hidden = false;
  }

  function fetchMeta(slug) {
    return fetch('gallery/r/' + encodeURIComponent(slug) + '/meta.json')
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .catch(function () {
        return null;
      });
  }

  function load() {
    listSection.setAttribute('aria-busy', 'true');
    stateLoading.hidden = false;
    stateError.hidden = true;
    stateEmpty.hidden = true;
    rowsEl.hidden = true;

    fetch('gallery/gallery.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var reports = Array.isArray(data && data.reports) ? data.reports : [];
        return Promise.all(
          reports.map(function (entry) {
            return fetchMeta(entry.slug).then(function (meta) {
              var fullName = String((meta && meta.repoName) || entry.name || '');
              var slash = fullName.indexOf('/');
              var createdAt = (meta && meta.createdAt) || entry.analysedAt || '';
              var updatedAt = (meta && meta.updatedAt) || '';
              var tookMs =
                createdAt && updatedAt ? Date.parse(updatedAt) - Date.parse(createdAt) : 0;
              return {
                slug: entry.slug,
                owner: slash > 0 ? fullName.slice(0, slash) : '',
                repo: slash > 0 ? fullName.slice(slash + 1) : fullName,
                search: (fullName + ' ' + (entry.displayTitle || '') + ' ' + entry.slug).toLowerCase(),
                commit: String((meta && meta.commit) || entry.commit || '').slice(0, 7),
                items: typeof entry.items === 'number' ? entry.items : (meta && meta.knowledgeCount) || 0,
                createdAt: createdAt,
                createdTs: Date.parse(createdAt) || 0,
                tookMs: tookMs > 0 ? tookMs : 0,
              };
            });
          }),
        );
      })
      .then(function (list) {
        list.sort(function (a, b) {
          return b.createdTs - a.createdTs;
        });
        entries = list;
        loaded = true;
        now = Date.now();
        listSection.setAttribute('aria-busy', 'false');
        render();
      })
      .catch(function () {
        loaded = false;
        listSection.setAttribute('aria-busy', 'false');
        stateLoading.hidden = true;
        stateError.hidden = false;
      });
  }

  if (filterInput) {
    filterInput.addEventListener('input', function () {
      query = filterInput.value.trim().toLowerCase();
      if (loaded) render();
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', load);
  }

  // Follow language changes triggered by site.js.
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(function () {
      syncPlaceholder();
      if (loaded) render();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang', 'lang'] });
  }

  syncPlaceholder();
  load();
  setInterval(function () {
    now = Date.now();
    if (loaded) render();
  }, 30000);
})();
