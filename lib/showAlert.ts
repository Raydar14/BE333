// Web-safe alert helper.
//
// react-native-web ships an empty `Alert` module, so `Alert.alert(…)`
// is a no-op in the browser. Every success/error alert in the app
// that routes through RN's Alert quietly vanishes on the web build,
// and we have burned hours debugging bugs that were just "the alert
// never fired." This helper picks the native impl on native and the
// browser's `window.alert` on web so messages always surface.
//
// Caveat: `window.alert` is synchronous blocking; the user can only
// dismiss. Use it for short confirmations and errors, not for flows
// that need multi-button choices — on native we still get the real
// Alert so buttons can be wired per-call if needed. This helper
// covers the 95% case where you just want to tell the user something.

import { Alert, Platform } from 'react-native';

type ShowAlertOpts = {
    title?: string;
    message: string;
};

export function showAlert({ title, message }: ShowAlertOpts): void {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
        const combined = title ? `${title}\n\n${message}` : message;
        window.alert(combined);
        return;
    }
    Alert.alert(title ?? '', message);
}
