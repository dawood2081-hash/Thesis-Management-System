// Evaluator dashboard logic: quick decisions and full rubric grading

(function () {
  let currentUser = null;
  let allTheses = [];
  let evalChart = null;
  const selectedRatings = {};

  function getStorageKey() {
    return 'evals_' + currentUser.id;
  }

  function readEvalRecords() {
    try {
      const raw = localStorage.getItem(getStorageKey());
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function writeEvalRecords(records) {
    localStorage.setItem(getStorageKey(), JSON.stringify(records));
  }

  function computeGrade(total) {
    if (total >= 80) return 'A';
    if (total >= 70) return 'B';
    if (total >= 60) return 'C';
    if (total >= 50) return 'D';
    return 'F';
  }

  function starSvg(filled) {
    return (
      '<svg style="width: 15px; height: 15px;" viewBox="0 0 24 24" fill="' +
      (filled ? 'currentColor' : 'none') +
      '" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round">' +
      '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />' +
      '</svg>'
    );
  }

  function renderStarRow(cardKey, activeCount) {
    let html = '';
    for (let i = 1; i <= 5; i += 1) {
      html +=
        '<button type="button" class="star-btn' + (i <= activeCount ? ' active' : '') +
        '" data-action="set-star" data-key="' + window.TVUtils.escapeHtml(cardKey) + '" data-value="' + i + '" aria-label="Rate ' + i + ' stars">' +
        starSvg(i <= activeCount) +
        '</button>';
    }
    return html;
  }

  function buildEvalCardHtml(thesis, prefix) {
    const esc = window.TVUtils.escapeHtml;
    const studentName = thesis.owner?.name || 'Student';
    const roll = thesis.owner?.roll_number ? ' (' + thesis.owner.roll_number + ')' : '';
    const supName = thesis.supervisor?.name || 'Unassigned';
    const cardKey = prefix + '-' + thesis.id;

    return (
      '<article class="review-card">' +
        '<div class="review-card-top">' +
          '<div class="review-student">' +
            '<div class="student-initials">' + esc(window.TVUtils.getInitials(studentName)) + '</div>' +
            '<div>' +
              '<div class="review-title">' + esc(thesis.title) + '</div>' +
              '<div class="review-meta">' + esc(studentName + roll) + ' &middot; ' + esc(thesis.program) + ' &middot; ' + esc(thesis.year) + '</div>' +
              '<div class="review-meta">Supervisor: ' + esc(supName) + '</div>' +
            '</div>' +
          '</div>' +
          window.TVUtils.renderStatusBadge(thesis.status) +
        '</div>' +

        '<div id="abs-' + esc(cardKey) + '" class="review-abstract hidden">' +
          esc(thesis.abstract || 'No abstract provided.') +
        '</div>' +

        '<div class="review-actions">' +
          '<button type="button" class="btn btn-success btn-sm" data-action="quick-decide" data-id="' + esc(thesis.id) + '" data-decision="approved" data-key="' + esc(cardKey) + '">Approve</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-action="quick-decide" data-id="' + esc(thesis.id) + '" data-decision="rejected" data-key="' + esc(cardKey) + '">Reject</button>' +
          '<button type="button" class="btn btn-warning btn-sm" data-action="toggle-panel" data-target="chg-' + esc(cardKey) + '">Request Changes</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="toggle-panel" data-target="abs-' + esc(cardKey) + '">Abstract</button>' +
          (thesis.file_path ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf" data-id="' + esc(thesis.id) + '">View PDF</button>' : '') +
          '<button type="button" class="btn btn-primary btn-sm" data-action="toggle-panel" data-target="rubric-' + esc(cardKey) + '">Full Rubric</button>' +
        '</div>' +

        '<div id="chg-' + esc(cardKey) + '" class="review-comment-panel hidden">' +
          '<div class="form-group" style="margin-bottom: 0.6rem;">' +
            '<label class="form-label" for="chg-txt-' + esc(cardKey) + '">Requested Changes</label>' +
            '<textarea class="form-textarea" id="chg-txt-' + esc(cardKey) + '" rows="2" placeholder="Describe the changes required..."></textarea>' +
          '</div>' +
          '<button type="button" class="btn btn-warning btn-sm" data-action="quick-decide" data-id="' + esc(thesis.id) + '" data-decision="request_changes" data-key="' + esc(cardKey) + '">Send Revision Request</button>' +
        '</div>' +

        '<div id="rubric-' + esc(cardKey) + '" class="review-comment-panel hidden">' +
          '<div style="font-size: 0.85rem; font-weight: 600; margin-bottom: 0.75rem;">Rubric Evaluation (100 Marks Total)</div>' +
          '<div class="rubric-grid">' +
            '<div class="form-group" style="margin-bottom: 0;">' +
              '<label class="form-label" for="pres-' + esc(cardKey) + '">Presentation (0-30)</label>' +
              '<input class="form-control" type="number" id="pres-' + esc(cardKey) + '" min="0" max="30" value="0" data-rubric-key="' + esc(cardKey) + '" />' +
            '</div>' +
            '<div class="form-group" style="margin-bottom: 0;">' +
              '<label class="form-label" for="docs-' + esc(cardKey) + '">Documentation (0-20)</label>' +
              '<input class="form-control" type="number" id="docs-' + esc(cardKey) + '" min="0" max="20" value="0" data-rubric-key="' + esc(cardKey) + '" />' +
            '</div>' +
            '<div class="form-group" style="margin-bottom: 0;">' +
              '<label class="form-label" for="tech-' + esc(cardKey) + '">Technical Work (0-30)</label>' +
              '<input class="form-control" type="number" id="tech-' + esc(cardKey) + '" min="0" max="30" value="0" data-rubric-key="' + esc(cardKey) + '" />' +
            '</div>' +
            '<div class="form-group" style="margin-bottom: 0;">' +
              '<label class="form-label" for="viva-' + esc(cardKey) + '">Viva / Q&amp;A (0-20)</label>' +
              '<input class="form-control" type="number" id="viva-' + esc(cardKey) + '" min="0" max="20" value="0" data-rubric-key="' + esc(cardKey) + '" />' +
            '</div>' +
          '</div>' +

          '<div class="form-group">' +
            '<span class="form-label">Overall Rating</span>' +
            '<div id="stars-' + esc(cardKey) + '" class="star-row">' + renderStarRow(cardKey, 0) + '</div>' +
          '</div>' +

          '<div class="form-group">' +
            '<label class="form-label" for="eval-comment-' + esc(cardKey) + '">Evaluation Remarks</label>' +
            '<textarea class="form-textarea" id="eval-comment-' + esc(cardKey) + '" rows="3" placeholder="Provide detailed evaluation feedback..."></textarea>' +
          '</div>' +

          '<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 0.6rem;">' +
            '<button type="button" class="btn btn-success btn-sm" data-action="submit-rubric" data-id="' + esc(thesis.id) + '" data-key="' + esc(cardKey) + '" data-result="passed">Submit Pass</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-action="submit-rubric" data-id="' + esc(thesis.id) + '" data-key="' + esc(cardKey) + '" data-result="failed">Submit Fail</button>' +
            '<span id="rubric-summary-' + esc(cardKey) + '" style="font-size: 0.84rem; color: var(--text-secondary); margin-left: auto;">Total: 0/100 | Grade: F</span>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderPendingLists(pendingList) {
    const targets = [
      { id: 'dash-eval-list', prefix: 'dash' },
      { id: 'full-eval-list', prefix: 'full' }
    ];

    targets.forEach(function (target) {
      const el = document.getElementById(target.id);
      if (!el) return;
      if (!pendingList.length) {
        el.innerHTML = '<div class="card empty-state">All assigned theses have been evaluated.</div>';
        return;
      }
      el.innerHTML = pendingList.map(function (t) {
        return buildEvalCardHtml(t, target.prefix);
      }).join('');
    });
  }

  function renderEvaluatedTable(records) {
    const tbody = document.getElementById('evaluated-tbody');
    if (!tbody) return;

    if (!records.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No evaluations recorded yet.</td></tr>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    tbody.innerHTML = records.map(function (rec, idx) {
      const ratingStars = (rec.stars || 0) + ' / 5';
      return (
        '<tr id="eval-row-' + idx + '">' +
          '<td style="font-weight: 600;">' + esc(rec.thesis_title) + '</td>' +
          '<td>' + esc(rec.student_name) + '</td>' +
          '<td>' + (rec.pres || 0) + ' + ' + (rec.docs || 0) + ' + ' + (rec.tech || 0) + ' + ' + (rec.viva || 0) + ' = <strong>' + (rec.total || 0) + '/100</strong></td>' +
          '<td><strong>' + esc(rec.grade || '-') + '</strong></td>' +
          '<td>' + esc(ratingStars) + '</td>' +
          '<td>' + window.TVUtils.renderStatusBadge(rec.result) + '</td>' +
          '<td>' +
            '<div class="table-actions" id="eval-actions-' + idx + '">' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="open-edit" data-idx="' + idx + '">Edit</button>' +
              '<button type="button" class="btn btn-danger btn-sm" data-action="ask-delete" data-idx="' + idx + '">Delete</button>' +
            '</div>' +
            '<div class="table-actions hidden" id="eval-confirm-del-' + idx + '">' +
              '<button type="button" class="btn btn-danger-solid btn-sm" data-action="confirm-delete" data-idx="' + idx + '">Confirm</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="cancel-delete" data-idx="' + idx + '">Cancel</button>' +
            '</div>' +
          '</td>' +
        '</tr>' +
        '<tr id="eval-edit-row-' + idx + '" class="hidden">' +
          '<td colspan="7" style="background-color: var(--bg-subtle); padding: 1rem;">' +
            '<div style="font-weight: 600; font-size: 0.86rem; margin-bottom: 0.65rem;">Edit Marks - ' + esc(rec.thesis_title) + '</div>' +
            '<div class="stats-grid" style="margin-bottom: 0.75rem;">' +
              '<div><label class="form-label">Presentation /30</label><input class="form-control" type="number" id="edit-pres-' + idx + '" min="0" max="30" value="' + (rec.pres || 0) + '" data-edit-idx="' + idx + '" /></div>' +
              '<div><label class="form-label">Documentation /20</label><input class="form-control" type="number" id="edit-docs-' + idx + '" min="0" max="20" value="' + (rec.docs || 0) + '" data-edit-idx="' + idx + '" /></div>' +
              '<div><label class="form-label">Technical /30</label><input class="form-control" type="number" id="edit-tech-' + idx + '" min="0" max="30" value="' + (rec.tech || 0) + '" data-edit-idx="' + idx + '" /></div>' +
              '<div><label class="form-label">Viva /20</label><input class="form-control" type="number" id="edit-viva-' + idx + '" min="0" max="20" value="' + (rec.viva || 0) + '" data-edit-idx="' + idx + '" /></div>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label">Remarks</label>' +
              '<textarea class="form-textarea" id="edit-comment-' + idx + '" rows="2">' + esc(rec.comment || '') + '</textarea>' +
            '</div>' +
            '<div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">' +
              '<button type="button" class="btn btn-success btn-sm" data-action="save-edit" data-idx="' + idx + '" data-result="passed">Save Passed</button>' +
              '<button type="button" class="btn btn-danger btn-sm" data-action="save-edit" data-idx="' + idx + '" data-result="failed">Save Failed</button>' +
              '<span id="edit-summary-' + idx + '" style="font-size: 0.82rem; color: var(--text-secondary);">Total: ' + (rec.total || 0) + '/100 | Grade: ' + esc(rec.grade || 'F') + '</span>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="close-edit" data-idx="' + idx + '" style="margin-left: auto;">Cancel</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function buildChart(pendingCount, passedCount, failedCount) {
    const ctx = document.getElementById('eval-progress-chart')?.getContext('2d');
    if (!ctx) return;

    if (evalChart) evalChart.destroy();
    evalChart = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Pending', 'Passed', 'Failed'],
        datasets: [{
          data: [pendingCount, passedCount, failedCount],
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

  async function loadTheses() {
    const { data } = await window.sb
      .from('theses')
      .select('*, owner:profiles!theses_owner_id_fkey(name, roll_number), supervisor:profiles!theses_supervisor_id_fkey(name)')
      .in('status', ['published', 'approved', 'submitted'])
      .order('created_at', { ascending: false });

    allTheses = data || [];
    const records = readEvalRecords();
    const evaluatedIds = records.map(function (r) { return r.thesis_id; });

    const pending = allTheses.filter(function (t) { return !evaluatedIds.includes(t.id); });
    const passed = records.filter(function (r) { return r.result === 'passed'; });
    const failed = records.filter(function (r) { return r.result === 'failed'; });

    document.getElementById('ev-total').textContent = allTheses.length;
    document.getElementById('ev-pending').textContent = pending.length;
    document.getElementById('ev-passed').textContent = passed.length;
    document.getElementById('ev-failed').textContent = failed.length;

    const notify = document.getElementById('eval-notify');
    if (notify) {
      notify.textContent = 'You have ' + pending.length + ' thesis submission' + (pending.length === 1 ? '' : 's') + ' awaiting evaluation.';
    }

    buildChart(pending.length, passed.length, failed.length);
    renderPendingLists(pending);
    renderEvaluatedTable(records);
  }

  function clampNumber(val, max) {
    const num = parseInt(val, 10);
    if (Number.isNaN(num) || num < 0) return 0;
    return Math.min(num, max);
  }

  function readRubricScores(prefixId, key) {
    const pres = clampNumber(document.getElementById(prefixId + 'pres-' + key)?.value, 30);
    const docs = clampNumber(document.getElementById(prefixId + 'docs-' + key)?.value, 20);
    const tech = clampNumber(document.getElementById(prefixId + 'tech-' + key)?.value, 30);
    const viva = clampNumber(document.getElementById(prefixId + 'viva-' + key)?.value, 20);
    const total = pres + docs + tech + viva;
    return { pres: pres, docs: docs, tech: tech, viva: viva, total: total, grade: computeGrade(total) };
  }

  async function quickDecide(thesisId, decision, cardKey) {
    const comment = (document.getElementById('chg-txt-' + cardKey)?.value || '').trim();
    if (decision === 'request_changes' && !comment) {
      window.TVUtils.showToast('Please enter revision details first.', 'error');
      return;
    }

    const nextStatus = decision === 'approved' ? 'approved' : decision === 'rejected' ? 'rejected' : 'review';
    const { error } = await window.sb
      .from('theses')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', thesisId);

    if (error) {
      window.TVUtils.showToast('Error updating thesis: ' + error.message, 'error');
      return;
    }

    await window.sb.from('reviews').insert({
      thesis_id: thesisId,
      reviewer_id: currentUser.id,
      decision: decision,
      comment: comment
    });

    const thesis = allTheses.find(function (t) { return t.id === thesisId; });
    if (thesis && decision !== 'request_changes') {
      const records = readEvalRecords().filter(function (r) { return r.thesis_id !== thesisId; });
      records.push({
        thesis_id: thesisId,
        thesis_title: thesis.title,
        student_name: thesis.owner?.name || 'Student',
        pres: 0,
        docs: 0,
        tech: 0,
        viva: 0,
        total: 0,
        grade: '-',
        stars: 0,
        comment: comment,
        result: decision === 'approved' ? 'passed' : 'failed',
        date: window.TVUtils.formatDate(new Date().toISOString())
      });
      writeEvalRecords(records);
    }

    window.TVUtils.showToast('Evaluation decision recorded.', 'success');
    await loadTheses();
  }

  async function submitRubricEvaluation(thesisId, cardKey, result) {
    const scores = readRubricScores('', cardKey);
    const comment = (document.getElementById('eval-comment-' + cardKey)?.value || '').trim();
    const stars = selectedRatings[cardKey] || 0;
    const thesis = allTheses.find(function (t) { return t.id === thesisId; });

    const records = readEvalRecords().filter(function (r) { return r.thesis_id !== thesisId; });
    records.push({
      thesis_id: thesisId,
      thesis_title: thesis?.title || 'Thesis',
      student_name: thesis?.owner?.name || 'Student',
      pres: scores.pres,
      docs: scores.docs,
      tech: scores.tech,
      viva: scores.viva,
      total: scores.total,
      grade: scores.grade,
      stars: stars,
      comment: comment,
      result: result,
      date: window.TVUtils.formatDate(new Date().toISOString())
    });
    writeEvalRecords(records);

    const newStatus = result === 'passed' ? 'approved' : 'rejected';
    await window.sb.from('theses').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', thesisId);
    await window.sb.from('reviews').insert({
      thesis_id: thesisId,
      reviewer_id: currentUser.id,
      decision: newStatus,
      comment: 'Marks: ' + scores.total + '/100 | Grade: ' + scores.grade + (comment ? ' | ' + comment : '')
    });

    window.TVUtils.showToast('Saved evaluation: ' + scores.total + '/100 (Grade ' + scores.grade + ').', 'success');
    await loadTheses();
  }

  async function viewPdf(thesisId) {
    const thesis = allTheses.find(function (t) { return t.id === thesisId; });
    if (!thesis?.file_path) {
      window.TVUtils.showToast('No PDF attached to this thesis.', 'error');
      return;
    }
    const { data, error } = await window.sb.storage.from('theses').createSignedUrl(thesis.file_path, 3600);
    if (error || !data?.signedUrl) {
      window.TVUtils.showToast('Unable to load PDF.', 'error');
      return;
    }
    window.TVUtils.openPdfModal(data.signedUrl, thesis.title);
  }

  function bindEvents() {
    const mainEl = document.querySelector('.main-content');
    if (!mainEl) return;

    mainEl.addEventListener('input', function (e) {
      const target = e.target;
      if (target.dataset.rubricKey) {
        const key = target.dataset.rubricKey;
        const scores = readRubricScores('', key);
        const summaryEl = document.getElementById('rubric-summary-' + key);
        if (summaryEl) summaryEl.textContent = 'Total: ' + scores.total + '/100 | Grade: ' + scores.grade;
      } else if (target.dataset.editIdx !== undefined) {
        const idx = target.dataset.editIdx;
        const scores = readRubricScores('edit-', idx);
        const summaryEl = document.getElementById('edit-summary-' + idx);
        if (summaryEl) summaryEl.textContent = 'Total: ' + scores.total + '/100 | Grade: ' + scores.grade;
      }
    });

    mainEl.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'toggle-panel') {
        document.getElementById(btn.dataset.target)?.classList.toggle('hidden');
      } else if (action === 'view-pdf') {
        viewPdf(btn.dataset.id);
      } else if (action === 'quick-decide') {
        quickDecide(btn.dataset.id, btn.dataset.decision, btn.dataset.key);
      } else if (action === 'set-star') {
        const key = btn.dataset.key;
        const val = parseInt(btn.dataset.value, 10);
        selectedRatings[key] = val;
        const starContainer = document.getElementById('stars-' + key);
        if (starContainer) starContainer.innerHTML = renderStarRow(key, val);
      } else if (action === 'submit-rubric') {
        submitRubricEvaluation(btn.dataset.id, btn.dataset.key, btn.dataset.result);
      } else if (action === 'open-edit') {
        document.getElementById('eval-edit-row-' + btn.dataset.idx)?.classList.remove('hidden');
      } else if (action === 'close-edit') {
        document.getElementById('eval-edit-row-' + btn.dataset.idx)?.classList.add('hidden');
      } else if (action === 'save-edit') {
        const idx = parseInt(btn.dataset.idx, 10);
        const records = readEvalRecords();
        if (records[idx]) {
          const scores = readRubricScores('edit-', idx);
          const comment = (document.getElementById('edit-comment-' + idx)?.value || '').trim();
          records[idx] = Object.assign({}, records[idx], {
            pres: scores.pres,
            docs: scores.docs,
            tech: scores.tech,
            viva: scores.viva,
            total: scores.total,
            grade: scores.grade,
            comment: comment,
            result: btn.dataset.result
          });
          writeEvalRecords(records);
          window.TVUtils.showToast('Evaluation updated.', 'success');
          loadTheses();
        }
      } else if (action === 'ask-delete') {
        const idx = btn.dataset.idx;
        document.getElementById('eval-actions-' + idx)?.classList.add('hidden');
        document.getElementById('eval-confirm-del-' + idx)?.classList.remove('hidden');
      } else if (action === 'cancel-delete') {
        const idx = btn.dataset.idx;
        document.getElementById('eval-confirm-del-' + idx)?.classList.add('hidden');
        document.getElementById('eval-actions-' + idx)?.classList.remove('hidden');
      } else if (action === 'confirm-delete') {
        const idx = parseInt(btn.dataset.idx, 10);
        const records = readEvalRecords();
        records.splice(idx, 1);
        writeEvalRecords(records);
        window.TVUtils.showToast('Evaluation record removed.', 'success');
        loadTheses();
      }
    });
  }

  async function initEvaluatorDashboard() {
    window.TVUtils.initSidebarDrawer();
    window.TVUtils.initPanelNav();

    const auth = await window.TVAuth.requireAuth(['evaluator']);
    if (!auth) return;

    currentUser = auth.user;
    const subEl = document.getElementById('evaluator-subtitle');
    if (subEl) subEl.textContent = auth.name + ' - Department of Computer Science, IUB';

    bindEvents();
    await loadTheses();
  }

  document.addEventListener('DOMContentLoaded', initEvaluatorDashboard);
})();
