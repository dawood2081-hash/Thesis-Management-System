// Admin dashboard logic: publishing, user onboarding, directory filtering, and reports

(function () {
  let allTheses = [];
  let allUsers = [];
  const charts = {};

  function destroyChart(key) {
    if (charts[key]) {
      charts[key].destroy();
      charts[key] = null;
    }
  }

  function getSupervisorName(supervisorId) {
    if (!supervisorId) return '-';
    const match = allUsers.find(function (u) { return u.id === supervisorId; });
    return match?.name || '-';
  }

  function renderDashboardCharts() {
    const statusMap = { draft: 0, submitted: 0, review: 0, approved: 0, published: 0, rejected: 0 };
    allTheses.forEach(function (t) {
      if (statusMap[t.status] !== undefined) statusMap[t.status] += 1;
    });

    const statusCtx = document.getElementById('adm-status-chart')?.getContext('2d');
    if (statusCtx) {
      destroyChart('admStatus');
      charts.admStatus = new window.Chart(statusCtx, {
        type: 'bar',
        data: {
          labels: ['Draft', 'Submitted', 'Changes Req.', 'Approved', 'Published', 'Rejected'],
          datasets: [{
            data: Object.values(statusMap),
            backgroundColor: ['#98a2b3', '#2563eb', '#d97706', '#067647', '#1e3a8a', '#dc2626'],
            borderRadius: 5,
            maxBarThickness: 36
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: '#475467', font: { size: 11 } }, grid: { display: false } },
            y: { ticks: { color: '#475467', stepSize: 1 }, grid: { color: '#e4e7ec' }, beginAtZero: true }
          }
        }
      });
    }

    const roleMap = { student: 0, supervisor: 0, admin: 0, evaluator: 0 };
    allUsers.forEach(function (u) {
      if (roleMap[u.role] !== undefined) roleMap[u.role] += 1;
    });

    const roleCtx = document.getElementById('adm-role-chart')?.getContext('2d');
    if (roleCtx) {
      destroyChart('admRole');
      charts.admRole = new window.Chart(roleCtx, {
        type: 'doughnut',
        data: {
          labels: ['Students', 'Supervisors', 'Admins', 'Evaluators'],
          datasets: [{
            data: Object.values(roleMap),
            backgroundColor: ['#2563eb', '#067647', '#6d28d9', '#ea580c'],
            borderWidth: 2,
            borderColor: '#ffffff'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: {
              position: 'right',
              labels: { color: '#475467', font: { size: 12 } }
            }
          }
        }
      });
    }
  }

  function renderReadyTable(approvedList) {
    const tbody = document.getElementById('ready-tbody');
    if (!tbody) return;
    const esc = window.TVUtils.escapeHtml;

    if (!approvedList.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No approved theses waiting to be published.</td></tr>';
      return;
    }

    tbody.innerHTML = approvedList.map(function (t) {
      return (
        '<tr>' +
          '<td style="font-weight: 600;">' + esc(t.title) + '</td>' +
          '<td>' + esc(t.owner?.name || '-') + '</td>' +
          '<td>' + esc(t.program) + '</td>' +
          '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
          '<td>' +
            '<div class="table-actions">' +
              (t.file_path ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf" data-id="' + esc(t.id) + '">View PDF</button>' : '') +
              '<button type="button" class="btn btn-success btn-sm" data-action="publish-one" data-id="' + esc(t.id) + '">Publish</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderPublishQueueTable(list) {
    const tbody = document.getElementById('publish-tbody');
    if (!tbody) return;
    const esc = window.TVUtils.escapeHtml;

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No approved or published theses yet.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (t) {
      return (
        '<tr>' +
          '<td style="font-weight: 600;">' + esc(t.title) + '</td>' +
          '<td>' + esc(t.owner?.name || '-') + '</td>' +
          '<td>' + esc(t.year) + '</td>' +
          '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
          '<td>' +
            '<div class="table-actions">' +
              (t.file_path ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf" data-id="' + esc(t.id) + '">View PDF</button>' : '') +
              (t.status === 'approved'
                ? '<button type="button" class="btn btn-success btn-sm" data-action="publish-one" data-id="' + esc(t.id) + '">Publish</button>'
                : '<span style="font-size: 0.8rem; color: var(--success-text); font-weight: 500; align-self: center;">Live in Repository</span>') +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderUsersTable() {
    const tbody = document.getElementById('users-tbody');
    if (!tbody) return;

    const query = (document.getElementById('user-search-input')?.value || '').trim().toLowerCase();
    const roleFilter = document.getElementById('user-role-filter')?.value || 'all';

    const filtered = allUsers.filter(function (u) {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!query) return true;
      const hay = ((u.name || '') + ' ' + (u.roll_number || '') + ' ' + (u.role || '')).toLowerCase();
      return hay.includes(query);
    });

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No matching users found.</td></tr>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    tbody.innerHTML = filtered.map(function (u) {
      return (
        '<tr>' +
          '<td style="font-weight: 600;">' + esc(u.name || '-') + '</td>' +
          '<td style="color: var(--text-secondary);">' + esc(u.roll_number || '-') + '</td>' +
          '<td><span class="badge badge-' + esc(u.role) + '">' + esc(u.role) + '</span></td>' +
          '<td style="color: var(--text-muted);">' + window.TVUtils.formatDate(u.created_at) + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderAllThesesTable() {
    const tbody = document.getElementById('all-theses-tbody');
    if (!tbody) return;

    const query = (document.getElementById('thesis-search-input')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('thesis-status-filter')?.value || 'all';

    const filtered = allTheses.filter(function (t) {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!query) return true;
      const supName = getSupervisorName(t.supervisor_id);
      const hay = (
        (t.title || '') + ' ' +
        (t.owner?.name || '') + ' ' +
        supName + ' ' +
        (t.program || '') + ' ' +
        (t.status || '')
      ).toLowerCase();
      return hay.includes(query);
    });

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No matching theses found.</td></tr>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    tbody.innerHTML = filtered.map(function (t) {
      return (
        '<tr>' +
          '<td style="font-weight: 600;">' + esc(t.title) + '</td>' +
          '<td>' + esc(t.owner?.name || '-') + '</td>' +
          '<td>' + esc(getSupervisorName(t.supervisor_id)) + '</td>' +
          '<td>' + esc(t.program) + '</td>' +
          '<td>' + esc(t.year) + '</td>' +
          '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
          '<td>' +
            '<div class="table-actions">' +
              (t.file_path ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf" data-id="' + esc(t.id) + '">View PDF</button>' : '') +
              (t.status === 'approved' ? '<button type="button" class="btn btn-success btn-sm" data-action="publish-one" data-id="' + esc(t.id) + '">Publish</button>' : '') +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderReportsPanel() {
    const pub = allTheses.filter(function (t) { return t.status === 'published'; });
    const apr = allTheses.filter(function (t) { return t.status === 'approved'; });
    const rej = allTheses.filter(function (t) { return t.status === 'rejected'; });
    const sub = allTheses.filter(function (t) { return t.status === 'submitted' || t.status === 'review'; });
    const dft = allTheses.filter(function (t) { return t.status === 'draft'; });
    const stus = allUsers.filter(function (u) { return u.role === 'student'; });
    const sups = allUsers.filter(function (u) { return u.role === 'supervisor'; });

    document.getElementById('rep-total').textContent = allTheses.length;
    document.getElementById('rep-pub').textContent = pub.length;
    document.getElementById('rep-apr').textContent = apr.length;
    document.getElementById('rep-rej').textContent = rej.length;
    document.getElementById('rep-sub').textContent = sub.length;
    document.getElementById('rep-dft').textContent = dft.length;
    document.getElementById('rep-stu').textContent = stus.length;
    document.getElementById('rep-sup').textContent = sups.length;

    const statusCtx = document.getElementById('rep-status-chart')?.getContext('2d');
    if (statusCtx) {
      destroyChart('repStatus');
      charts.repStatus = new window.Chart(statusCtx, {
        type: 'doughnut',
        data: {
          labels: ['Published', 'Approved', 'Under Review', 'Rejected', 'Draft'],
          datasets: [{
            data: [pub.length, apr.length, sub.length, rej.length, dft.length],
            backgroundColor: ['#1e3a8a', '#067647', '#2563eb', '#dc2626', '#98a2b3'],
            borderWidth: 2,
            borderColor: '#ffffff'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: { legend: { position: 'right', labels: { color: '#475467', font: { size: 11 } } } }
        }
      });
    }

    const yearMap = {};
    allTheses.forEach(function (t) { yearMap[t.year] = (yearMap[t.year] || 0) + 1; });
    const sortedYears = Object.keys(yearMap).sort();

    const yearCtx = document.getElementById('rep-year-chart')?.getContext('2d');
    if (yearCtx) {
      destroyChart('repYear');
      charts.repYear = new window.Chart(yearCtx, {
        type: 'bar',
        data: {
          labels: sortedYears,
          datasets: [{
            label: 'Submissions',
            data: sortedYears.map(function (y) { return yearMap[y]; }),
            backgroundColor: '#1d4ed8',
            borderRadius: 5,
            maxBarThickness: 38
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: '#475467' }, grid: { display: false } },
            y: { ticks: { color: '#475467', stepSize: 1 }, grid: { color: '#e4e7ec' }, beginAtZero: true }
          }
        }
      });
    }

    const roleMap = { student: 0, supervisor: 0, admin: 0, evaluator: 0 };
    allUsers.forEach(function (u) {
      if (roleMap[u.role] !== undefined) roleMap[u.role] += 1;
    });

    const roleCtx = document.getElementById('rep-role-chart')?.getContext('2d');
    if (roleCtx) {
      destroyChart('repRole');
      charts.repRole = new window.Chart(roleCtx, {
        type: 'pie',
        data: {
          labels: ['Students', 'Supervisors', 'Admins', 'Evaluators'],
          datasets: [{
            data: Object.values(roleMap),
            backgroundColor: ['#2563eb', '#067647', '#6d28d9', '#ea580c'],
            borderWidth: 2,
            borderColor: '#ffffff'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'right', labels: { color: '#475467', font: { size: 11 } } } }
        }
      });
    }

    const progMap = {};
    allTheses.forEach(function (t) {
      const p = t.program || 'Other';
      progMap[p] = (progMap[p] || 0) + 1;
    });

    const progCtx = document.getElementById('rep-prog-chart')?.getContext('2d');
    if (progCtx) {
      destroyChart('repProg');
      charts.repProg = new window.Chart(progCtx, {
        type: 'bar',
        data: {
          labels: Object.keys(progMap),
          datasets: [{
            label: 'Submissions',
            data: Object.values(progMap),
            backgroundColor: '#067647',
            borderRadius: 5,
            maxBarThickness: 42
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: '#475467', font: { size: 11 } }, grid: { display: false } },
            y: { ticks: { color: '#475467', stepSize: 1 }, grid: { color: '#e4e7ec' }, beginAtZero: true }
          }
        }
      });
    }

    const esc = window.TVUtils.escapeHtml;
    const supPerf = {};
    allTheses.forEach(function (t) {
      if (!t.supervisor_id) return;
      const name = getSupervisorName(t.supervisor_id);
      if (!supPerf[name]) supPerf[name] = { assigned: 0, approved: 0, rejected: 0, pending: 0 };
      supPerf[name].assigned += 1;
      if (t.status === 'approved' || t.status === 'published') supPerf[name].approved += 1;
      else if (t.status === 'rejected') supPerf[name].rejected += 1;
      else supPerf[name].pending += 1;
    });

    const supEntries = Object.entries(supPerf);
    const supTbody = document.getElementById('rep-sup-tbody');
    if (supTbody) {
      supTbody.innerHTML = supEntries.length
        ? supEntries.map(function (entry) {
          const name = entry[0];
          const d = entry[1];
          const rate = d.assigned > 0 ? Math.round((d.approved / d.assigned) * 100) : 0;
          return (
            '<tr>' +
              '<td style="font-weight: 600;">' + esc(name) + '</td>' +
              '<td>' + d.assigned + '</td>' +
              '<td style="color: var(--success-text);">' + d.approved + '</td>' +
              '<td style="color: var(--danger-text);">' + d.rejected + '</td>' +
              '<td style="color: var(--warning-text);">' + d.pending + '</td>' +
              '<td style="font-weight: 600;">' + rate + '%</td>' +
            '</tr>'
          );
        }).join('')
        : '<tr><td colspan="6" class="empty-state">No supervisor assignments recorded yet.</td></tr>';
    }

    const repThesisTbody = document.getElementById('rep-thesis-tbody');
    if (repThesisTbody) {
      repThesisTbody.innerHTML = allTheses.length
        ? allTheses.map(function (t) {
          return (
            '<tr>' +
              '<td style="font-weight: 600;">' + esc(t.title) + '</td>' +
              '<td>' + esc(t.owner?.name || '-') + '</td>' +
              '<td>' + esc(getSupervisorName(t.supervisor_id)) + '</td>' +
              '<td>' + esc(t.program) + '</td>' +
              '<td>' + esc(t.year) + '</td>' +
              '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
            '</tr>'
          );
        }).join('')
        : '<tr><td colspan="6" class="empty-state">No theses found.</td></tr>';
    }

    const recent = allTheses.slice().sort(function (a, b) {
      return new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at);
    }).slice(0, 15);

    const activityTbody = document.getElementById('rep-activity-tbody');
    if (activityTbody) {
      activityTbody.innerHTML = recent.length
        ? recent.map(function (t) {
          return (
            '<tr>' +
              '<td style="color: var(--text-muted);">' + window.TVUtils.formatDate(t.updated_at || t.created_at) + '</td>' +
              '<td>Thesis ' + esc(window.TVUtils.statusLabel(t.status)) + '</td>' +
              '<td>' + esc(t.owner?.name || '-') + '</td>' +
              '<td style="font-weight: 600;">' + esc(t.title) + '</td>' +
              '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
            '</tr>'
          );
        }).join('')
        : '<tr><td colspan="5" class="empty-state">No activity recorded yet.</td></tr>';
    }
  }

  async function loadAllData() {
    const [thesesRes, usersRes] = await Promise.all([
      window.sb
        .from('theses')
        .select('*, owner:profiles!theses_owner_id_fkey(name, roll_number)')
        .order('created_at', { ascending: false }),
      window.sb
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
    ]);

    allTheses = thesesRes.data || [];
    allUsers = usersRes.data || [];

    const published = allTheses.filter(function (t) { return t.status === 'published'; });
    const approved = allTheses.filter(function (t) { return t.status === 'approved'; });

    document.getElementById('adm-total').textContent = allTheses.length;
    document.getElementById('adm-published').textContent = published.length;
    document.getElementById('adm-ready').textContent = approved.length;
    document.getElementById('adm-users').textContent = allUsers.length;

    const notify = document.getElementById('admin-notify');
    if (notify) {
      notify.textContent = approved.length + ' thesis submission' + (approved.length === 1 ? ' is' : 's are') + ' approved and ready to publish.';
    }

    renderDashboardCharts();
    renderReadyTable(approved);
    renderPublishQueueTable(approved.concat(published));
    renderUsersTable();
    renderAllThesesTable();
  }

  async function publishSingleThesis(thesisId) {
    const { error } = await window.sb
      .from('theses')
      .update({ status: 'published', updated_at: new Date().toISOString() })
      .eq('id', thesisId);

    if (error) {
      window.TVUtils.showToast('Failed to publish thesis: ' + error.message, 'error');
      return;
    }

    window.TVUtils.showToast('Thesis published to public repository.', 'success');
    await loadAllData();
  }

  async function publishAllApproved() {
    const approved = allTheses.filter(function (t) { return t.status === 'approved'; });
    if (!approved.length) {
      window.TVUtils.showToast('No approved theses waiting in the publish queue.');
      return;
    }

    const ids = approved.map(function (t) { return t.id; });
    const { error } = await window.sb
      .from('theses')
      .update({ status: 'published', updated_at: new Date().toISOString() })
      .in('id', ids);

    if (error) {
      window.TVUtils.showToast('Publish failed: ' + error.message, 'error');
      return;
    }

    window.TVUtils.showToast(approved.length + ' thesis submission(s) published.', 'success');
    await loadAllData();
  }

  async function viewThesisPdf(thesisId) {
    const thesis = allTheses.find(function (t) { return t.id === thesisId; });
    if (!thesis?.file_path) return;

    const { data, error } = await window.sb.storage.from('theses').createSignedUrl(thesis.file_path, 3600);
    if (error || !data?.signedUrl) {
      window.TVUtils.showToast('Unable to open PDF.', 'error');
      return;
    }
    window.TVUtils.openPdfModal(data.signedUrl, thesis.title);
  }

  function showAddUserAlert(type, message) {
    const el = document.getElementById('add-user-alert');
    if (!el) return;
    el.className = 'alert ' + (type === 'success' ? 'alert-success' : 'alert-error');
    el.textContent = message;
    el.classList.remove('hidden');
  }

  async function handleAddUserSubmit(event) {
    event.preventDefault();
    const name = document.getElementById('new-user-name').value.trim();
    const email = document.getElementById('new-user-email').value.trim();
    const password = document.getElementById('new-user-password').value;
    const role = document.getElementById('new-user-role').value;
    const rollNumber = document.getElementById('new-user-roll').value.trim();
    const submitBtn = document.getElementById('create-user-submit-btn');

    if (!name || !email || !password) {
      showAddUserAlert('error', 'Please fill in all required fields.');
      return;
    }
    if (password.length < 6) {
      showAddUserAlert('error', 'Password must be at least 6 characters.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating...';

    // Non-persistent client ensures the active admin session is preserved
    const tempClient = window.createNonPersistentClient();
    const { data, error } = await tempClient.auth.signUp({
      email: email,
      password: password,
      options: {
        data: {
          name: name,
          role: role,
          roll_number: rollNumber
        }
      }
    });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Create Account';

    if (error) {
      showAddUserAlert('error', error.message);
      return;
    }

    if (data?.user) {
      await window.sb.from('profiles').upsert({
        id: data.user.id,
        name: name,
        role: role,
        roll_number: rollNumber || null
      });
    }

    document.getElementById('add-user-form').reset();
    showAddUserAlert('success', 'Created ' + role + ' account for ' + name + ' (' + email + ').');
    window.TVUtils.showToast('User account created.', 'success');
    await loadAllData();
  }

  function bindEvents() {
    document.getElementById('publish-all-btn')?.addEventListener('click', publishAllApproved);
    document.getElementById('print-report-btn')?.addEventListener('click', function () {
      window.print();
    });

    const addUserCard = document.getElementById('add-user-card');
    document.getElementById('toggle-add-user-btn')?.addEventListener('click', function () {
      addUserCard?.classList.toggle('hidden');
    });
    document.getElementById('close-add-user-btn')?.addEventListener('click', function () {
      addUserCard?.classList.add('hidden');
    });
    document.getElementById('add-user-form')?.addEventListener('submit', handleAddUserSubmit);

    document.getElementById('user-search-input')?.addEventListener('input', renderUsersTable);
    document.getElementById('user-role-filter')?.addEventListener('change', renderUsersTable);
    document.getElementById('thesis-search-input')?.addEventListener('input', renderAllThesesTable);
    document.getElementById('thesis-status-filter')?.addEventListener('change', renderAllThesesTable);

    document.querySelector('.main-content')?.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;

      if (btn.dataset.action === 'publish-one') {
        publishSingleThesis(btn.dataset.id);
      } else if (btn.dataset.action === 'view-pdf') {
        viewThesisPdf(btn.dataset.id);
      }
    });
  }

  async function initAdminDashboard() {
    window.TVUtils.initSidebarDrawer();
    window.TVUtils.initPanelNav(function (panelName) {
      if (panelName === 'reports') {
        renderReportsPanel();
      }
    });

    const auth = await window.TVAuth.requireAuth(['admin']);
    if (!auth) return;

    bindEvents();
    await loadAllData();
  }

  document.addEventListener('DOMContentLoaded', initAdminDashboard);
})();
