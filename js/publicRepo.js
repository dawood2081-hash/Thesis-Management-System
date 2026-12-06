// Public thesis repository logic: search, year/program filters, abstract modal, PDF download

(function () {
  let publishedTheses = [];
  let selectedYear = 'all';

  function renderYearButtons(theses) {
    const container = document.getElementById('year-filter-row');
    if (!container) return;

    const years = Array.from(new Set(theses.map(function (t) { return t.year; }).filter(Boolean)))
      .sort(function (a, b) { return b - a; });

    container.innerHTML = '<button type="button" class="year-pill active" data-year="all">All Years</button>';
    years.forEach(function (yr) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'year-pill';
      btn.dataset.year = String(yr);
      btn.textContent = String(yr);
      container.appendChild(btn);
    });
  }

  function renderTheses(list) {
    const container = document.getElementById('thesis-list');
    const summaryEl = document.getElementById('results-summary');
    if (!container) return;

    if (summaryEl) {
      summaryEl.textContent = 'Showing ' + list.length + ' thesis' + (list.length === 1 ? '' : 'es');
    }

    if (!list.length) {
      container.innerHTML = '<div class="card empty-state">No published theses match your current search or filters.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    container.innerHTML = list.map(function (t) {
      const author = t.owner?.name || 'Student';
      const roll = t.owner?.roll_number ? ' (' + t.owner.roll_number + ')' : '';
      const tags = (t.keywords || '')
        .split(',')
        .map(function (k) { return k.trim(); })
        .filter(Boolean);

      return (
        '<article class="thesis-item-card">' +
          '<div style="flex: 1; min-width: 0;">' +
            '<h2 class="thesis-item-title">' + esc(t.title) + '</h2>' +
            '<div class="thesis-item-meta">' +
              esc(author + roll) + ' &middot; ' + esc(t.program) + ' &middot; ' + esc(t.year) +
            '</div>' +
            (tags.length
              ? '<div class="tag-list">' +
                  tags.map(function (tag) {
                    return '<button type="button" class="tag-chip" data-action="filter-tag" data-tag="' + esc(tag) + '">' + esc(tag) + '</button>';
                  }).join('') +
                '</div>'
              : '') +
            '<div class="thesis-item-actions">' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="view-abstract" data-id="' + esc(t.id) + '">View Abstract</button>' +
              (t.file_path
                ? '<button type="button" class="btn btn-primary btn-sm" data-action="download-pdf" data-id="' + esc(t.id) + '">Download PDF</button>'
                : '<button type="button" class="btn btn-secondary btn-sm" disabled>PDF Unavailable</button>') +
            '</div>' +
          '</div>' +
          '<div>' + window.TVUtils.renderStatusBadge('published') + '</div>' +
        '</article>'
      );
    }).join('');
  }

  function applyFilters() {
    const query = (document.getElementById('repo-search')?.value || '').trim().toLowerCase();
    const program = document.getElementById('repo-program-filter')?.value || 'all';

    const filtered = publishedTheses.filter(function (t) {
      if (selectedYear !== 'all' && String(t.year) !== selectedYear) return false;
      if (program !== 'all' && t.program !== program) return false;
      if (!query) return true;

      const hay = (
        (t.title || '') + ' ' +
        (t.keywords || '') + ' ' +
        (t.abstract || '') + ' ' +
        (t.owner?.name || '') + ' ' +
        (t.owner?.roll_number || '') + ' ' +
        (t.program || '') + ' ' +
        String(t.year || '')
      ).toLowerCase();
      return hay.includes(query);
    });

    renderTheses(filtered);
  }

  async function downloadPdf(thesisId) {
    const thesis = publishedTheses.find(function (t) { return t.id === thesisId; });
    if (!thesis?.file_path) return;

    const { data, error } = await window.sb.storage.from('theses').createSignedUrl(thesis.file_path, 3600);
    if (error || !data?.signedUrl) {
      window.TVUtils.showToast('PDF download requires storage read access or an active sign-in.', 'error');
      return;
    }

    window.open(data.signedUrl, '_blank', 'noopener');
  }

  function openAbstractModal(thesisId) {
    const thesis = publishedTheses.find(function (t) { return t.id === thesisId; });
    if (!thesis) return;

    const author = thesis.owner?.name || 'Student';
    const subtitle = author + ' - ' + thesis.program + ' (' + thesis.year + ')';
    window.TVUtils.openTextModal(thesis.title, subtitle, thesis.abstract || 'No abstract available.');
  }

  async function checkSessionHeader() {
    const { data } = await window.sb.auth.getSession();
    const session = data?.session;
    if (!session?.user) return;

    const ctx = await window.TVAuth.resolveUserContext(session.user);
    const dashLink = document.getElementById('my-dashboard-link');
    const signInLink = document.getElementById('signin-link');
    const submitLink = document.getElementById('submit-link');

    if (dashLink) {
      dashLink.href = window.TVAuth.getDashboardUrl(ctx.role);
      dashLink.classList.remove('hidden');
    }
    if (signInLink) signInLink.classList.add('hidden');
    if (submitLink) submitLink.classList.add('hidden');
  }

  function bindEvents() {
    const searchEl = document.getElementById('repo-search');
    const progEl = document.getElementById('repo-program-filter');
    const yearRow = document.getElementById('year-filter-row');
    const listEl = document.getElementById('thesis-list');

    if (searchEl) searchEl.addEventListener('input', applyFilters);
    if (progEl) progEl.addEventListener('change', applyFilters);

    if (yearRow) {
      yearRow.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-year]');
        if (!btn) return;
        yearRow.querySelectorAll('.year-pill').forEach(function (p) { p.classList.remove('active'); });
        btn.classList.add('active');
        selectedYear = btn.dataset.year;
        applyFilters();
      });
    }

    if (listEl) {
      listEl.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const action = btn.dataset.action;

        if (action === 'view-abstract') {
          openAbstractModal(btn.dataset.id);
        } else if (action === 'download-pdf') {
          downloadPdf(btn.dataset.id);
        } else if (action === 'filter-tag') {
          if (searchEl) {
            searchEl.value = btn.dataset.tag || '';
            applyFilters();
          }
        }
      });
    }
  }

  async function initPublicRepo() {
    bindEvents();
    await checkSessionHeader();

    const { data, error } = await window.sb
      .from('theses')
      .select('*, owner:profiles!theses_owner_id_fkey(name, roll_number)')
      .eq('status', 'published')
      .order('created_at', { ascending: false });

    if (error) {
      document.getElementById('thesis-list').innerHTML =
        '<div class="card empty-state">Unable to load published theses right now.</div>';
      return;
    }

    publishedTheses = data || [];
    document.getElementById('published-count').textContent = publishedTheses.length;
    renderYearButtons(publishedTheses);
    renderTheses(publishedTheses);
  }

  document.addEventListener('DOMContentLoaded', initPublicRepo);
})();
