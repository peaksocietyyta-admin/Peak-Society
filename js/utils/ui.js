// ============================================================
// js/utils/ui.js
// Shared UI utilities - toasts, loaders, modals, animations
// ============================================================

const UI = (() => {

  // ---- Toast Notifications ----

  let toastContainer = null;

  function initToasts() {
    if (toastContainer) return;
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    toastContainer.className = 'fixed top-6 right-6 z-[9999] flex flex-col gap-3 pointer-events-none';
    document.body.appendChild(toastContainer);
  }

  function toast(message, type = 'info', duration = 4000) {
    initToasts();

    const colors = {
      success: 'border-white/30 text-white',
      error: 'border-red-500/50 text-red-300',
      info: 'border-white/20 text-white/80',
      warning: 'border-yellow-500/50 text-yellow-300'
    };

    const icons = {
      success: `<svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>`,
      error: `<svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>`,
      info: `<svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
      warning: `<svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`
    };

    const el = document.createElement('div');
    el.className = `pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg border bg-black/90 backdrop-blur-xl text-sm max-w-xs shadow-2xl transition-all duration-300 opacity-0 translate-x-4 ${colors[type]}`;
    el.innerHTML = `${icons[type]}<span>${message}</span>`;

    toastContainer.appendChild(el);

    requestAnimationFrame(() => {
      el.classList.remove('opacity-0', 'translate-x-4');
    });

    setTimeout(() => {
      el.classList.add('opacity-0', 'translate-x-4');
      setTimeout(() => el.remove(), 300);
    }, duration);
  }

  // ---- Loading States ----

  function setLoading(button, isLoading, originalText = null) {
    if (!button) return;
    if (isLoading) {
      button.disabled = true;
      button.dataset.originalText = button.textContent;
      button.innerHTML = `<span class="inline-flex items-center gap-2"><svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>${originalText || 'Loading...'}</span>`;
    } else {
      button.disabled = false;
      button.textContent = originalText || button.dataset.originalText || 'Submit';
    }
  }

  // ---- Page Loader ----

  function showPageLoader() {
    const loader = document.getElementById('page-loader');
    if (loader) loader.classList.remove('hidden');
  }

  function hidePageLoader() {
    const loader = document.getElementById('page-loader');
    if (loader) {
      loader.classList.add('opacity-0');
      setTimeout(() => loader.classList.add('hidden'), 400);
    }
  }

  // ---- Error Display ----

  function showFieldError(fieldId, message) {
    const field = document.getElementById(fieldId);
    if (!field) return;

    let errEl = document.getElementById(`${fieldId}-error`);
    if (!errEl) {
      errEl = document.createElement('p');
      errEl.id = `${fieldId}-error`;
      errEl.className = 'text-red-400 text-xs mt-1';
      field.parentNode.appendChild(errEl);
    }
    errEl.textContent = message;
    field.classList.add('border-red-500/50');
  }

  function clearFieldErrors() {
    document.querySelectorAll('[id$="-error"]').forEach(el => el.remove());
    document.querySelectorAll('.border-red-500\\/50').forEach(el => {
      el.classList.remove('border-red-500/50');
    });
  }

  // ---- Modal ----

  function showModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('hidden');
    requestAnimationFrame(() => {
      modal.classList.add('opacity-100');
      modal.querySelector('.modal-panel')?.classList.add('scale-100', 'opacity-100');
    });
  }

  function hideModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('opacity-100');
    modal.querySelector('.modal-panel')?.classList.remove('scale-100', 'opacity-100');
    setTimeout(() => modal.classList.add('hidden'), 200);
  }

  // ---- Utility ----

  function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
      toast('Copied to clipboard!', 'success', 2000);
    });
  }

  function formatDate(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric'
    });
  }

  function timeAgo(isoString) {
    if (!isoString) return '';
    const diff = Date.now() - new Date(isoString).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  }

  // ---- Confirm Modal ----

  let confirmModal = null;

  function initConfirmModal() {
    if (confirmModal) return;
    
    confirmModal = document.createElement('div');
    confirmModal.id = 'ui-confirm-modal';
    confirmModal.className = 'fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm opacity-0 pointer-events-none transition-opacity duration-200';
    
    confirmModal.innerHTML = `
      <div class="bg-[#0a0a0a] border border-white/10 rounded-xl p-6 max-w-sm w-full shadow-2xl transform scale-95 transition-transform duration-200" id="ui-confirm-panel">
        <h3 class="text-lg font-medium text-white mb-2" style="font-family: var(--font-display); letter-spacing: 0.05em; font-size: 1.5rem;">Confirm Action</h3>
        <p id="ui-confirm-message" class="text-white/60 text-sm mb-6"></p>
        <div class="flex gap-3 justify-end">
          <button id="ui-confirm-cancel" class="px-4 py-2 text-xs font-mono uppercase tracking-wider text-white/50 hover:text-white border border-white/10 hover:border-white/30 rounded-lg transition-colors bg-transparent">Cancel</button>
          <button id="ui-confirm-ok" class="px-4 py-2 text-xs font-mono uppercase tracking-wider text-black bg-white rounded-lg hover:opacity-90 transition-opacity">Confirm</button>
        </div>
      </div>
    `;
    document.body.appendChild(confirmModal);
  }

  function confirm(message, onConfirm) {
    initConfirmModal();
    
    const panel = document.getElementById('ui-confirm-panel');
    const msgEl = document.getElementById('ui-confirm-message');
    const cancelBtn = document.getElementById('ui-confirm-cancel');
    const okBtn = document.getElementById('ui-confirm-ok');
    
    msgEl.textContent = message;
    
    const close = () => {
      confirmModal.classList.remove('opacity-100');
      confirmModal.classList.add('pointer-events-none');
      panel.classList.remove('scale-100');
      
      cancelBtn.onclick = null;
      okBtn.onclick = null;
    };
    
    cancelBtn.onclick = close;
    
    okBtn.onclick = () => {
      close();
      if (onConfirm) onConfirm();
    };
    
    confirmModal.classList.remove('pointer-events-none');
    requestAnimationFrame(() => {
      confirmModal.classList.add('opacity-100');
      panel.classList.add('scale-100');
    });
  }

  return {
    toast,
    setLoading,
    showPageLoader,
    hidePageLoader,
    showFieldError,
    clearFieldErrors,
    showModal,
    hideModal,
    copyToClipboard,
    formatDate,
    timeAgo,
    confirm
  };
})();

window.UI = UI;
