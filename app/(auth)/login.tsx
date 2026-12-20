import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, ScrollView, KeyboardAvoidingView, Platform, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Mail, Lock, Phone, KeyRound, Sparkles } from 'lucide-react-native';
import { signInWithEmailAndPassword, signInWithPhoneNumber, RecaptchaVerifier, ConfirmationResult, sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { Colors } from '../../constants/Colors';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { PasswordInput } from '../../components/PasswordInput';
import { FormMessage, FormMessageState } from '../../components/FormMessage';
import { useProtectedRoute } from '../../hooks/useProtectedRoute';
import { friendlyAuthError } from '../../lib/authErrors';

declare global {
    interface Window {
        recaptchaVerifier: RecaptchaVerifier;
    }
}

export default function Login() {
    useProtectedRoute();
    const [authMethod, setAuthMethod] = useState<'email' | 'phone' | 'magic'>('email');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [formMessage, setFormMessage] = useState<FormMessageState | null>(null);

    // Phone Auth State
    const [phoneNumber, setPhoneNumber] = useState('');
    const [verificationCode, setVerificationCode] = useState('');
    const [verificationId, setVerificationId] = useState<ConfirmationResult | null>(null);
    const [phoneStep, setPhoneStep] = useState<'number' | 'otp'>('number');

    const [loading, setLoading] = useState(false);
    const router = useRouter();

    useEffect(() => {
        if (Platform.OS === 'web' && !window.recaptchaVerifier) {
            try {
                // Initialize invisible recaptcha
                window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
                    'size': 'invisible',
                    'callback': () => { }
                });
            } catch (e) {
                console.log("Recaptcha already initialized or failed", e);
            }
        }
    }, [authMethod]);

    // Magic-link landing: when the user clicks the email link, Firebase
    // bounces them back here with a special URL. Detect it, read the
    // email they used from localStorage (we stashed it when sending),
    // and complete the sign-in. Runs once on mount.
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        if (!isSignInWithEmailLink(auth, window.location.href)) return;

        (async () => {
            setLoading(true);
            try {
                let storedEmail = window.localStorage.getItem('be333.magicLinkEmail');
                if (!storedEmail) {
                    // Rare case: user opened the link on a different device /
                    // browser than the one that requested it. Prompt for the
                    // email so sign-in can still complete.
                    storedEmail = window.prompt(
                        'Confirm the email you used to request the sign-in link:'
                    ) ?? '';
                }
                if (!storedEmail) {
                    setFormMessage({
                        type: 'error',
                        title: 'Sign-in link',
                        message: "We couldn't confirm your email. Request a new link and try again on the same device.",
                    });
                    return;
                }
                await signInWithEmailLink(auth, storedEmail, window.location.href);
                window.localStorage.removeItem('be333.magicLinkEmail');
                router.replace('/');
            } catch (error: unknown) {
                const { title, message } = friendlyAuthError(error);
                setFormMessage({ type: 'error', title, message });
            } finally {
                setLoading(false);
            }
        })();
        // Only on mount; subsequent clicks re-render without this running.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function sendMagicLink() {
        setFormMessage(null);
        if (!email) {
            setFormMessage({
                type: 'error',
                message: 'Enter your email above first.',
            });
            return;
        }

        setLoading(true);
        try {
            // Continue URL points at whichever hostname the user is on
            // right now, so the round trip lands in the same browser.
            // Firebase requires this URL's domain to be in the Auth
            // Authorized Domains list — be333.app, be333ag.web.app, and
            // be333ag.firebaseapp.com are all configured there.
            const continueUrl =
                Platform.OS === 'web' && typeof window !== 'undefined'
                    ? `${window.location.origin}/login`
                    : 'https://be333.app/login';

            await sendSignInLinkToEmail(auth, email, {
                url: continueUrl,
                handleCodeInApp: true,
            });

            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                // Stash the email so the landing effect can complete sign-in
                // without asking the user to type it again.
                window.localStorage.setItem('be333.magicLinkEmail', email);
            }

            setFormMessage({
                type: 'success',
                title: 'Check your email',
                message:
                    "We sent you a sign-in link. Click it from the same device to finish signing in. (Check spam if you don't see it in a minute.)",
            });
        } catch (error: unknown) {
            const { title, message } = friendlyAuthError(error);
            setFormMessage({ type: 'error', title, message });
        } finally {
            setLoading(false);
        }
    }

    async function signInWithEmail() {
        setFormMessage(null);
        setLoading(true);
        try {
            await signInWithEmailAndPassword(auth, email, password);
            router.replace('/');
        } catch (error: unknown) {
            const { title, message } = friendlyAuthError(error);
            setFormMessage({ type: 'error', title, message });
        } finally {
            setLoading(false);
        }
    }

    async function handleForgotPassword() {
        setFormMessage(null);
        if (!email) {
            setFormMessage({
                type: 'error',
                message: 'Enter your email above first so we can send you the link.',
            });
            return;
        }

        setLoading(true);
        try {
            const { sendPasswordResetEmail } = await import('firebase/auth');
            await sendPasswordResetEmail(auth, email);
            setFormMessage({
                type: 'success',
                message: "If an account exists with that email, we've sent a link to reset the password.",
            });
        } catch (error: unknown) {
            const code = typeof error === 'object' && error !== null && 'code' in error
                ? String((error as { code: unknown }).code)
                : '';
            if (code === 'auth/user-not-found') {
                // No confirmamos ni negamos que la cuenta exista (protección
                // anti-enumeración) — mismo mensaje que el caso de éxito.
                setFormMessage({
                    type: 'success',
                    message: "If an account exists with that email, we've sent a link to reset the password.",
                });
            } else {
                const { title, message } = friendlyAuthError(error);
                setFormMessage({ type: 'error', title, message });
            }
        } finally {
            setLoading(false);
        }
    }

    async function signInWithGoogle() {
        if (Platform.OS !== 'web') {
            setFormMessage({ type: 'error', title: 'Not available', message: 'Google Sign-In is currently only available on the web.' });
            return;
        }

        setFormMessage(null);
        setLoading(true);
        try {
            const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            await signInWithPopup(auth, provider);
            router.replace('/');
        } catch (error: unknown) {
            console.error('Google Sign-In Error:', error);
            const { title, message } = friendlyAuthError(error);
            setFormMessage({ type: 'error', title, message });
        } finally {
            setLoading(false);
        }
    }

    async function sendVerificationCode() {
        if (Platform.OS !== 'web') {
            setFormMessage({ type: 'error', title: 'Not available', message: 'Phone verification is currently only set up for the web.' });
            return;
        }

        if (!phoneNumber) {
            setFormMessage({ type: 'error', message: 'Enter a valid phone number.' });
            return;
        }

        setFormMessage(null);
        setLoading(true);
        try {
            const appVerifier = window.recaptchaVerifier;
            const confirmationResult = await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
            setVerificationId(confirmationResult);
            setPhoneStep('otp');
            setFormMessage({ type: 'success', message: 'Check your texts for the verification code.' });
        } catch (error: unknown) {
            const { title, message } = friendlyAuthError(error);
            setFormMessage({ type: 'error', title, message });
            // Reset recaptcha on error so user can try again
            if (window.recaptchaVerifier) {
                window.recaptchaVerifier.render().then((widgetId: number) => window.recaptchaVerifier.reset(widgetId));
            }
        } finally {
            setLoading(false);
        }
    }

    async function confirmCode() {
        if (!verificationId) return;

        setFormMessage(null);
        setLoading(true);
        try {
            await verificationId.confirm(verificationCode);
            router.replace('/');
        } catch {
            setFormMessage({ type: 'error', title: 'Invalid code', message: 'The code you entered is incorrect.' });
        } finally {
            setLoading(false);
        }
    }

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.header}>
                    <Image
                        source={require('../../assets/images/logo.png')}
                        style={styles.logo}
                        resizeMode="contain"
                    />
                    <Text style={styles.subtitle}>Pause. Breathe. Be333</Text>
                </View>

                {/* Hidden Recaptcha Div for Web */}
                {Platform.OS === 'web' && <div id="recaptcha-container"></div>}

                <View style={styles.form}>
                    <Text style={styles.title}>Welcome Back</Text>

                    <FormMessage state={formMessage} />

                    {/* Auth Method Tabs */}
                    <View style={styles.tabs}>
                        <TouchableOpacity
                            style={[styles.tab, authMethod === 'email' && styles.activeTab]}
                            onPress={() => setAuthMethod('email')}
                        >
                            <Text style={[styles.tabText, authMethod === 'email' && styles.activeTabText]}>Email</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.tab, authMethod === 'magic' && styles.activeTab]}
                            onPress={() => setAuthMethod('magic')}
                        >
                            <Text style={[styles.tabText, authMethod === 'magic' && styles.activeTabText]}>Magic Link</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.tab, authMethod === 'phone' && styles.activeTab]}
                            onPress={() => setAuthMethod('phone')}
                        >
                            <Text style={[styles.tabText, authMethod === 'phone' && styles.activeTabText]}>Phone</Text>
                        </TouchableOpacity>
                    </View>

                    {authMethod === 'email' ? (
                        <>
                            <Input
                                placeholder="Email"
                                value={email}
                                onChangeText={setEmail}
                                autoCapitalize="none"
                                icon={Mail}
                            />
                            <PasswordInput
                                placeholder="Password"
                                value={password}
                                onChangeText={setPassword}
                                icon={Lock}
                            />
                            <Button
                                title="Sign In"
                                onPress={signInWithEmail}
                                loading={loading}
                                style={styles.button}
                            />
                            <TouchableOpacity
                                onPress={handleForgotPassword}
                                style={styles.forgotPasswordContainer}
                            >
                                <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
                            </TouchableOpacity>
                        </>
                    ) : authMethod === 'magic' ? (
                        <>
                            <Input
                                placeholder="Email"
                                value={email}
                                onChangeText={setEmail}
                                autoCapitalize="none"
                                keyboardType="email-address"
                                icon={Mail}
                            />
                            <Text style={styles.infoText}>
                                No password needed. We'll email you a link — tap it from the same device you asked for it on to sign in.
                            </Text>
                            <Button
                                title="Email me a sign-in link"
                                onPress={sendMagicLink}
                                loading={loading}
                                style={styles.button}
                                icon={Sparkles}
                            />
                        </>
                    ) : (
                        <>
                            {phoneStep === 'number' ? (
                                <>
                                    <Input
                                        placeholder="Phone (+1 555 555 5555)"
                                        value={phoneNumber}
                                        onChangeText={setPhoneNumber}
                                        keyboardType="phone-pad"
                                        icon={Phone}
                                    />
                                    <Button
                                        title="Send Code"
                                        onPress={sendVerificationCode}
                                        loading={loading}
                                        style={styles.button}
                                    />
                                </>
                            ) : (
                                <>
                                    <Text style={styles.infoText}>Enter the code sent to {phoneNumber}</Text>
                                    <Input
                                        placeholder="123456"
                                        value={verificationCode}
                                        onChangeText={setVerificationCode}
                                        keyboardType="number-pad"
                                        icon={KeyRound}
                                    />
                                    <Button
                                        title="Verify Code"
                                        onPress={confirmCode}
                                        loading={loading}
                                        style={styles.button}
                                    />
                                    <TouchableOpacity onPress={() => setPhoneStep('number')} style={styles.backLink}>
                                        <Text style={styles.link}>Change Number</Text>
                                    </TouchableOpacity>
                                </>
                            )}
                        </>
                    )}

                    {Platform.OS === 'web' && (
                        <>
                            <View style={styles.divider}>
                                <View style={styles.line} />
                                <Text style={styles.orText}>OR</Text>
                                <View style={styles.line} />
                            </View>

                            <Button
                                title="Sign in with Google"
                                onPress={signInWithGoogle}
                                variant="secondary"
                                style={{ marginBottom: 20 }}
                            />
                        </>
                    )}

                    <View style={styles.footer}>
                        <Text style={styles.footerText}>Don't have an account? </Text>
                        <TouchableOpacity onPress={() => router.push('/(auth)/signup')}>
                            <Text style={styles.link}>Sign Up</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: 20,
    },
    header: {
        alignItems: 'center',
        marginBottom: 30,
    },
    logo: {
        width: 180,
        height: 100,
        marginBottom: 10,
    },
    subtitle: {
        fontSize: 16,
        color: Colors.primary,
        fontWeight: '500',
        letterSpacing: 1,
    },
    form: {
        width: '100%',
        maxWidth: 420,
        alignSelf: 'center',
    },
    title: {
        fontSize: 28,
        fontWeight: 'bold',
        marginBottom: 20,
        color: Colors.text,
        textAlign: 'center',
    },
    tabs: {
        flexDirection: 'row',
        marginBottom: 20,
        borderBottomWidth: 1,
        borderBottomColor: Colors.border,
    },
    tab: {
        flex: 1,
        paddingVertical: 10,
        alignItems: 'center',
    },
    activeTab: {
        borderBottomWidth: 2,
        borderBottomColor: Colors.primary,
    },
    tabText: {
        fontSize: 16,
        color: Colors.textSecondary,
    },
    activeTabText: {
        color: Colors.primary,
        fontWeight: 'bold',
    },
    button: {
        marginTop: 10,
    },
    infoText: {
        textAlign: 'center',
        marginBottom: 15,
        color: Colors.textSecondary,
    },
    backLink: {
        alignItems: 'center',
        marginTop: 10,
    },
    divider: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: 20
    },
    line: {
        flex: 1,
        height: 1,
        backgroundColor: Colors.border
    },
    orText: {
        marginHorizontal: 10,
        color: Colors.textSecondary
    },
    footer: {
        flexDirection: 'row',
        justifyContent: 'center',
        marginTop: 10,
    },
    footerText: {
        color: Colors.textSecondary,
        fontSize: 14,
    },
    link: {
        color: Colors.secondary,
        fontWeight: 'bold',
        fontSize: 14,
    },
    forgotPasswordContainer: {
        alignItems: 'center',
        marginTop: 15,
    },
    forgotPasswordText: {
        color: Colors.secondary,
        textDecorationLine: 'underline',
        fontSize: 14,
    },
});
