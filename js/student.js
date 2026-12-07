// Student dashboard logic: thesis upload, revision, version history, supervisor requests

(function () {
  const MAX_PDF_BYTES = 20 * 1024 * 1024;
  let currentUser = null;
  let studentTheses = [];
  let supervisorList = [];
  let selectedFile = null;
  let editingThesisId = null;
  let statusChart = null;
  let yearChart = null;
  let activatePanel = null;

  function setUploadFeedback(type, message) {
    const errEl = document.getElementById('upload-error');
    const sucEl = document.getElementById('upload-success');
    if (errEl) errEl.classList.add('hidden');
    if (sucEl) sucEl.classList.add('hidden');

    if (type === 'error' && errEl) {
      errEl.textContent = message;
      errEl.classList.remove('hidden');
    }
    if (type === 'success' && sucEl) {
      sucEl.textContent = message;
      sucEl.classList.remove('hidden');
    }
  }

  function resetUploadForm() {
    const form = document.getElementById('thesis-upload-form');
    if (form) form.reset();
    document.getElementById('thesis-year').value = new Date().getFullYear();
    selectedFile = null;
    editingThesisId = null;

    document.getElementById('file-selected-label').textContent = 'Click to choose a PDF file';
    document.getElementById('upload-panel-title').textContent = 'Upload Thesis';
    document.getElementById('upload-panel-subtitle').textContent = 'Provide thesis metadata and attach a PDF document (max 20 MB)';
    document.getElementById('revise-banner').classList.add('hidden');
    setUploadFeedback(null, '');
  }

  function startRevision(thesisId) {
    const thesis = studentTheses.find(function (t) { return t.id === thesisId; });
    if (!thesis) return;

    editingThesisId = thesis.id;
    document.getElementById('thesis-title').value = thesis.title || '';
    document.getElementById('thesis-abstract').value = thesis.abstract || '';
    document.getElementById('thesis-program').value = thesis.program || 'BS Computer Science';
    document.getElementById('thesis-year').value = thesis.year || new Date().getFullYear();
    document.getElementById('thesis-supervisor').value = thesis.supervisor_id || '';
    document.getElementById('thesis-keywords').value = thesis.keywords || '';
    document.getElementById('thesis-version-note').value = '';
    selectedFile = null;

    document.getElementById('file-selected-label').textContent = thesis.file_path
      ? 'Current PDF attached (choose a new file to upload a new version)'
      : 'Click to choose a PDF file';
    document.getElementById('upload-panel-title').textContent = 'Revise Thesis';
    document.getElementById('upload-panel-subtitle').textContent = 'Update metadata or upload a revised PDF for this submission';
    document.getElementById('revise-banner').classList.remove('hidden');
    setUploadFeedback(null, '');

    if (activatePanel) activatePanel('upload');
  }

  function populateSupervisorDropdown(selectElement, placeholderText, loadError) {
    if (!selectElement) return;
    selectElement.innerHTML = '<option value="">' + window.TVUtils.escapeHtml(placeholderText) + '</option>';

    if (loadError) {
      const opt = document.createElement('option');
      opt.disabled = true;
      opt.textContent = 'Unable to load supervisors - check database permissions';
      selectElement.appendChild(opt);
      return;
    }

    if (!supervisorList.length) {
      const opt = document.createElement('option');
      opt.disabled = true;
      opt.textContent = 'No supervisors registered yet';
      selectElement.appendChild(opt);
      return;
    }

    const supervisors = supervisorList.filter(function (s) { return s.role === 'supervisor'; });
    const evaluators = supervisorList.filter(function (s) { return s.role === 'evaluator'; });

    if (supervisors.length) {
      const grp = document.createElement('optgroup');
      grp.label = 'Supervisors';
      supervisors.forEach(function (sup) {
        const opt = document.createElement('option');
        opt.value = sup.id;
        opt.textContent = sup.name;
        grp.appendChild(opt);
      });
      selectElement.appendChild(grp);
    }

    if (evaluators.length) {
      const grp = document.createElement('optgroup');
      grp.label = 'Evaluators';
      evaluators.forEach(function (ev) {
        const opt = document.createElement('option');
        opt.value = ev.id;
        opt.textContent = ev.name + ' (Evaluator)';
        grp.appendChild(opt);
      });
      selectElement.appendChild(grp);
    }
  }

  async function loadSupervisors() {
    const { data, error } = await window.sb
      .from('profiles')
      .select('id, name, role')
      .in('role', ['supervisor', 'evaluator'])
      .order('name');

    if (error) {
      console.error('Failed to load supervisors:', error.message);
    }

    supervisorList = error ? [] : (data || []);
    populateSupervisorDropdown(document.getElementById('thesis-supervisor'), '-- Select Supervisor --', error);
    populateSupervisorDropdown(document.getElementById('req-supervisor-select'), '-- Choose a supervisor --', error);
  }

  function renderFeedbackNote(thesis) {
    const rev = thesis.latestReview;
    const reviewerName = window.TVUtils.escapeHtml(rev?.reviewer?.name || 'Supervisor');
    const comment = rev?.comment ? ' - "' + window.TVUtils.escapeHtml(rev.comment) + '"' : '';

    if (thesis.status === 'approved' || thesis.status === 'published') {
      return '<div class="feedback-note feedback-note-success">Approved by ' + reviewerName + comment + '</div>';
    }
    if (thesis.status === 'rejected') {
      return '<div class="feedback-note feedback-note-danger">Rejected by ' + reviewerName + comment + '</div>';
    }
    if (thesis.status === 'review') {
      return '<div class="feedback-note feedback-note-warning">Changes requested by ' + reviewerName + comment + '</div>';
    }
    if (thesis.status === 'submitted') {
      return '<div class="feedback-note-muted">Awaiting supervisor review</div>';
    }
    return '';
  }

  function renderThesisRows(tbodyId, list) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No theses uploaded yet.</td></tr>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    tbody.innerHTML = list.map(function (t) {
      const canSubmit = t.status === 'draft';
      const canRevise = t.status === 'draft' || t.status === 'rejected' || t.status === 'review';

      return (
        '<tr>' +
          '<td>' +
            '<div style="font-weight: 600;">' + esc(t.title) + '</div>' +
            '<div style="font-size: 0.78rem; color: var(--text-muted);">' + esc(t.program) + '</div>' +
            renderFeedbackNote(t) +
          '</td>' +
          '<td style="font-size: 0.82rem; color: var(--text-secondary); max-width: 180px;">' + esc(t.keywords || '-') + '</td>' +
          '<td>' + esc(t.year) + '</td>' +
          '<td>' + window.TVUtils.renderStatusBadge(t.status) + '</td>' +
          '<td>' +
            '<div class="table-actions">' +
              (t.file_path ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf" data-id="' + esc(t.id) + '">View PDF</button>' : '') +
              (canSubmit ? '<button type="button" class="btn btn-primary btn-sm" data-action="submit-draft" data-id="' + esc(t.id) + '">Submit</button>' : '') +
              (canRevise ? '<button type="button" class="btn btn-warning btn-sm" data-action="revise-thesis" data-id="' + esc(t.id) + '">Revise</button>' : '') +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderSmartBanner() {
    const banner = document.getElementById('student-notify');
    if (!banner) return;

    const approved = studentTheses.find(function (t) { return t.status === 'approved' || t.status === 'published'; });
    const rejected = studentTheses.find(function (t) { return t.status === 'rejected'; });
    const review = studentTheses.find(function (t) { return t.status === 'review'; });

    if (rejected) {
      const rev = rejected.latestReview;
      banner.className = 'alert alert-error';
      banner.textContent = 'Your thesis "' + rejected.title + '" was rejected' +
        (rev?.reviewer?.name ? ' by ' + rev.reviewer.name : '') +
        (rev?.comment ? '. Feedback: "' + rev.comment + '"' : '. Please revise and resubmit.');
      banner.classList.remove('hidden');
    } else if (review) {
      const rev = review.latestReview;
      banner.className = 'alert alert-warning';
      banner.textContent = 'Changes were requested on "' + review.title + '"' +
        (rev?.reviewer?.name ? ' by ' + rev.reviewer.name : '') +
        (rev?.comment ? '. Feedback: "' + rev.comment + '"' : '.');
      banner.classList.remove('hidden');
    } else if (approved) {
      const rev = approved.latestReview;
      banner.className = 'alert alert-success';
      banner.textContent = 'Your thesis "' + approved.title + '" has been approved' +
        (rev?.reviewer?.name ? ' by ' + rev.reviewer.name : '') + '.';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function buildCharts() {
    const counts = {
      Draft: studentTheses.filter(function (t) { return t.status === 'draft'; }).length,
      Submitted: studentTheses.filter(function (t) { return t.status === 'submitted' || t.status === 'review'; }).length,
      Approved: studentTheses.filter(function (t) { return t.status === 'approved' || t.status === 'published'; }).length,
      Rejected: studentTheses.filter(function (t) { return t.status === 'rejected'; }).length
    };

    const statusCtx = document.getElementById('student-status-chart')?.getContext('2d');
    if (statusCtx) {
      if (statusChart) statusChart.destroy();
      statusChart = new window.Chart(statusCtx, {
        type: 'doughnut',
        data: {
          labels: Object.keys(counts),
          datasets: [{
            data: Object.values(counts),
            backgroundColor: ['#98a2b3', '#2563eb', '#067647', '#dc2626'],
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

    const yearCounts = {};
    studentTheses.forEach(function (t) {
      yearCounts[t.year] = (yearCounts[t.year] || 0) + 1;
    });
    const sortedYears = Object.keys(yearCounts).sort();

    const yearCtx = document.getElementById('student-year-chart')?.getContext('2d');
    if (yearCtx) {
      if (yearChart) yearChart.destroy();
      yearChart = new window.Chart(yearCtx, {
        type: 'bar',
        data: {
          labels: sortedYears,
          datasets: [{
            label: 'Theses',
            data: sortedYears.map(function (y) { return yearCounts[y]; }),
            backgroundColor: '#1d4ed8',
            borderRadius: 5,
            maxBarThickness: 42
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
  }

  async function loadVersionHistory() {
    const container = document.getElementById('version-list-container');
    if (!container) return;

    if (!studentTheses.length) {
      container.innerHTML = '<div class="empty-state">No theses uploaded yet.</div>';
      return;
    }

    const thesisIds = studentTheses.map(function (t) { return t.id; });
    const { data: versions, error } = await window.sb
      .from('thesis_versions')
      .select('*, thesis:theses(title)')
      .in('thesis_id', thesisIds)
      .order('uploaded_at', { ascending: false });

    if (error || !versions?.length) {
      container.innerHTML = '<div class="empty-state">No PDF versions recorded yet.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    container.innerHTML = versions.map(function (v) {
      return (
        '<div class="version-item">' +
          '<div class="version-left">' +
            '<span class="version-pill">v' + esc(v.version_number) + '</span>' +
            '<div>' +
              '<div style="font-weight: 600; font-size: 0.9rem;">' + esc(v.thesis?.title || 'Thesis') + '</div>' +
              '<div style="font-size: 0.78rem; color: var(--text-muted);">' +
                esc(v.note || 'Version ' + v.version_number) + ' &middot; ' + window.TVUtils.formatDate(v.uploaded_at) +
              '</div>' +
            '</div>' +
          '</div>' +
          (v.file_path
            ? '<button type="button" class="btn btn-secondary btn-sm" data-action="view-pdf-path" data-path="' + esc(v.file_path) + '" data-title="' + esc((v.thesis?.title || 'Thesis') + ' (v' + v.version_number + ')') + '">View PDF</button>'
            : '') +
        '</div>'
      );
    }).join('');
  }

  async function loadTheses() {
    const { data } = await window.sb
      .from('theses')
      .select('*')
      .eq('owner_id', currentUser.id)
      .order('created_at', { ascending: false });

    studentTheses = data || [];

    if (studentTheses.length) {
      const thesisIds = studentTheses.map(function (t) { return t.id; });
      const { data: reviews, error: revErr } = await window.sb
        .from('reviews')
        .select('thesis_id, decision, comment, created_at, reviewer:profiles!reviews_reviewer_id_fkey(name)')
        .in('thesis_id', thesisIds)
        .order('created_at', { ascending: false });

      studentTheses = studentTheses.map(function (t) {
        const match = !revErr && reviews ? reviews.find(function (r) { return r.thesis_id === t.id; }) : null;
        return Object.assign({}, t, { latestReview: match || null });
      });
    }

    document.getElementById('stat-total').textContent = studentTheses.length;
    document.getElementById('stat-review').textContent = studentTheses.filter(function (t) {
      return t.status === 'submitted' || t.status === 'review';
    }).length;
    document.getElementById('stat-approved').textContent = studentTheses.filter(function (t) {
      return t.status === 'approved' || t.status === 'published';
    }).length;
    document.getElementById('stat-draft').textContent = studentTheses.filter(function (t) {
      return t.status === 'draft';
    }).length;

    renderSmartBanner();
    buildCharts();
    renderThesisRows('recent-theses-tbody', studentTheses.slice(0, 5));
    renderThesisRows('all-theses-tbody', studentTheses);
    await loadVersionHistory();
  }

  async function openPdfByPath(filePath, title) {
    const { data, error } = await window.sb.storage.from('theses').createSignedUrl(filePath, 3600);
    if (error || !data?.signedUrl) {
      window.TVUtils.showToast('Could not generate PDF link.', 'error');
      return;
    }
    window.TVUtils.openPdfModal(data.signedUrl, title);
  }

  function handleFileSelection(inputEl) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      setUploadFeedback('error', 'Invalid file type. Only PDF documents are allowed.');
      inputEl.value = '';
      selectedFile = null;
      return;
    }

    if (file.size > MAX_PDF_BYTES) {
      setUploadFeedback('error', 'File exceeds the 20 MB maximum size limit.');
      inputEl.value = '';
      selectedFile = null;
      return;
    }

    selectedFile = file;
    setUploadFeedback(null, '');
    const kb = Math.max(1, Math.round(file.size / 1024));
    document.getElementById('file-selected-label').textContent = file.name + ' (' + kb + ' KB)';
  }

  function setUploadBusy(isBusy) {
    const draftBtn = document.getElementById('save-draft-btn');
    const subBtn = document.getElementById('submit-review-btn');
    if (draftBtn) draftBtn.disabled = isBusy;
    if (subBtn) {
      subBtn.disabled = isBusy;
      subBtn.textContent = isBusy ? 'Saving...' : 'Submit for Review';
    }
  }

  async function saveThesis(targetStatus) {
    setUploadFeedback(null, '');
    const title = document.getElementById('thesis-title').value.trim();
    const abstract = document.getElementById('thesis-abstract').value.trim();
    const program = document.getElementById('thesis-program').value;
    const year = parseInt(document.getElementById('thesis-year').value, 10) || new Date().getFullYear();
    const supervisorId = document.getElementById('thesis-supervisor').value || null;
    const keywords = document.getElementById('thesis-keywords').value.trim();
    const versionNote = document.getElementById('thesis-version-note').value.trim();

    if (!title) {
      setUploadFeedback('error', 'Please enter a thesis title.');
      return;
    }
    if (!abstract) {
      setUploadFeedback('error', 'Please enter an abstract.');
      return;
    }

    setUploadBusy(true);
    let uploadedPath = null;

    if (selectedFile) {
      const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = currentUser.id + '/' + Date.now() + '_' + safeName;
      const { data: uploadData, error: uploadError } = await window.sb.storage
        .from('theses')
        .upload(storagePath, selectedFile);

      if (uploadError) {
        setUploadFeedback('error', 'PDF upload failed: ' + uploadError.message);
        setUploadBusy(false);
        return;
      }
      uploadedPath = uploadData.path;
    }

    if (editingThesisId) {
      const updates = {
        title: title,
        abstract: abstract,
        program: program,
        year: year,
        supervisor_id: supervisorId,
        keywords: keywords,
        status: targetStatus,
        updated_at: new Date().toISOString()
      };
      if (uploadedPath) updates.file_path = uploadedPath;

      const { error: updateError } = await window.sb
        .from('theses')
        .update(updates)
        .eq('id', editingThesisId);

      if (updateError) {
        setUploadFeedback('error', 'Could not update thesis: ' + updateError.message);
        setUploadBusy(false);
        return;
      }

      if (uploadedPath) {
        const { data: existingVers } = await window.sb
          .from('thesis_versions')
          .select('version_number')
          .eq('thesis_id', editingThesisId)
          .order('version_number', { ascending: false })
          .limit(1);

        const nextVer = (existingVers && existingVers.length ? existingVers[0].version_number : 0) + 1;
        await window.sb.from('thesis_versions').insert({
          thesis_id: editingThesisId,
          file_path: uploadedPath,
          version_number: nextVer,
          uploaded_by: currentUser.id,
          note: versionNote || 'Revision v' + nextVer
        });
      }
    } else {
      const { data: inserted, error: insertError } = await window.sb
        .from('theses')
        .insert({
          owner_id: currentUser.id,
          supervisor_id: supervisorId,
          title: title,
          abstract: abstract,
          program: program,
          year: year,
          keywords: keywords,
          status: targetStatus,
          file_path: uploadedPath
        })
        .select()
        .single();

      if (insertError) {
        setUploadFeedback('error', 'Could not save thesis: ' + insertError.message);
        setUploadBusy(false);
        return;
      }

      if (uploadedPath && inserted) {
        await window.sb.from('thesis_versions').insert({
          thesis_id: inserted.id,
          file_path: uploadedPath,
          version_number: 1,
          uploaded_by: currentUser.id,
          note: versionNote || 'Initial upload'
        });
      }
    }

    setUploadBusy(false);
    const msg = targetStatus === 'draft'
      ? 'Thesis saved as draft.'
      : 'Thesis submitted for supervisor review.';
    resetUploadForm();
    setUploadFeedback('success', msg);
    await loadTheses();

    setTimeout(function () {
      setUploadFeedback(null, '');
      if (activatePanel) activatePanel('mytheses');
    }, 1200);
  }

  async function quickSubmitDraft(thesisId) {
    const { error } = await window.sb
      .from('theses')
      .update({ status: 'submitted', updated_at: new Date().toISOString() })
      .eq('id', thesisId);

    if (error) {
      window.TVUtils.showToast('Submission failed: ' + error.message, 'error');
      return;
    }

    window.TVUtils.showToast('Thesis submitted for review.', 'success');
    await loadTheses();
  }

  function showReqAlert(type, message) {
    const box = document.getElementById('sup-req-alert');
    if (!box) return;
    box.className = 'alert ' + (type === 'success' ? 'alert-success' : 'alert-error');
    box.textContent = message;
    box.classList.remove('hidden');
  }

  function getLocalRequestsKey() {
    return 'sup_requests_' + currentUser.id;
  }

  function readLocalRequests() {
    try {
      const raw = localStorage.getItem(getLocalRequestsKey());
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function writeLocalRequests(list) {
    localStorage.setItem(getLocalRequestsKey(), JSON.stringify(list));
  }

  async function loadSupervisorRequestsPanel() {
    const statusBox = document.getElementById('current-supervisor-status');
    const assignedThesis = studentTheses.find(function (t) { return t.supervisor_id; });

    if (statusBox) {
      if (assignedThesis) {
        const { data: sup } = await window.sb
          .from('profiles')
          .select('name')
          .eq('id', assignedThesis.supervisor_id)
          .single();

        statusBox.innerHTML =
          '<strong>Assigned Supervisor:</strong> ' + window.TVUtils.escapeHtml(sup?.name || 'Assigned') +
          '<div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.2rem;">Thesis: ' +
          window.TVUtils.escapeHtml(assignedThesis.title) + '</div>';
      } else {
        statusBox.textContent = 'No supervisor assigned yet. Use the form below to send a request.';
      }
    }

    let dbRequests = [];
    const { data, error } = await window.sb
      .from('supervisor_requests')
      .select('*, supervisor:profiles!supervisor_requests_supervisor_id_fkey(name)')
      .eq('student_id', currentUser.id)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      dbRequests = data.map(function (r) {
        return {
          id: r.id,
          source: 'db',
          supervisor_name: r.supervisor?.name || 'Supervisor',
          thesis_title: r.thesis_title || 'Not specified',
          message: r.message || '',
          status: r.status || 'pending',
          date: window.TVUtils.formatDate(r.created_at)
        };
      });
    }

    const localRequests = readLocalRequests().map(function (r, idx) {
      return {
        localIndex: idx,
        source: 'local',
        supervisor_name: r.supervisor_name || 'Supervisor',
        thesis_title: r.thesis_title || 'Not specified',
        message: r.message || '',
        status: r.status || 'pending',
        date: r.sent_at || '-'
      };
    });

    const combined = dbRequests.concat(localRequests);
    const listEl = document.getElementById('sent-requests-list');
    if (!listEl) return;

    if (!combined.length) {
      listEl.innerHTML = '<div class="empty-state">No supervision requests sent yet.</div>';
      return;
    }

    const esc = window.TVUtils.escapeHtml;
    listEl.innerHTML = combined.map(function (req) {
      return (
        '<div class="version-item">' +
          '<div style="min-width: 0; flex: 1;">' +
            '<div style="font-weight: 600; font-size: 0.9rem;">' + esc(req.supervisor_name) + '</div>' +
            '<div style="font-size: 0.8rem; color: var(--text-muted);">Thesis: ' + esc(req.thesis_title) + ' &middot; ' + esc(req.date) + '</div>' +
            '<div style="font-size: 0.84rem; color: var(--text-secondary); margin-top: 0.3rem;">' + esc(req.message) + '</div>' +
          '</div>' +
          '<div style="display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0;">' +
            window.TVUtils.renderStatusBadge(req.status) +
            (req.source === 'local'
              ? '<button type="button" class="btn btn-danger btn-sm" data-action="remove-local-req" data-index="' + req.localIndex + '">Remove</button>'
              : '') +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  async function handleSupervisorRequestSubmit(event) {
    event.preventDefault();
    const supSelect = document.getElementById('req-supervisor-select');
    const supId = supSelect.value;
    const title = document.getElementById('req-thesis-title').value.trim();
    const message = document.getElementById('req-message').value.trim();

    if (!supId || !message) {
      showReqAlert('error', 'Please select a supervisor and write a message.');
      return;
    }

    const supName = supSelect.options[supSelect.selectedIndex]?.text || 'Supervisor';
    const sendBtn = document.getElementById('send-req-btn');
    sendBtn.disabled = true;

    const { error } = await window.sb.from('supervisor_requests').insert({
      student_id: currentUser.id,
      supervisor_id: supId,
      thesis_title: title || 'Not specified',
      message: message,
      status: 'pending'
    });

    if (error) {
      const localList = readLocalRequests();
      localList.unshift({
        id: Date.now(),
        supervisor_id: supId,
        supervisor_name: supName,
        thesis_title: title || 'Not specified',
        message: message,
        status: 'pending',
        sent_at: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
      });
      writeLocalRequests(localList);
    }

    sendBtn.disabled = false;
    document.getElementById('sup-request-form').reset();
    showReqAlert('success', 'Request sent to ' + supName + '.');
    await loadSupervisorRequestsPanel();
  }

  function bindEvents() {
    document.getElementById('dash-upload-btn')?.addEventListener('click', function () {
      resetUploadForm();
      activatePanel('upload');
    });
    document.getElementById('mytheses-new-btn')?.addEventListener('click', function () {
      resetUploadForm();
      activatePanel('upload');
    });
    document.getElementById('versions-upload-btn')?.addEventListener('click', function () {
      resetUploadForm();
      activatePanel('upload');
    });
    document.getElementById('view-all-theses-btn')?.addEventListener('click', function () {
      activatePanel('mytheses');
    });
    document.getElementById('upload-back-btn')?.addEventListener('click', function () {
      resetUploadForm();
      activatePanel('dashboard');
    });
    document.getElementById('cancel-upload-btn')?.addEventListener('click', function () {
      resetUploadForm();
      activatePanel('dashboard');
    });
    document.getElementById('cancel-revise-btn')?.addEventListener('click', resetUploadForm);

    const dropzone = document.getElementById('file-dropzone');
    const fileInput = document.getElementById('thesis-pdf-input');
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', function () { fileInput.click(); });
      dropzone.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fileInput.click();
        }
      });
      fileInput.addEventListener('change', function () { handleFileSelection(fileInput); });
    }

    document.getElementById('save-draft-btn')?.addEventListener('click', function () {
      saveThesis('draft');
    });
    document.getElementById('submit-review-btn')?.addEventListener('click', function () {
      saveThesis('submitted');
    });

    document.getElementById('sup-request-form')?.addEventListener('submit', handleSupervisorRequestSubmit);

    document.querySelector('.main-content')?.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'view-pdf') {
        const thesis = studentTheses.find(function (t) { return t.id === btn.dataset.id; });
        if (thesis?.file_path) openPdfByPath(thesis.file_path, thesis.title);
      } else if (action === 'view-pdf-path') {
        openPdfByPath(btn.dataset.path, btn.dataset.title || 'Thesis PDF');
      } else if (action === 'submit-draft') {
        quickSubmitDraft(btn.dataset.id);
      } else if (action === 'revise-thesis') {
        startRevision(btn.dataset.id);
      } else if (action === 'remove-local-req') {
        const idx = parseInt(btn.dataset.index, 10);
        const list = readLocalRequests();
        if (!Number.isNaN(idx)) {
          list.splice(idx, 1);
          writeLocalRequests(list);
          loadSupervisorRequestsPanel();
        }
      }
    });
  }

  async function initStudentDashboard() {
    window.TVUtils.initSidebarDrawer();
    activatePanel = window.TVUtils.initPanelNav(function (panelName) {
      if (panelName === 'supervisor-req') {
        loadSupervisorRequestsPanel();
      }
    });

    const auth = await window.TVAuth.requireAuth(['student']);
    if (!auth) return;

    currentUser = auth.user;
    const firstName = auth.name.split(/\s+/)[0] || 'Student';
    document.getElementById('welcome-heading').textContent = 'Welcome, ' + firstName;
    document.getElementById('thesis-year').value = new Date().getFullYear();

    bindEvents();
    await loadSupervisors();
    await loadTheses();
  }

  document.addEventListener('DOMContentLoaded', initStudentDashboard);
})();
