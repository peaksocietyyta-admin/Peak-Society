// ============================================================
// js/roadmap/roadmap.js
// Roadmap data fetching, progress tracking, level unlock logic
// ============================================================

const Roadmap = (() => {

  // Fetch all levels
  async function getLevels() {
    const { data, error } = await db
      .from('levels')
      .select('*')
      .eq('is_published', true)
      .order('order_index');

    if (error) return [];
    return data;
  }

  // Fetch videos for a specific level
  async function getVideosForLevel(levelId) {
    const { data, error } = await db
      .from('video_guides')
      .select('*')
      .eq('level_id', levelId)
      .eq('is_published', true)
      .order('step_number');

    if (error) return [];
    return data;
  }

  // Fetch user's progress for all videos
  async function getUserProgress(userId) {
    const { data, error } = await db
      .from('user_progress')
      .select('*')
      .eq('user_id', userId);

    if (error) return [];
    return data;
  }

  // Mark a video as watched / update watch percent
  async function updateProgress(userId, videoId, levelId, watchPercent = 100) {
    const { data, error } = await db
      .from('user_progress')
      .upsert({
        user_id: userId,
        video_id: videoId,
        level_id: levelId,
        watch_percent: watchPercent,
        completed_at: new Date().toISOString()
      }, { onConflict: 'user_id,video_id' });

    if (error) {
      console.error('Progress update error:', error);
      return { error: error.message };
    }
    return { success: true };
  }

  // Fetch note for a specific video
  async function getNoteForVideo(userId, videoId) {
    const { data, error } = await db
      .from('user_notes')
      .select('content')
      .eq('user_id', userId)
      .eq('video_id', videoId)
      .single();
    
    if (error) return { content: '' };
    return data;
  }

  // Save note for a specific video
  async function saveNoteForVideo(userId, videoId, content) {
    const { data, error } = await db
      .from('user_notes')
      .upsert({
        user_id: userId,
        video_id: videoId,
        content: content,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id,video_id' });

    if (error) {
      console.error('Note save error:', error);
      return { error: error.message };
    }
    return { success: true };
  }

  // Check if a specific level is unlocked for user
  async function isLevelUnlocked(userId, levels, levelIndex) {
    // First level always unlocked
    if (levelIndex === 0) return true;

    // Check ALL previous levels to ensure a cascade
    for (let i = 0; i < levelIndex; i++) {
      const prevLevel = levels[i];
      const { data, error } = await db.rpc('has_completed_level', {
        p_user_id: userId,
        p_level_id: prevLevel.id
      });

      if (error || !data) {
        return false;
      }
    }

    return true;
  }

  // Get full roadmap state for a user
  async function getRoadmapState(userId) {
    const levels = await getLevels();
    const progress = await getUserProgress(userId);

    const progressMap = {};
    progress.forEach(p => {
      progressMap[p.video_id] = p;
    });

    const enrichedLevels = await Promise.all(levels.map(async (level, idx) => {
      const videos = await getVideosForLevel(level.id);
      const unlocked = await isLevelUnlocked(userId, levels, idx);

      const videosWithProgress = videos.map(v => ({
        ...v,
        progress: progressMap[v.id] || null,
        completed: progressMap[v.id]?.watch_percent >= 80
      }));

      const completedCount = videosWithProgress.filter(v => v.completed).length;
      const completionPercent = videos.length > 0
        ? Math.round((completedCount / videos.length) * 100)
        : 0;

      return {
        ...level,
        videos: videosWithProgress,
        unlocked,
        completedCount,
        totalCount: videos.length,
        completionPercent
      };
    }));

    return enrichedLevels;
  }

  // Format video duration
  function formatDuration(seconds) {
    if (!seconds) return '';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // Extract YouTube video ID from URL
  function getYouTubeId(url) {
    if (!url) return null;
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([^&?]+)/);
    return match ? match[1] : null;
  }

  // Get YouTube thumbnail URL
  function getYouTubeThumbnail(url, quality = 'hqdefault') {
    const id = getYouTubeId(url);
    if (!id) return null;
    return `https://img.youtube.com/vi/${id}/${quality}.jpg`;
  }

  return {
    getLevels,
    getVideosForLevel,
    getUserProgress,
    updateProgress,
    getNoteForVideo,
    saveNoteForVideo,
    isLevelUnlocked,
    getRoadmapState,
    formatDuration,
    getYouTubeId,
    getYouTubeThumbnail
  };
})();

window.Roadmap = Roadmap;
