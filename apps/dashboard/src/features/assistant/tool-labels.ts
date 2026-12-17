/** Plain words for what the assistant is doing while a tool runs. Unknown tools get a neutral label. */
const LABELS: Record<string, string> = {
  list_projects: 'Checking the project',
  get_overview: 'Reading the overview',
  search_sessions: 'Searching sessions',
  get_session: 'Opening a session',
  get_session_timeline: 'Reading a session timeline',
  get_session_story: 'Watching a session',
  get_page_text_at: 'Reading what the visitor saw',
  list_issues: 'Checking errors',
  get_issue: 'Opening an error',
  list_issue_occurrences: 'Looking at error occurrences',
  list_failed_requests: 'Checking failed requests',
  search_logs: 'Searching logs',
  get_trace: 'Following a trace',
  find_users: 'Looking up people',
  get_user: 'Opening a person',
  get_routes_report: 'Reading the routes report',
  get_heatmap_summary: 'Reading heatmaps',
};

export function toolLabel(name: string | undefined): string {
  return (name && LABELS[name]) || 'Looking at your data';
}

/** Short past-tense list for a finished reply: "Checked errors, Watched a session (2)". */
export function toolSummary(tools: { name: string }[]): string {
  const counts = new Map<string, number>();
  for (const t of tools) {
    const label = toolLabel(t.name);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, n]) => (n > 1 ? `${label} (${n})` : label)).join(' · ');
}
