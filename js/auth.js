// Session authentication and role-based access guard

(function () {
  const ROLE_DASHBOARDS = {
    student: 'dashboard_student.html',
    supervisor: 'dashboard_supervisor.html',
    admin: 'dashboard_admin.html',
    evaluator: 'dashboard_evaluator.html'
  };

  function getDashboardUrl(role) {
    return ROLE_DASHBOARDS[role] || 'dashboard_student.html';
  }

  async function resolveUserContext(user) {
    let { data: profile } = await window.sb
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    const role = profile?.role || user.user_metadata?.role || 'student';
    const name = profile?.name || user.user_metadata?.name || 'User';

    if (!profile) {
      const { data: upserted } = await window.sb
        .from('profiles')
        .upsert({
          id: user.id,
          name: name,
          role: role,
          roll_number: user.user_metadata?.roll_number || ''
        })
        .select('*')
        .single();
      if (upserted) profile = upserted;
    }

    return { profile: profile || null, role: role, name: name };
  }

  async function requireAuth(allowedRoles) {
    const { data, error } = await window.sb.auth.getSession();
    if (error || !data?.session) {
      window.location.href = 'login.html';
      return null;
    }

    const session = data.session;
    const user = session.user;
    const ctx = await resolveUserContext(user);

    if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(ctx.role)) {
      window.location.href = 'login.html?notice=unauthorized';
      return null;
    }

    const nameEl = document.getElementById('user-name');
    const avatarEl = document.getElementById('user-avatar');
    const roleEl = document.getElementById('user-role');
    const logoutBtn = document.getElementById('logout-btn');

    if (nameEl) nameEl.textContent = ctx.name;
    if (avatarEl) avatarEl.textContent = window.TVUtils.getInitials(ctx.name);
    if (roleEl) {
      const label = ctx.role.charAt(0).toUpperCase() + ctx.role.slice(1);
      roleEl.textContent = label + ' - IUB CS';
    }

    if (logoutBtn) {
      logoutBtn.addEventListener('click', signOut);
    }

    return {
      session: session,
      user: user,
      profile: ctx.profile,
      role: ctx.role,
      name: ctx.name
    };
  }

  async function signOut() {
    await window.sb.auth.signOut();
    window.location.href = 'login.html';
  }

  window.TVAuth = {
    ROLE_DASHBOARDS: ROLE_DASHBOARDS,
    getDashboardUrl: getDashboardUrl,
    resolveUserContext: resolveUserContext,
    requireAuth: requireAuth,
    signOut: signOut
  };
})();
