// Login and registration page behavior

(function () {
  let selectedRole = 'student';

  function showError(message) {
    const errBox = document.getElementById('auth-error');
    const sucBox = document.getElementById('auth-success');
    if (sucBox) sucBox.classList.add('hidden');
    if (errBox) {
      errBox.textContent = message;
      errBox.classList.remove('hidden');
    }
  }

  function showSuccess(message) {
    const errBox = document.getElementById('auth-error');
    const sucBox = document.getElementById('auth-success');
    if (errBox) errBox.classList.add('hidden');
    if (sucBox) {
      sucBox.textContent = message;
      sucBox.classList.remove('hidden');
    }
  }

  function clearMessages() {
    const errBox = document.getElementById('auth-error');
    const sucBox = document.getElementById('auth-success');
    if (errBox) errBox.classList.add('hidden');
    if (sucBox) sucBox.classList.add('hidden');
  }

  function switchAuthTab(tabName) {
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    document.querySelectorAll('.auth-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.authTab === tabName);
    });

    if (loginForm) loginForm.classList.toggle('hidden', tabName !== 'login');
    if (registerForm) registerForm.classList.toggle('hidden', tabName !== 'register');
    clearMessages();
  }

  function setRole(role) {
    selectedRole = role;
    document.querySelectorAll('.role-option').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.role === role);
    });
    const rollGroup = document.getElementById('roll-group');
    if (rollGroup) {
      rollGroup.classList.toggle('hidden', role !== 'student');
    }
  }

  async function redirectToDashboard(user) {
    const ctx = await window.TVAuth.resolveUserContext(user);
    window.location.href = window.TVAuth.getDashboardUrl(ctx.role);
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();
    clearMessages();

    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const submitBtn = document.getElementById('login-submit-btn');

    if (!email || !password) {
      showError('Please enter your email address and password.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    const { data, error } = await window.sb.auth.signInWithPassword({
      email: email,
      password: password
    });

    if (error) {
      showError(error.message);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
      return;
    }

    await redirectToDashboard(data.user);
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();
    clearMessages();

    const name = document.getElementById('reg-name').value.trim();
    const rollNumber = document.getElementById('reg-roll').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const submitBtn = document.getElementById('register-submit-btn');

    if (!name || !email || !password) {
      showError('Please fill in all required fields.');
      return;
    }

    if (password.length < 6) {
      showError('Password must be at least 6 characters long.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account...';

    const { error } = await window.sb.auth.signUp({
      email: email,
      password: password,
      options: {
        data: {
          name: name,
          role: selectedRole,
          roll_number: selectedRole === 'student' ? rollNumber : ''
        }
      }
    });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Create Account';

    if (error) {
      showError(error.message);
      return;
    }

    showSuccess('Account created successfully. You may now sign in.');
    document.getElementById('register-form').reset();
    setRole('student');
  }

  async function initLoginPage() {
    document.querySelectorAll('.auth-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchAuthTab(btn.dataset.authTab);
      });
    });

    document.querySelectorAll('.role-option').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setRole(btn.dataset.role);
      });
    });

    document.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const input = document.getElementById(btn.dataset.togglePassword);
        if (!input) return;
        const isHidden = input.type === 'password';
        input.type = isHidden ? 'text' : 'password';
        btn.textContent = isHidden ? 'Hide' : 'Show';
      });
    });

    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    if (loginForm) loginForm.addEventListener('submit', handleLoginSubmit);
    if (registerForm) registerForm.addEventListener('submit', handleRegisterSubmit);

    const params = new URLSearchParams(window.location.search);
    const notice = params.get('notice');

    const { data } = await window.sb.auth.getSession();
    const session = data?.session;

    if (notice === 'unauthorized') {
      const noticeBox = document.getElementById('session-notice');
      const noticeText = document.getElementById('session-notice-text');
      const backBtn = document.getElementById('go-own-dashboard-btn');
      const signOutBtn = document.getElementById('signout-notice-btn');

      if (noticeBox && noticeText) {
        noticeText.textContent = 'You do not have permission to access that dashboard. Sign in with an authorized account or return to your own dashboard.';
        noticeBox.classList.remove('hidden');
      }

      if (session && backBtn) {
        const ctx = await window.TVAuth.resolveUserContext(session.user);
        backBtn.addEventListener('click', function () {
          window.location.href = window.TVAuth.getDashboardUrl(ctx.role);
        });
      } else if (backBtn) {
        backBtn.classList.add('hidden');
      }

      if (signOutBtn) {
        if (session) {
          signOutBtn.addEventListener('click', function () {
            window.TVAuth.signOut();
          });
        } else {
          signOutBtn.classList.add('hidden');
        }
      }
      return;
    }

    if (session?.user) {
      await redirectToDashboard(session.user);
    }
  }

  document.addEventListener('DOMContentLoaded', initLoginPage);
})();
