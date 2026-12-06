// Shared DOM, formatting, modal, and navigation utilities

(function () {
  let toastTimer = null;

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(isoString) {
    if (!isoString) return '-';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return String(isoString);
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  function getInitials(name) {
    const clean = (name || '').trim();
    if (!clean) return 'U';
    return clean
      .split(/\s+/)
      .map(function (part) { return part.charAt(0); })
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  function statusLabel(status) {
    const labels = {
      draft: 'Draft',
      submitted: 'Submitted',
      review: 'Changes Requested',
      approved: 'Approved',
      rejected: 'Rejected',
      published: 'Published',
      passed: 'Passed',
      failed: 'Failed',
      pending: 'Pending',
      accepted: 'Accepted'
    };
    return labels[status] || status || 'Unknown';
  }

  function renderStatusBadge(status) {
    const safeStatus = escapeHtml(status || 'draft');
    const label = escapeHtml(statusLabel(status));
    return '<span class="badge badge-' + safeStatus + '">' + label + '</span>';
  }

  function showToast(message, type) {
    const el = document.getElementById('toast');
    if (!el) return;

    el.textContent = message;
    el.className = 'toast show';
    if (type === 'error') el.classList.add('toast-error');
    if (type === 'success') el.classList.add('toast-success');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 3200);
  }

  function openPdfModal(signedUrl, title) {
    const modal = document.getElementById('pdf-modal');
    const titleEl = document.getElementById('pdf-modal-title');
    const frameEl = document.getElementById('pdf-frame');
    if (!modal || !frameEl) return;

    if (titleEl) titleEl.textContent = title || 'Thesis PDF Viewer';
    frameEl.src = signedUrl;
    modal.classList.add('open');
  }

  function closePdfModal() {
    const modal = document.getElementById('pdf-modal');
    const frameEl = document.getElementById('pdf-frame');
    if (modal) modal.classList.remove('open');
    if (frameEl) frameEl.src = '';
  }

  function openTextModal(title, subtitle, bodyText) {
    const modal = document.getElementById('text-modal');
    const titleEl = document.getElementById('text-modal-title');
    const subEl = document.getElementById('text-modal-subtitle');
    const bodyEl = document.getElementById('text-modal-body');
    if (!modal || !bodyEl) return;

    if (titleEl) titleEl.textContent = title || '';
    if (subEl) subEl.textContent = subtitle || '';
    bodyEl.textContent = bodyText || 'No content available.';
    modal.classList.add('open');
  }

  function closeTextModal() {
    const modal = document.getElementById('text-modal');
    if (modal) modal.classList.remove('open');
  }

  function bindModalCloseHandlers() {
    const pdfModal = document.getElementById('pdf-modal');
    const pdfClose = document.getElementById('pdf-modal-close');
    if (pdfClose) pdfClose.addEventListener('click', closePdfModal);
    if (pdfModal) {
      pdfModal.addEventListener('click', function (e) {
        if (e.target === pdfModal) closePdfModal();
      });
    }

    const textModal = document.getElementById('text-modal');
    const textClose = document.getElementById('text-modal-close');
    if (textClose) textClose.addEventListener('click', closeTextModal);
    if (textModal) {
      textModal.addEventListener('click', function (e) {
        if (e.target === textModal) closeTextModal();
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closePdfModal();
        closeTextModal();
      }
    });
  }

  function initSidebarDrawer() {
    const menuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (!sidebar) return;

    function closeDrawer() {
      sidebar.classList.remove('open');
      if (backdrop) backdrop.classList.remove('open');
    }

    if (menuBtn) {
      menuBtn.addEventListener('click', function () {
        sidebar.classList.toggle('open');
        if (backdrop) backdrop.classList.toggle('open');
      });
    }

    if (backdrop) {
      backdrop.addEventListener('click', closeDrawer);
    }

    sidebar.querySelectorAll('.nav-item').forEach(function (item) {
      item.addEventListener('click', function () {
        if (window.innerWidth <= 900) closeDrawer();
      });
    });
  }

  function initPanelNav(onPanelChange) {
    const navButtons = document.querySelectorAll('.nav-item[data-panel]');
    const panels = document.querySelectorAll('.panel');

    function activatePanel(panelName) {
      panels.forEach(function (panel) {
        panel.classList.toggle('active', panel.id === 'panel-' + panelName);
      });
      navButtons.forEach(function (btn) {
        btn.classList.toggle('active', btn.dataset.panel === panelName);
      });
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (typeof onPanelChange === 'function') {
        onPanelChange(panelName);
      }
    }

    navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activatePanel(btn.dataset.panel);
      });
    });

    return activatePanel;
  }

  document.addEventListener('DOMContentLoaded', bindModalCloseHandlers);

  window.TVUtils = {
    escapeHtml: escapeHtml,
    formatDate: formatDate,
    getInitials: getInitials,
    statusLabel: statusLabel,
    renderStatusBadge: renderStatusBadge,
    showToast: showToast,
    openPdfModal: openPdfModal,
    closePdfModal: closePdfModal,
    openTextModal: openTextModal,
    closeTextModal: closeTextModal,
    initSidebarDrawer: initSidebarDrawer,
    initPanelNav: initPanelNav
  };
})();
