// Supervisor dashboard logic: thesis reviews, feedback history, student supervision requests

(function () {
  let currentUser = null;
  let assignedTheses = [];
  let reviewChart = null;
  let cachedRequests = [];

  function buildReviewCardHtml(thesis, prefix) {
    const esc = window.TVUtils.escapeHtml;
    const studentName = thesis.owner?.name || 'Student';
    const roll = thesis.owner?.roll_number ? ' (' + thesis.owner.roll_number + ')' : '';
    const initials = window.TVUtils.getInitials(studentName);
    const cardKey = prefix + '-' + thesis.id;

    return (
      '<article class="review-card" data-thesis-id="' + esc(thesis.id) + '">' +
        '<div class="review-card-top">' +
          '<div class="review-student">' +
            '<div class="student-initials">' + esc(initials) + '</div>' +
            '<div>' +
              '<div class="review-title">' + esc(thesis.title) + '</div>' +
              '<div class="review-meta">' + esc(studentName + roll) + ' &middot; ' + esc(thesis.program) + ' &middot; ' + esc(thesis.year) + '</div>' +
            '</div>' +
          '</div>' +
          window.TVUtils.renderStatusBadge(thesis.status) +
        '</div>' +

        '<div id="abs-' + esc(cardKey) + '" class="review-abstract hidden">' +
          esc(thesis.abstract || 'No abstract provided.') +
        '</div>' +

        '<div class="review-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="toggle-abstract" data-target="abs-' + esc(cardKey) + '">Toggle Abstract</button>' +
          (thesis.file_path
            ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf" data-id="' + esc(thesis.id) + '">View PDF</button>'
            : '') +
          '<a class="btn btn-primary btn-sm" href="plagiarism_check.html?thesisId=' + encodeURIComponent(thesis.id) + '&auto=1">Check Plagiarism</a>' +
        '</div>' +

        '<div class="review-comment-panel">' +
          '<div class="form-group" style="margin-bottom: 0.7rem;">' +
            '<label class="form-label" for="comment-' + esc(cardKey) + '">Supervisor Feedback (required for Reject or Request Changes)</label>' +
            '<textarea class="form-textarea" id="comment-' + esc(cardKey) + '" rows="2" placeholder="Write review comments or revision instructions for the student..."></textarea>' +
          '</div>' +
          '<div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">' +
            '<button type="button" class="btn btn-success btn-sm" data-action="decide" data-decision="approved" data-id="' + esc(thesis.id) + '" data-comment-id="comment-' + esc(cardKey) + '">Approve</button>' +
            '<button type="button" class="btn btn-warning btn-sm" data-action="decide" data-decision="request_changes" data-id="' + esc(thesis.id) + '" data-comment-id="comment-' + esc(cardKey) + '">Request Changes</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-action="decide" data-decision="rejected" data-id="' + esc(thesis.id) + '" data-comment-id="comment-' + esc(cardKey) + '">Reject</button>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderPendingLists(pendingList) {
    const containers = [
      { id: 'dash-pending-list', prefix: 'dash' },
      { id: 'full-pending-list', prefix: 'full' }
    ];

    containers.forEach(function (target) {
      const el = document.getElementById(target.id);
      if (!el) return;
      if (!pendingList.length) {
        el.innerHTML = '<div class="card empty-state">No pending thesis reviews at the moment.</div>';
        return;
      }
      el.innerHTML = pendingList.map(function (t) {
        return buildReviewCardHtml(t, target.prefix);
      }).join('');
    });
  }

  function buildReviewChart(pendingCount, approvedCount, rejectedCount) {
    const ctx = document.getElementById('sup-review-chart')?.getContext('2d');
    if (!ctx) return;

    if (reviewChart) reviewChart.destroy();
    reviewChart = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Pending', 'Approved', 'Rejected'],
        datasets: [{
          data: [pendingCount, approvedCount, rejectedCount],
          backgroundColor: ['#d97706', '#067647', '#dc2626'],
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'right',
            labels: { color: '#475467', font: { size: 12 } }
          }
        }
      }
    });
  }

  async function loadReviewedHistory(doneTheses) {
    const tbody = document.getElementById('reviewed-history-tbody');
    if (!tbody) return;

    const { data: reviewRows } = await window.sb
      .from('reviews')
      .select('thesis_id, decision, comment, created_at, thesis:theses(title, year, owner:profiles!theses_owner_id_fkey(name))')
      .eq('reviewer_id', currentUser.id)
      .order('created_at', { ascending: false });

    const esc = window.TVUtils.escapeHtml;

    if (reviewRows && reviewRows.length) {
      tbody.innerHTML = reviewRows.map(function (r) {
        const badgeStatus = r.decision === 'request_changes' ? 'review' : r.decision;
        return (
          '<tr>' +
            '<td style="font-weight: 600;">' + esc(r.thesis?.title || '-') + '</td>' +
            '<td>' + esc(r.thesis?.owner?.name || '-') + '</td>' +
            '<td>' + esc(r.thesis?.year || '-') + '</td>' +
            '<td>' + window.TVUtils.renderStatusBadge(badgeStatus) + '</td>' +
            '<td style="font-size: 0.82rem; color: var(--text-secondary); max-width: 260px;">' + esc(r.comment || '-') + '</td>' +
            '<td style="font-size: 0.8rem; color: var(--text-muted);">' + window.TVUtils.formatDate(r.created_at) + '</td>' +
          '</tr>'
        );
      }).join('');
      return;
    }

    if (!doneTheses.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No reviewed theses recorded yet.</td></tr>';
      return;
    }

    tbody.innerHTML = doneTheses.map(function (t) {
      return (
        '<tr>' +
          '<td style="font-weight: 600;">' + esc(t.title) + '</td>' +
          '<td>' + esc(t.owner?.name || '-') + '</td>' +
          '<td>' + esc(t.year) + '</td>' +
          '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
          '<td style="color: var(--text-muted);">-</td>' +
          '<td style="font-size: 0.8rem; color: var(--text-muted);">' + window.TVUtils.formatDate(t.updated_at || t.created_at) + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  async function loadSupervisorData() {
    const { data } = await window.sb
      .from('theses')
      .select('*, owner:profiles!theses_owner_id_fkey(name, roll_number)')
      .eq('supervisor_id', currentUser.id)
      .order('created_at', { ascending: false });

    assignedTheses = data || [];

    const pending = assignedTheses.filter(function (t) { return t.status === 'submitted' || t.status === 'review'; });
    const approved = assignedTheses.filter(function (t) { return t.status === 'approved' || t.status === 'published'; });
    const rejected = assignedTheses.filter(function (t) { return t.status === 'rejected'; });

    document.getElementById('sup-pending').textContent = pending.length;
    document.getElementById('sup-approved').textContent = approved.length;
    document.getElementById('sup-rejected').textContent = rejected.length;
    document.getElementById('sup-total').textContent = assignedTheses.length;

    const notify = document.getElementById('supervisor-notify');
    if (notify) {
      notify.textContent = 'You have ' + pending.length + ' pending thesis review' + (pending.length === 1 ? '' : 's') + ' awaiting your decision.';
    }

    buildReviewChart(pending.length, approved.length, rejected.length);
    renderPendingLists(pending);
    await loadReviewedHistory(approved.concat(rejected));
    await loadStudentRequests();
  }

  async function submitDecision(thesisId, decision, commentInputId) {
    const comment = (document.getElementById(commentInputId)?.value || '').trim();

    if ((decision === 'rejected' || decision === 'request_changes') && !comment) {
      window.TVUtils.showToast('Please enter feedback comments before rejecting or requesting changes.', 'error');
      return;
    }

    const nextStatus = decision === 'approved'
      ? 'approved'
      : decision === 'rejected'
        ? 'rejected'
        : 'review';

    const { error: updateErr } = await window.sb
      .from('theses')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', thesisId);

    if (updateErr) {
      window.TVUtils.showToast('Could not update thesis: ' + updateErr.message, 'error');
      return;
    }

    await window.sb.from('reviews').insert({
      thesis_id: thesisId,
      reviewer_id: currentUser.id,
      decision: decision,
      comment: comment
    });

    const toastMap = {
      approved: 'Thesis approved.',
      rejected: 'Thesis rejected with feedback.',
      request_changes: 'Revision request sent to student.'
    };
    window.TVUtils.showToast(toastMap[decision], 'success');
    await loadSupervisorData();
  }

  async function viewThesisPdf(thesisId) {
    const thesis = assignedTheses.find(function (t) { return t.id === thesisId; });
    if (!thesis?.file_path) {
      window.TVUtils.showToast('No PDF attached to this thesis.', 'error');
      return;
    }
    const { data, error } = await window.sb.storage.from('theses').createSignedUrl(thesis.file_path, 3600);
    if (error || !data?.signedUrl) {
      window.TVUtils.showToast('Unable to open PDF.', 'error');
      return;
    }
    window.TVUtils.openPdfModal(data.signedUrl, thesis.title);
  }

  async function loadStudentRequests() {
    let dbRequests = [];
    const { data: dbRows, error } = await window.sb
      .from('supervisor_requests')
      .select('*, student:profiles!supervisor_requests_student_id_fkey(name, roll_number)')
      .eq('supervisor_id', currentUser.id)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(dbRows)) {
      dbRequests = dbRows.map(function (r) {
        return {
          id: r.id,
          source: 'db',
          student_id: r.student_id,
          student_name: r.student?.name || 'Student',
          roll_number: r.student?.roll_number || '',
          thesis_title: r.thesis_title || 'Not specified',
          message: r.message || '',
          status: r.status || 'pending',
          date: window.TVUtils.formatDate(r.created_at)
        };
      });
    }

    const { data: students } = await window.sb
      .from('profiles')
      .select('id, name, roll_number')
      .eq('role', 'student');

    const localRequests = [];
    if (students) {
      students.forEach(function (stu) {
        const raw = localStorage.getItem('sup_requests_' + stu.id);
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          parsed.forEach(function (item, idx) {
            if (item.supervisor_id === currentUser.id) {
              localRequests.push({
                id: item.id,
                localIndex: idx,
                source: 'local',
                student_id: stu.id,
                student_name: stu.name || 'Student',
                roll_number: stu.roll_number || '',
                thesis_title: item.thesis_title || 'Not specified',
                message: item.message || '',
                status: item.status || 'pending',
                date: item.sent_at || '-'
              });
            }
          });
        } catch (e) {
          // Ignore malformed local request cache
        }
      });
    }

    cachedRequests = dbRequests.concat(localRequests);
    const pendingCount = cachedRequests.filter(function (r) { return r.status === 'pending'; }).length;

    const badge = document.getElementById('req-count-badge');
    if (badge) {
      badge.textContent = pendingCount;
      badge.classList.toggle('hidden', pendingCount === 0);
    }

    const reqNotify = document.getElementById('requests-notify');
    if (reqNotify) {
      reqNotify.textContent = pendingCount > 0
        ? 'You have ' + pendingCount + ' pending supervision request' + (pendingCount === 1 ? '' : 's') + '.'
        : 'No pending student supervision requests.';
    }

    const container = document.getElementById('requests-container');
    if (!container) return;

    if (!cachedRequests.length) {
      container.innerHTML = '<div class="card empty-state">No student supervision requests received yet.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    container.innerHTML = cachedRequests.map(function (req, idx) {
      const rollText = req.roll_number ? ' (' + req.roll_number + ')' : '';
      return (
        '<article class="review-card">' +
          '<div class="review-card-top">' +
            '<div class="review-student">' +
              '<div class="student-initials">' + esc(window.TVUtils.getInitials(req.student_name)) + '</div>' +
              '<div>' +
                '<div class="review-title">' + esc(req.student_name + rollText) + '</div>' +
                '<div class="review-meta">Proposed Thesis: ' + esc(req.thesis_title) + ' &middot; ' + esc(req.date) + '</div>' +
              '</div>' +
            '</div>' +
            window.TVUtils.renderStatusBadge(req.status) +
          '</div>' +
          '<div class="review-abstract">' + esc(req.message) + '</div>' +
          (req.status === 'pending'
            ? '<div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">' +
                '<button type="button" class="btn btn-success btn-sm" data-action="respond-req" data-idx="' + idx + '" data-status="accepted">Accept Request</button>' +
                '<button type="button" class="btn btn-danger btn-sm" data-action="respond-req" data-idx="' + idx + '" data-status="rejected">Decline</button>' +
              '</div>'
            : '') +
        '</article>'
      );
    }).join('');
  }

  async function respondToRequest(requestIndex, newStatus) {
    const req = cachedRequests[requestIndex];
    if (!req) return;

    if (req.source === 'db') {
      await window.sb
        .from('supervisor_requests')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', req.id);
    } else {
      const key = 'sup_requests_' + req.student_id;
      try {
        const list = JSON.parse(localStorage.getItem(key) || '[]');
        if (list[req.localIndex]) {
          list[req.localIndex].status = newStatus;
          localStorage.setItem(key, JSON.stringify(list));
        }
      } catch (e) {
        // Ignore storage errors
      }
    }

    window.TVUtils.showToast(newStatus === 'accepted' ? 'Student request accepted.' : 'Student request declined.', 'success');
    await loadStudentRequests();
  }

  function bindEvents() {
    document.querySelector('.main-content')?.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'toggle-abstract') {
        const box = document.getElementById(btn.dataset.target);
        if (box) box.classList.toggle('hidden');
      } else if (action === 'view-pdf') {
        viewThesisPdf(btn.dataset.id);
      } else if (action === 'decide') {
        submitDecision(btn.dataset.id, btn.dataset.decision, btn.dataset.commentId);
      } else if (action === 'respond-req') {
        respondToRequest(parseInt(btn.dataset.idx, 10), btn.dataset.status);
      }
    });
  }

  async function initSupervisorDashboard() {
    window.TVUtils.initSidebarDrawer();
    window.TVUtils.initPanelNav(function (panelName) {
      if (panelName === 'requests') loadStudentRequests();
    });

    const auth = await window.TVAuth.requireAuth(['supervisor']);
    if (!auth) return;

    currentUser = auth.user;
    const subEl = document.getElementById('supervisor-subtitle');
    if (subEl) subEl.textContent = auth.name + ' - Department of Computer Science, IUB';

    bindEvents();
    await loadSupervisorData();
  }

  document.addEventListener('DOMContentLoaded', initSupervisorDashboard);
})();
