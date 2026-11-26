export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const APP_ICON_URL = '/assets/aistudio/1795533739884_8e5d1d5c.jpg';

export function getBrowserNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (window.Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await window.Notification.requestPermission();
    return result;
  } catch {
    return window.Notification.permission;
  }
}

export function sendBrowserOptimizationNotification(
  title: string,
  body: string,
  tag?: string
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }
  try {
    const notification = new window.Notification(title, {
      body,
      icon: APP_ICON_URL,
      badge: APP_ICON_URL,
      tag: tag || `boost6-${Date.now()}`,
      silent: false
    });
    setTimeout(() => {
      try {
        notification.close();
      } catch {
        // Ignore close errors
      }
    }, 6500);
    return true;
  } catch {
    return false;
  }
}
