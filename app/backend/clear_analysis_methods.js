import db from './db.js';

try {
  db.prepare("DELETE FROM analysis_methods").run();
  console.log("Successfully cleared analysis_methods table.");
} catch (error) {
  console.error("Error clearing analysis_methods table:", error);
} finally {
  db.close();
}
