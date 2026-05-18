// ============================================================
// js/admin/admin.js
// Admin panel logic - beta codes, videos, site settings, users
// ============================================================

const Admin = (() => {

  // ---- Site Settings ----

  async function getSiteMode() {
    const { data, error } = await db
      .from('site_settings')
      .select('value')
      .eq('key', 'mode')
      .single();
    if (error) return 'beta';
    return data.value;
  }

  async function setSiteMode(mode) {
    if (!['beta', 'public'].includes(mode)) return { error: 'Invalid mode.' };
    return await updateSetting('mode', mode);
  }

  async function getAllSettings() {
    const { data, error } = await db
      .from('site_settings')
      .select('key, value');
    if (error) return {};
    
    // Convert array of objects [{key: 'x', value: 'y'}] to { x: 'y' }
    const settingsMap = {};
    for (const row of data) {
      settingsMap[row.key] = row.value;
    }
    return settingsMap;
  }

  async function updateSetting(key, value) {
    const { error } = await db
      .from('site_settings')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) return { error: error.message };
    return { success: true };
  }

  // ---- Beta Codes ----

  async function getBetaCodes() {
    const { data, error } = await db.rpc('get_admin_beta_codes');
    if (error) {
      console.error("Error fetching beta codes:", error);
      return [];
    }
    return data;
  }

  async function generateBetaCodes(count = 1, label = null) {
    const { data, error } = await db.rpc('generate_beta_codes', {
      p_count: count,
      p_label: label
    });
    if (error) return { error: error.message };
    return { success: true, codes: data };
  }

  async function deleteBetaCode(codeId) {
    const { error } = await db
      .from('beta_codes')
      .delete()
      .eq('code', codeId);
    if (error) return { error: error.message };
    return { success: true };
  }

  async function clearUnusedCodes() {
    // Using a native delete with an explicit filter to avoid PostgREST "DELETE requires a WHERE clause" error
    const { error } = await db.from('beta_codes').delete().is('used_by', null);
    if (error) return { error: error.message };
    return { success: true };
  }

  // ---- Users ----

  async function getUsers() {
    const { data, error } = await db.rpc('get_all_profiles');
    if (error) return [];
    return data;
  }

  async function toggleUserActive(userId, isActive) {
    const { error } = await db.rpc('toggle_user_active', { p_user_id: userId, p_is_active: isActive });
    if (error) return { error: error.message };
    return { success: true };
  }

  async function setUserRole(userId, role) {
    const { error } = await db.rpc('set_user_role', { p_user_id: userId, p_role: role });
    if (error) return { error: error.message };
    return { success: true };
  }

  // ---- Levels ----

  async function getLevels() {
    const { data, error } = await db
      .from('levels')
      .select('*')
      .order('order_index');
    if (error) return [];
    return data;
  }

  // ---- Video Guides ----

  async function getVideos() {
    const { data, error } = await db
      .from('video_guides')
      .select(`
        *,
        levels (slug, title)
      `)
      .order('step_number');
    if (error) return [];
    return data;
  }

  async function addVideo(videoData) {
    const { data, error } = await db
      .from('video_guides')
      .insert(videoData)
      .select()
      .single();
    if (error) return { error: error.message };
    return { success: true, data };
  }

  async function updateVideo(videoId, updates) {
    const { error } = await db
      .from('video_guides')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', videoId);
    if (error) return { error: error.message };
    return { success: true };
  }

  async function deleteVideo(videoId) {
    const { error } = await db
      .from('video_guides')
      .delete()
      .eq('id', videoId);
    if (error) return { error: error.message };
    return { success: true };
  }

  async function toggleVideoPublished(videoId, isPublished) {
    const { error } = await db
      .from('video_guides')
      .update({ is_published: isPublished, updated_at: new Date().toISOString() })
      .eq('id', videoId);
    if (error) return { error: error.message };
    return { success: true };
  }

  async function uploadThumbnail(file) {
    const fileExt = file.name.split('.').pop();
    const fileName = `${Math.random().toString(36).substring(2, 15)}.${fileExt}`;
    const filePath = `${fileName}`;

    const { error: uploadError } = await db.storage
      .from('thumbnails')
      .upload(filePath, file, { upsert: true });

    if (uploadError) return { error: uploadError.message };

    const { data } = db.storage
      .from('thumbnails')
      .getPublicUrl(filePath);

    return { success: true, url: data.publicUrl };
  }

  // ---- Stats & Analytics ----

  async function getVideoAnalytics() {
    const { data, error } = await db.rpc('get_video_analytics');
    if (error) {
      console.error("Analytics Error:", error);
      return [];
    }
    return data;
  }

  async function getDashboardStats() {
    const [profilesData, codesData, videos, analyticsData] = await Promise.all([
      db.rpc('get_all_profiles'),
      db.rpc('get_admin_beta_codes'),
      db.from('video_guides').select('*', { count: 'exact', head: true }),
      db.rpc('get_video_analytics')
    ]);

    const usersList = profilesData.data || [];
    const codesList = codesData.data || [];
    const analyticsList = analyticsData.data || [];
    
    const totalCompletions = analyticsList.reduce((sum, v) => sum + (v.completions_count || 0), 0);

    return {
      totalUsers: usersList.length,
      totalVideos: videos.count || 0,
      codesUsed: codesList.filter(c => c.used_by).length,
      totalCodes: codesList.length,
      totalCompletions: totalCompletions
    };
  }

  async function resetAllProgress() {
    // Using a native delete with a dummy NOT NULL filter to bypass 'DELETE requires a WHERE clause' pg-safeupdate restriction
    const { error } = await db.from('user_progress').delete().not('user_id', 'is', null);
    if (error) return { error: error.message };
    return { success: true };
  }

  return {
    getSiteMode,
    setSiteMode,
    getAllSettings,
    updateSetting,
    getBetaCodes,
    generateBetaCodes,
    deleteBetaCode,
    clearUnusedCodes,
    getUsers,
    toggleUserActive,
    setUserRole,
    getLevels,
    getVideos,
    addVideo,
    updateVideo,
    deleteVideo,
    toggleVideoPublished,
    uploadThumbnail,
    getDashboardStats,
    getVideoAnalytics,
    resetAllProgress
  };
})();

window.Admin = Admin;
