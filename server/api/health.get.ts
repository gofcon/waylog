export default defineEventHandler(() => {
  return {
    status: 'ok',
    app: 'waylog',
    timestamp: new Date().toISOString()
  };
});
