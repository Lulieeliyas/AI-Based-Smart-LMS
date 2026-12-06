import {
  NOTIFICATION_CONTENT_TEMPLATES,
  UI_TRANSLATIONS,
  interpolate,
  normalizeLanguage,
} from '../i18n/translations';

/**
 * Resolve the target internal route for a notification.
 */
export function resolveNotificationLink(notification) {
  if (!notification || typeof notification !== 'object') {
    return '/notifications';
  }

  const direct = notification.link || notification.url || notification.data?.link || notification.data?.url;
  if (direct && typeof direct === 'string' && direct.startsWith('/')) {
    return direct;
  }

  const type = String(notification.type || notification.notification_type || '').trim();
  const data = notification.data && typeof notification.data === 'object' ? notification.data : {};
  const kind = String(data.kind || '').trim();

  if (type === 'book_deleted' || (data.event === 'deleted' && data.book_id)) {
    return '/books/manage';
  }

  if (type === 'digital_resource_deleted' || (data.event === 'deleted' && data.resource_id)) {
    return '/digital-officer/dashboard';
  }

  if (
    ['report_submission', 'report_reviewed', 'report_forwarded', 'report_received'].includes(kind) ||
    data.submission_id
  ) {
    return data.submission_id ? `/reports?submission_id=${data.submission_id}` : '/reports';
  }

  if (type === 'new_registration' || kind === 'new_registration' || (data.user_id && data.role && !data.fine_id)) {
    return data.user_id ? `/users?user_id=${data.user_id}` : '/users';
  }

  if (type === 'damage_report') {
    return data.report_id ? `/fines?tab=reports&report_id=${data.report_id}` : '/fines?tab=reports';
  }

  if (type === 'fine_extension_request' || type === 'fine_extension_update') {
    const params = new URLSearchParams({ tab: 'extensions' });
    if (data.fine_id) params.set('fine_id', String(data.fine_id));
    if (data.extension_request_id) params.set('extension_id', String(data.extension_request_id));
    return `/fines?${params.toString()}`;
  }

  if (
    ['fine_payment_successful', 'fine_payment_received', 'payment_confirmation', 'payment_received'].includes(type)
  ) {
    return data.fine_id ? `/fines?tab=payments&fine_id=${data.fine_id}` : '/fines?tab=payments';
  }

  if (['fine_update', 'fine_issued', 'fine_waived'].includes(type) || data.fine_id) {
    if (data.fine_id) return `/fines?fine_id=${data.fine_id}`;
    if (data.report_id) return `/fines?tab=reports&report_id=${data.report_id}`;
    return '/fines';
  }

  if (
    ['digital_resource_added', 'digital_resource_updated', 'digital_resource_status'].includes(type) ||
    data.resource_id
  ) {
    if (data.target === 'digital_officer') {
      return data.resource_id
        ? `/digital-officer/dashboard?resource_id=${data.resource_id}`
        : '/digital-officer/dashboard';
    }
    return data.resource_id ? `/digital?resource_id=${data.resource_id}` : '/digital';
  }

  if (
    ['borrow_due', 'overdue', 'return_confirmation', 'borrow_activity'].includes(type) ||
    data.borrow_id
  ) {
    if (data.audience === 'librarian' || data.target === 'librarian_dashboard') {
      return data.borrow_id
        ? `/librarian/dashboard?borrow_id=${data.borrow_id}`
        : '/librarian/dashboard';
    }
    return data.borrow_id ? `/borrowings?borrow_id=${data.borrow_id}` : '/borrowings';
  }

  if (data.section_id) return `/books?section=${data.section_id}`;
  if (data.shelf_id) return `/books?shelf=${data.shelf_id}`;
  if (data.book_id) return `/books/${data.book_id}`;

  if (['book_added', 'book_updated', 'book_available', 'new_resource'].includes(type)) {
    return '/books';
  }

  return '/notifications';
}

/**
 * Infer translation key & params from legacy notifications that lack data.i18n.
 */
function inferI18nPayload(notification) {
  const explicit = notification?.i18n || notification?.data?.i18n;
  if (explicit && explicit.key) {
    return explicit;
  }

  const title = String(notification?.title || '');
  const message = String(notification?.message || '');
  const data = notification?.data && typeof notification.data === 'object' ? notification.data : {};

  let m = message.match(/^Your borrowed book '(.+?)' is due on ([^.]+)\./);
  if (m) return { key: 'borrow_due', params: { title: m[1], due_date: m[2] } };

  m = message.match(/^Your borrowed book '(.+?)' is (\d+) days overdue\./);
  if (m) return { key: 'overdue', params: { title: m[1], days: m[2] } };

  m = message.match(/^You have successfully returned '(.+?)'\.$/);
  if (m) return { key: 'return_confirmation', params: { title: m[1] } };

  m = message.match(/^'(.+?)'(?: by (.+?))? was (added|updated|deleted) in the library catalog\.$/);
  if (m) {
    return {
      key: `book_${m[3]}`,
      params: { title: m[1], author: m[2] || '' },
    };
  }

  m = message.match(/^Your request for '(.+?)' is waiting for librarian approval\.$/);
  if (m) return { key: 'borrow_request_submitted', params: { title: m[1] } };

  m = message.match(/^Your request for '(.+?)' was approved\. Due date: ([^.]+)\.$/);
  if (m) return { key: 'borrow_request_approved', params: { title: m[1], due_date: m[2] } };

  m = message.match(/^Your request for '(.+?)' was rejected by the librarian\.$/);
  if (m) return { key: 'borrow_request_rejected', params: { title: m[1] } };

  m = message.match(/^The return of '(.+?)' has been finalized\.$/);
  if (m) return { key: 'return_confirmed', params: { title: m[1] } };

  m = message.match(/^'(.+?)' has been issued to you\. Due date: ([^.]+)\.$/);
  if (m) return { key: 'book_issued_by_librarian', params: { title: m[1], due_date: m[2] } };

  m = message.match(/^Borrowing for '(.+?)' has been extended to ([^.]+)\.$/);
  if (m) return { key: 'borrowing_renewed', params: { title: m[1], due_date: m[2] } };

  m = message.match(/^Digital resource '(.+?)' was (added|updated|deleted)\.$/);
  if (m) return { key: `digital_resource_${m[2]}`, params: { title: m[1] } };

  m = message.match(/^New (.+?) registration: (.+?) \((.+?)\)\.$/);
  if (m) return { key: 'new_registration', params: { role: m[1], username: m[2], email: m[3] } };

  m = message.match(/^(.+?) submitted a report: (.+)$/);
  if (m) return { key: 'report_submitted', params: { username: m[1], title: m[2] } };

  m = message.match(/^(.+?) forwarded "(.+?)" for administrator review\.$/);
  if (m) return { key: 'report_forwarded', params: { username: m[1], title: m[2] } };

  if (title === 'Fine Extension Approved' && data.fine_id) {
    return {
      key: 'fine_extension_approved',
      params: {
        fine_id: data.fine_id,
        approved_until: data.approved_until || '',
        note: data.decision_note || '',
      },
    };
  }

  if (title === 'Fine Extension Rejected' && data.fine_id) {
    return {
      key: 'fine_extension_rejected',
      params: {
        fine_id: data.fine_id,
        note: data.decision_note || '',
      },
    };
  }

  return null;
}

/**
 * Return localized { title, message } for a notification in the given language.
 */
export function translateNotification(notification, language = 'en') {
  const lang = normalizeLanguage(language);
  const fallback = {
    title: notification?.title || '',
    message: notification?.message || '',
  };

  if (!notification) return fallback;

  // For English, prefer exact stored strings when no explicit template override needed,
  // or render templates consistently.
  const i18n = inferI18nPayload(notification);
  if (!i18n) {
    return fallback;
  }

  const templateSet = NOTIFICATION_CONTENT_TEMPLATES[i18n.key];
  if (!templateSet) {
    return fallback;
  }

  const template = templateSet[lang] || templateSet.en;
  if (!template) {
    return fallback;
  }

  const rawParams = i18n.params || {};
  const author = rawParams.author ? String(rawParams.author).trim() : '';
  const authorClause = author
    ? lang === 'am'
      ? ` (ደራሲ፦ ${author})`
      : lang === 'om'
        ? ` (${author}n kan barreeffame)`
        : ` by ${author}`
    : '';

  const note = rawParams.note ? String(rawParams.note).trim() : '';
  const noteClause = note
    ? lang === 'am'
      ? ` ምክንያት፦ ${note}`
      : lang === 'om'
        ? ` Sababa: ${note}`
        : ` Reason: ${note}`
    : '';

  const enrichedParams = {
    ...rawParams,
    author_clause: authorClause,
    note_clause: noteClause,
  };

  return {
    title: interpolate(template.title, enrichedParams) || fallback.title,
    message: interpolate(template.message, enrichedParams) || fallback.message,
  };
}

export function getNotificationCategory(notification) {
  if (notification?.category) return notification.category;
  const type = String(notification?.type || notification?.notification_type || '');
  const data = notification?.data || {};
  if (data.submission_id || String(data.kind || '').startsWith('report_')) return 'reports';
  if (type === 'new_registration' || data.kind === 'new_registration') return 'users';
  if (['book_added', 'book_updated', 'book_deleted', 'book_available'].includes(type) || data.book_id) return 'books';
  if (type.startsWith('digital_resource_') || data.resource_id) return 'digital';
  if (['borrow_due', 'overdue', 'return_confirmation', 'borrow_activity'].includes(type) || data.borrow_id) return 'borrowing';
  if (type.includes('fine') || type.includes('payment') || type === 'damage_report' || data.fine_id) return 'fines';
  return 'system';
}

export function getNotificationPriority(notification) {
  if (notification?.priority) return notification.priority;
  const type = String(notification?.type || notification?.notification_type || '');
  if (type === 'overdue' || type === 'damage_report') return 'urgent';
  if (['borrow_due', 'fine_update', 'fine_issued', 'fine_extension_request', 'fine_payment_received', 'payment_received'].includes(type)) {
    return 'high';
  }
  if (['book_updated', 'digital_resource_updated'].includes(type)) return 'low';
  return 'medium';
}

export function getPriorityColor(priority) {
  switch (priority) {
    case 'urgent':
      return '#dc3545';
    case 'high':
      return '#f59e0b';
    case 'medium':
      return '#0dcaf0';
    default:
      return '#6c757d';
  }
}

export function getNotificationIcon(notification) {
  const type = String(notification?.type || notification?.notification_type || '');
  switch (type) {
    case 'borrow_due':
      return '⏰';
    case 'overdue':
      return '⚠️';
    case 'return_confirmation':
      return '📤';
    case 'borrow_activity':
      return '🔄';
    case 'book_added':
    case 'book_available':
    case 'new_resource':
      return '📚';
    case 'book_updated':
      return '✏️';
    case 'book_deleted':
      return '🗑️';
    case 'digital_resource_added':
    case 'digital_resource_updated':
    case 'digital_resource_status':
    case 'digital_resource_deleted':
      return '💻';
    case 'fine_payment_successful':
    case 'fine_payment_received':
    case 'payment_confirmation':
    case 'payment_received':
      return '💳';
    case 'fine_update':
    case 'fine_issued':
    case 'fine_waived':
    case 'fine_extension_request':
    case 'fine_extension_update':
      return '💰';
    case 'damage_report':
      return '🛡️';
    case 'new_registration':
      return '👤';
    case 'system':
      return '📢';
    default:
      return '🔔';
  }
}

export function formatRelativeTime(dateString, language = 'en') {
  const lang = normalizeLanguage(language);
  const dict = UI_TRANSLATIONS[lang]?.notifications || UI_TRANSLATIONS.en.notifications;

  if (!dateString) return dict.justNow;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dict.justNow;

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return dict.justNow;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return interpolate(dict.minutesAgo, { count: diffMinutes });

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return interpolate(dict.hoursAgo, { count: diffHours });

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return interpolate(dict.daysAgo, { count: diffDays });

  const localeMap = { en: 'en-US', am: 'am-ET', om: 'om-ET' };
  try {
    return date.toLocaleDateString(localeMap[lang] || 'en-US');
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatFullDateTime(dateString, language = 'en') {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';

  const lang = normalizeLanguage(language);
  const localeMap = { en: 'en-US', am: 'am-ET', om: 'om-ET' };
  try {
    return date.toLocaleString(localeMap[lang] || 'en-US');
  } catch {
    return date.toLocaleString();
  }
}
