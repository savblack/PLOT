export const retryCopyWriter = ({ runWriter, missingCopy, warn = console.warn }) => {
  let lastError = null;
  let attempts = 0;
  for (; attempts < 3; attempts += 1) {
    try {
      runWriter();
      lastError = null;
    } catch (error) {
      lastError = error;
      warn(`::warning::Copy writer attempt ${attempts + 1} failed: ${error.message}`);
    }
    const missing = missingCopy();
    if (!missing.length) return { attempts: attempts + 1, missingCount: 0, failed: false };
  }
  return { attempts, missingCount: missingCopy().length, failed: true, lastError };
};
