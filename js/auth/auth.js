// ============================================================
// js/auth/auth.js
// Core authentication logic - signup, login, session, beta code
// ============================================================

const Auth = (() => {

  // ---- Session Management ----

  async function getSession() {
    const { data: { session }, error } = await db.auth.getSession();
    if (error) return null;
    return session;
  }

  async function getUser() {
    const { data: { user }, error } = await db.auth.getUser();
    if (error) return null;
    return user;
  }

  async function getProfile(userId) {
    const { data, error } = await db
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    return { data, error };
  }

  async function getSiteMode() {
    const { data, error } = await db
      .from('site_settings')
      .select('value')
      .eq('key', 'mode')
      .single();
    if (error) return 'beta'; // default to beta for safety
    return data.value; // 'beta' or 'public'
  }

  // ---- Registration ----

  async function register(email, password) {
    // Basic validation
    if (!email || !password) return { error: 'Email and password are required.' };
    if (password.length < 8) return { error: 'Password must be at least 8 characters.' };
    if (!isValidEmail(email)) return { error: 'Please enter a valid email address.' };

    const { data, error } = await db.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/index.html`
      }
    });

    if (error) return { error: friendlyAuthError(error.message) };

    return { data, message: 'Check your email to confirm your account.' };
  }

  // ---- Beta Code Validation ----

  async function validateBetaCode(code, userId) {
    if (!code || !userId) return { error: 'Code and user ID are required.' };

    const { data, error } = await db.rpc('use_beta_code', {
      p_code: code.trim().toUpperCase(),
      p_user_id: userId
    });

    if (error) {
      console.error("RPC Error:", error);
      return { error: `Database error: ${error.message || JSON.stringify(error)}` };
    }
    if (!data.success) return { error: data.error || 'Invalid or already used code.' };

    return { success: true };
  }

  // ---- Login ----

  async function login(email, password) {
    if (!email || !password) return { error: 'Email and password are required.' };

    const { data, error } = await db.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    });

    if (error) return { error: friendlyAuthError(error.message) };

    // Check if email is confirmed
    if (!data.user.email_confirmed_at) {
      await db.auth.signOut();
      return { error: 'Please confirm your email before logging in.' };
    }

    // Fetch profile
    const { data: profile, error: profileError } = await getProfile(data.user.id);
    if (profileError) {
      return { error: `Profile error: ${profileError.message || profileError.details || JSON.stringify(profileError)}` };
    }
    if (!profile) return { error: 'Profile not found. Please contact support.' };
    if (!profile.is_active) {
      await db.auth.signOut();
      return { error: 'Your account has been deactivated.' };
    }

    // Check site mode
    const mode = await getSiteMode();

    if (mode === 'beta') {
      // Beta: user must have a beta code used
      if (!profile.beta_code_used && profile.role !== 'admin') {
        return { 
          needsBetaCode: true, 
          userId: data.user.id,
          message: 'This site is in beta. Enter your exclusive access code.'
        };
      }
    }

    return { success: true, user: data.user, profile };
  }

  // ---- Profile Management ----

  async function updateProfile(userId, updates) {
    const { error } = await db
      .from('profiles')
      .update(updates)
      .eq('id', userId);
    
    if (error) return { error: error.message };
    return { success: true };
  }

  async function uploadAvatar(userId, file) {
    if (!userId || !file) return { error: 'User ID and file are required.' };
    
    // Upload file to avatars bucket (overwrite if exists)
    const filePath = `${userId}/avatar.jpg`;
    const { error: uploadError } = await db.storage
      .from('avatars')
      .upload(filePath, file, { cacheControl: '3600', upsert: true });

    if (uploadError) return { error: friendlyAuthError(uploadError.message) };

    // Get public URL
    const { data } = db.storage.from('avatars').getPublicUrl(filePath);
    
    // Append timestamp to bust cache
    const avatarUrl = `${data.publicUrl}?t=${new Date().getTime()}`;

    // Update profile
    return await updateProfile(userId, { avatar_url: avatarUrl });
  }

  // ---- Password Reset ----

  async function sendPasswordResetEmail(email) {
    if (!email) return { error: 'Email is required.' };
    const { error } = await db.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/pages/reset-password.html`
    });
    if (error) return { error: friendlyAuthError(error.message) };
    return { success: true };
  }

  async function updatePassword(newPassword) {
    if (!newPassword || newPassword.length < 8) return { error: 'Password must be at least 8 characters.' };
    const { error } = await db.auth.updateUser({ password: newPassword });
    if (error) return { error: friendlyAuthError(error.message) };
    return { success: true };
  }

  // ---- Logout ----

  async function logout() {
    await db.auth.signOut();
    window.location.href = '/index.html';
  }

  // ---- Route Guard ----
  // Call on every protected page load

  async function requireAuth() {
    const session = await getSession();
    if (!session) {
      window.location.href = '/index.html';
      return null;
    }

    const { data: profile, error: profileError } = await getProfile(session.user.id);
    if (profileError || !profile || !profile.is_active) {
      await db.auth.signOut();
      window.location.href = '/index.html';
      return null;
    }

    // Check site mode
    const mode = await getSiteMode();
    if (mode === 'beta' && !profile.beta_code_used && profile.role !== 'admin') {
      // Has session but no beta code - send back to index to enter code
      window.location.href = '/index.html';
      return null;
    }

    return { session, profile };
  }

  // Admin guard
  async function requireAdmin() {
    const auth = await requireAuth();
    if (!auth) return null;

    if (auth.profile.role !== 'admin') {
      window.location.href = '/pages/roadmap.html';
      return null;
    }

    return auth;
  }

  // ---- Helpers ----

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function friendlyAuthError(message) {
    if (!message) return 'An unexpected error occurred.';
    const m = message.toLowerCase();
    if (m.includes('invalid login credentials')) return 'Incorrect email or password.';
    if (m.includes('email not confirmed')) return 'Please confirm your email first.';
    if (m.includes('user already registered')) return 'This email is already registered.';
    if (m.includes('password')) return 'Password is too weak.';
    if (m.includes('rate limit')) return 'Too many attempts. Please wait a moment.';
    return message;
  }

  // Public API
  return {
    getSession,
    getUser,
    getProfile,
    getSiteMode,
    register,
    login,
    logout,
    validateBetaCode,
    requireAuth,
    requireAdmin,
    updateProfile,
    uploadAvatar,
    sendPasswordResetEmail,
    updatePassword
  };
})();

window.Auth = Auth;
