// Every staff tool in one list, so the Admin dashboard is the only way in.

export type AdminCountKey =
  | 'reports'
  | 'disputes'
  | 'appeals'
  | 'safetyAlerts'
  | 'clubs'
  | 'deletionRequests';

export type AdminCounts = Partial<Record<AdminCountKey, number | null>>;

export type AdminTab = 'queues' | 'content';

export interface AdminTool {
  key: string;
  tab: AdminTab;
  title: string;
  description: string;
  icon: string;
  /** Native screen. */
  route?: string;
  /** Tools that only exist on the web dashboard open there instead. */
  webPath?: string;
  countKey?: AdminCountKey;
}

export const ADMIN_TOOLS: AdminTool[] = [
  { key: 'reports', tab: 'queues', title: 'Reports', description: 'Reported posts, comments and accounts.', icon: 'flag', route: '/(admin)/child-safety', countKey: 'reports' },
  { key: 'review', tab: 'queues', title: 'Content review', description: 'Posts held by automatic moderation.', icon: 'eye', route: '/(admin)/moderation' },
  { key: 'disputes', tab: 'queues', title: 'Disputes', description: 'Buyer and seller claims on Payluk escrow orders.', icon: 'inbox', route: '/(admin)/disputes', countKey: 'disputes' },
  { key: 'safety', tab: 'queues', title: 'Safety alerts', description: 'Approve neighbour safety alerts.', icon: 'alert-triangle', route: '/settings/safety', countKey: 'safetyAlerts' },
  { key: 'clubs', tab: 'queues', title: 'Clubs', description: 'New interest clubs waiting for approval.', icon: 'users', route: '/community-review', countKey: 'clubs' },
  { key: 'requests', tab: 'queues', title: 'Deletions', description: 'Account erasure requests and their checks.', icon: 'trash-2', route: '/(admin)/requests', countKey: 'deletionRequests' },
  { key: 'appeals', tab: 'queues', title: 'Appeals', description: 'Booking strike appeals. Opens the web dashboard.', icon: 'life-buoy', webPath: '/admin/appeals', countKey: 'appeals' },
  { key: 'create-alert', tab: 'content', title: 'Publish a safety alert', description: 'Send an official alert to a neighbourhood.', icon: 'send', route: '/(admin)/admin-create-alert' },
  { key: 'questions', tab: 'content', title: 'Daily Questions', description: 'Create, edit, approve and pause neighbourhood questions.', icon: 'message-circle', route: '/(admin)/daily-questions' },
  { key: 'challenges', tab: 'content', title: 'Daily Challenges', description: 'Create challenges, manage rewards and select winners.', icon: 'award', route: '/(admin)/daily-challenges' },
  { key: 'performance', tab: 'content', title: 'Challenge Performance', description: 'Participation, engagement and reward fulfilment.', icon: 'bar-chart-2', route: '/(admin)/challenge-performance' },
  { key: 'calendar', tab: 'content', title: 'Daily Engagement Calendar', description: 'Pick the featured activity for each day. Opens the web dashboard.', icon: 'calendar', webPath: '/admin/daily-engagement' },
  { key: 'campaigns', tab: 'content', title: 'Campaigns', description: 'Small business campaign entries and prizes. Opens the web dashboard.', icon: 'speaker', webPath: '/admin/campaigns/small-businesses' },
];

export function toolsFor(tab: AdminTab, counts: AdminCounts): AdminTool[] {
  const list = ADMIN_TOOLS.filter((t) => t.tab === tab);
  if (tab !== 'queues') return list;
  // Busiest queues first; queues we cannot count keep their place after them.
  const n = (t: AdminTool) => (t.countKey ? counts[t.countKey] ?? -1 : -1);
  return [...list].sort((a, b) => n(b) - n(a));
}

/** Total of the queues we could count; unknown counts are left out rather than guessed. */
export function pendingTotal(counts: AdminCounts): number {
  return Object.values(counts).reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : 0), 0);
}
