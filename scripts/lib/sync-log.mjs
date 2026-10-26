// 동기화 실행 기록 (관리자 화면 '동기화 상태'용). 기록이 실패해도 동기화 자체는 멈추지 않는다.

export async function logSyncRun(supabase, { source, startedAt, upserted, status, error, note }) {
  const { error: logError } = await supabase.rpc("log_sync_run", {
    p_token: process.env.SYNC_TOKEN,
    p_source: source,
    p_started_at: startedAt,
    p_upserted: upserted,
    p_status: status,
    p_error: error ? String(error.message ?? error).slice(0, 2000) : null,
    p_note: note ?? null,
  });
  if (logError) console.warn(`  (실행 기록을 남기지 못함: ${logError.message})`);
}
