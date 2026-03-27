import express from 'express';
import db from '../db.js';

const router = express.Router();

// Get User Profile
router.get('/profile', async (req, res, next) => {
  try {
    // Rely on existing req.user injected by auth middleware
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const stmt = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?');
    let profile = stmt.get(user.id);
    
    if (!profile) {
      // Return default profile
      profile = {
        user_id: user.id,
        nickname: user.email.split('@')[0],
        avatar_url: '',
        bio: 'No bio provided',
        preferences: '{}'
      };
    } else {
      // Parse JSON preferences
      try {
        profile.preferences = JSON.parse(profile.preferences || '{}');
      } catch(e) {
        profile.preferences = {};
      }
    }

    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

// Update User Profile
router.put('/profile', async (req, res, next) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { nickname, avatar_url, bio, preferences } = req.body;
    
    const stmt = db.prepare(`
      INSERT INTO user_profiles (user_id, nickname, avatar_url, bio, preferences, updated_at)
      VALUES (@user_id, @nickname, @avatar_url, @bio, @preferences, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        nickname=excluded.nickname,
        avatar_url=excluded.avatar_url,
        bio=excluded.bio,
        preferences=excluded.preferences,
        updated_at=CURRENT_TIMESTAMP
    `);

    stmt.run({
      user_id: user.id,
      nickname: nickname || user.email.split('@')[0],
      avatar_url: avatar_url || '',
      bio: bio || '',
      preferences: JSON.stringify(preferences || {})
    });

    res.json({ success: true, message: 'Profile updated' });
  } catch (err) {
    next(err);
  }
});

export default router;
