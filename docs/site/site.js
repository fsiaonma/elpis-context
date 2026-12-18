(function () {
  var KEY = 'elpis-context.language';
  var root = document.documentElement;

  var listSection = document.getElementById('list-section');
  var listCount = document.getElementById('list-count');
  var searchWrap = document.getElementById('search-wrap');
  var filterInput = document.getElementById('filter');
  var rowsEl = document.getElementById('rows');
  var stateLoading = document.getElementById('state-loading');
  var stateError = document.getElementById('state-error');
  var stateEmpty = document.getElementById('state-empty');
  var retryBtn = document.getElementById('retry-btn');

  var lang = root.dataset.lang === 'zh' ? 'zh' : 'en';
  var entries = [];
  var query = '';
  var now = Date.now();
  var loaded = false;

  function setLang(value) {
    lang = value === 'zh' ? 'zh' : 'en';
    root.dataset.lang = lang;
    root.lang = lang === 'zh' ? 'zh-CN' : 'en';
    try {
      localStorage.setItem(KEY, lang);
    } catch (_) {
      /* ignore */
    }
    if (filterInput) {
      filterInput.placeholder = lang === 'zh' ? '按名称筛选…' : 'Filter by name…';
    }
    if (loaded) render();
  }

  setLang(lang);

  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-set]');
    if (button) setLang(button.dataset.set);
  });

  if (filterInput) {
    filterInput.addEventListener('input', function () {
      query = filterInput.value.trim().toLowerCase();
      if (loaded) render();
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', load);
  }

  function formatDuration(ms) {
    var total = Math.max(0, Math.round(ms / 1000));
    if (total < 60) {
      return lang === 'zh' ? total + ' 秒' : total + ' s';
    }
    var minutes = Math.floor(total / 60);
    var seconds = total % 60;
    return lang === 'zh' ? minutes + ' 分 ' + seconds + ' 秒' : minutes + ' min ' + seconds + ' s';
  }

  function formatAgo(iso) {
    var then = Date.parse(iso);
    if (Number.isNaN(then)) return '';
    var locale = lang === 'zh' ? 'zh-CN' : 'en';
    if (typeof Intl === 'undefined' || !Intl.RelativeTimeFormat) {
      return iso.slice(0, 10);
    }
    var fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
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

  function formatFull(iso) {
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
    var shown = entries.filter(function (item) {
      if (!query) return true;
      return item.search.indexOf(query) !== -1;
    });

    if (entries.length > 0) {
      listCount.textContent = String(entries.length);
      listCount.hidden = false;
      searchWrap.hidden = false;
    } else {
      listCount.hidden = true;
      searchWrap.hidden = true;
    }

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
      var link = el('a', 'row');
      link.href = 'gallery/r/' + encodeURIComponent(item.slug) + '/';
      link.dataset.status = 'done';

      var who = el('div', 'who');
      var nameP = el('p', 'name');
      if (item.owner) {
        nameP.appendChild(el('span', 'owner', item.owner + ' /'));
      }
      nameP.appendChild(el('span', 'repo', item.repo));
      who.appendChild(nameP);

      var metaP = el('p', 'meta');
      metaP.appendChild(el('span', '', 'GitHub'));
      if (item.commit) {
        metaP.appendChild(el('span', '', '@' + item.commit));
      }
      who.appendChild(metaP);
      link.appendChild(who);

      var what = el('div', 'what');
      var countText =
        lang === 'zh'
          ? item.items + ' 条知识'
          : item.items + ' knowledge ' + (item.items === 1 ? 'item' : 'items');
      what.appendChild(el('p', 'main', countText));
      if (item.tookMs > 0) {
        var dur = formatDuration(item.tookMs);
        what.appendChild(el('p', 'sub', lang === 'zh' ? '耗时 ' + dur : 'took ' + dur));
      }
      link.appendChild(what);

      var pill = el('span', 'status-pill');
      pill.dataset.status = 'done';
      var dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      pill.appendChild(dot);
      pill.appendChild(document.createTextNode(lang === 'zh' ? '已完成' : 'done'));
      link.appendChild(pill);

      var when = el('time', 'when', formatAgo(item.createdAt));
      if (item.createdAt) {
        when.dateTime = item.createdAt;
        when.title = formatFull(item.createdAt);
      }
      link.appendChild(when);

      var go = el('span', 'go', '→');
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

    fetch('gallery/gallery.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var reports = Array.isArray(data.reports) ? data.reports : [];
        return Promise.all(
          reports.map(function (entry) {
            return fetchMeta(entry.slug).then(function (meta) {
              var fullName = String((meta && meta.repoName) || entry.name || '');
              var slash = fullName.indexOf('/');
              var createdAt = (meta && meta.createdAt) || entry.analysedAt || '';
              var updatedAt = (meta && meta.updatedAt) || '';
              var tookMs =
                createdAt && updatedAt ? Date.parse(updatedAt) - Date.parse(createdAt) : 0;
              var commit = String((meta && meta.commit) || entry.commit || '').slice(0, 7);
              return {
                slug: entry.slug,
                owner: slash > 0 ? fullName.slice(0, slash) : '',
                repo: slash > 0 ? fullName.slice(slash + 1) : fullName,
                search: (fullName + ' ' + (entry.displayTitle || '') + ' ' + entry.slug).toLowerCase(),
                commit: commit,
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

  load();
  setInterval(function () {
    now = Date.now();
    if (loaded) render();
  }, 30000);
})();
