import { View, Text, StyleSheet, Image, Vibration, Alert, TouchableOpacity, ScrollView, Platform, Share, Dimensions, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Settings as SettingsIcon, UserCircle, LogIn, Heart, ArrowUp } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useSettings, breathDurationsFor } from '../contexts/SettingsContext';
import { usePurchase } from '../contexts/PurchaseContext';
import { useProtectedRoute } from '../hooks/useProtectedRoute';
import { useBePractice } from '../hooks/useBePractice';
import { useBiofeedback } from '../contexts/BiofeedbackContext';
import { PremiumButton } from '../components/PremiumButton';
import { ShimmerButton } from '../components/ShimmerButton';
import { GuestBanner } from '../components/GuestBanner';
import { LetterCard } from '../components/LetterCard';
import { justReturnedFromMissedDay } from '../hooks/useLetterToYourself';
import { usePendingInviteConsumer } from '../hooks/usePendingInvite';
import { BreathingLeaves } from '../components/BreathingLeaves';
import { BiofeedbackChart } from '../components/BiofeedbackChart';
import { SessionPhaseGuide } from '../components/SessionPhaseGuide';
import { BreathingBelly } from '../components/BreathingBelly'; // Use new Belly component
import { PetalAwardModal } from '../components/PetalAwardModal';
import { getRandomPrompt } from '../content/selfCompassionPrompts';
import { BellService } from '../services/BellService';
import { startNatureLoop, stopNatureLoop } from '../services/AmbientAudioService';
import { EMACheckIn } from '../components/EMACheckIn';

import { BiofeedbackSummary } from '../components/BiofeedbackSummary';
import { DeviceScanner } from '../components/DeviceScanner';
import { SessionSummary } from '../services/BiofeedbackService';
import { db } from '../lib/firebase';
import { collection, addDoc } from 'firebase/firestore';
import { Swipeable, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming, Easing as ReanimatedEasing } from 'react-native-reanimated';


const HABIT_ACTIVITIES = [
    'Breath Work', 'BE Again', 'Yoga', 'Chanting', 'Singing', 'Journaling',
    'Stretching', 'Gratitude', 'Poetry',
    'Day Planning', 'Prayer', 'Mantra'
];

export default function Home() {
    const { user, loading } = useAuth();
    const { colors } = useTheme();
    const { isPro } = usePurchase();
    const {
        timerDuration: settingsTimerDuration,
        showNatureVisuals,
        showBreathingGuide,
        timerMode,
        breathingPattern,
        deep3Enabled,
        deep3Duration,
        setDeep3Enabled,
        bellsEnabled,
    } = useSettings();
    const router = useRouter();
    const params = useLocalSearchParams();

    useProtectedRoute();
    // Consume any invite code stashed from a pre-signup /signup?invite=… deep link.
    usePendingInviteConsumer();

    // Initialized from the Settings value; the useEffect below adjusts to
    // the stage-following effective timerDuration once bePractice loads.
    const [timeLeft, setTimeLeft] = useState(settingsTimerDuration);
    const [isActive, setIsActive] = useState(false);
    const [isCompleted, setIsCompleted] = useState(false);

    // Restore completion state if navigating back; clear the param so it doesn't re-fire
    useEffect(() => {
        if (params.restored === 'true') {
            setIsCompleted(true);
            setIsActive(false);
            setTimeLeft(0);
            router.setParams({ restored: undefined });
        }
    }, [params.restored]);

    // Refs for safe access inside timeouts to fix persistence issues
    const isActiveRef = useRef(isActive);
    const isCompletedRef = useRef(isCompleted);

    useEffect(() => {
        isActiveRef.current = isActive;
        isCompletedRef.current = isCompleted;
    }, [isActive, isCompleted]);

    const [guideText, setGuideText] = useState('Get Ready');
    const [subGuideText, setSubGuideText] = useState('');
    const [breathingPhase, setBreathingPhase] = useState<'deep3' | 'exhale' | 'inhale' | 'pause' | 'idle'>('idle');
    const [phaseDuration, setPhaseDuration] = useState(0);
    const [isDeep3Active, setIsDeep3Active] = useState(false);

    const intervalRef = useRef<NodeJS.Timeout | null>(null);
    const breathingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    // Guard so the midpoint bell only fires once per session.
    const midBellPlayedRef = useRef(false);

    // Biofeedback state
    const {
        isConnected: isBiofeedbackConnected,
        startSessionTracking,
        stopSessionTracking,
        currentReading,
        recentReadings,
        showLiveBiofeedback,
        setShowLiveBiofeedback,
    } = useBiofeedback();
    const { stats, registerPause, pauseDurationSec } = useBePractice();

    // Non-Pro users have their BE Pause length auto-follow the practice
    // stage: 333 → 3 min, 666 → 6 min, 999 → 9 min. Pro users keep their
    // Settings choice (they can override the stage default). Falls back to
    // the Settings duration until bePractice stats load, which prevents a
    // 0-second flash on cold start.
    const timerDuration =
        !isPro && pauseDurationSec ? pauseDurationSec : settingsTimerDuration;

    // Logic for Start Button
    const sessionsToday = stats?.currentPauses || 0;
    const durationInMinutes = Math.floor(timerDuration / 60);
    // Interpreting "!isGuest" as "!isPro" for the limit logic, assuming Pro is unlimited.
    const isBonusSession = sessionsToday >= 3;
    const [biofeedbackSummary, setBiofeedbackSummary] = useState<SessionSummary | null>(null);
    const [showDeviceScanner, setShowDeviceScanner] = useState(false);
    const [showPetalAward, setShowPetalAward] = useState(false);
    const [isGuidanceDismissed, setIsGuidanceDismissed] = useState(false);
    const [compassionPrompt, setCompassionPrompt] = useState<string>('');




    useEffect(() => {
        return () => {
            if (intervalRef.current) clearInterval(intervalRef.current);
            if (breathingTimeoutRef.current) clearTimeout(breathingTimeoutRef.current);
        };
    }, []);

    // Update timer if settings change (and not active)
    useEffect(() => {
        if (!isActive && !isCompleted) {
            setTimeLeft(timerMode === 'open' ? 0 : timerDuration);
        }
    }, [timerDuration, isActive, isCompleted, timerMode]);

    // Main Breathing Logic Engine
    useEffect(() => {
        if (!isActive) {
            setBreathingPhase('idle');
            setPhaseDuration(0);
            setGuideText('Ready');
            setSubGuideText('');
            setIsDeep3Active(false);
            if (breathingTimeoutRef.current) clearTimeout(breathingTimeoutRef.current);
            return;
        }

        const { inhaleMs: inhaleDur, exhaleMs: exhaleDur, pauseMs: pauseDur } = breathDurationsFor(breathingPattern);
        // 6-1-4 is activating (inhale > exhale). For activating we lead with
        // Inhale so the user starts with the energizing side of the cycle; the
        // calming patterns still lead with Exhale to release before drawing in.
        const isActivating = breathingPattern === '6-1-4';

        // DEEP3 coaching pace is fixed regardless of selected pattern
        const DEEP3_EXHALE = 8000;
        const DEEP3_PAUSE = 2000;
        const DEEP3_INHALE = 5000;

        const setPhase = (phase: 'exhale' | 'pause' | 'inhale', duration: number) => {
            setBreathingPhase(phase);
            setPhaseDuration(duration);
        };

        const runDeep3Cycle = (count: number) => {
            if (count <= 0) {
                startNormalCycle();
                return;
            }

            // 1. DEEP3 Exhale (8s)
            setPhase('exhale', DEEP3_EXHALE);
            setGuideText("Sigh Out");
            setSubGuideText("(Thru mouth. Belly falls.)");

            breathingTimeoutRef.current = setTimeout(() => {
                if (!isActiveRef.current) return;

                // 2. DEEP3 Pause (2s)
                setPhase('pause', DEEP3_PAUSE);
                setGuideText("Pause");
                setSubGuideText("(Wait for the urge)");

                breathingTimeoutRef.current = setTimeout(() => {
                    if (!isActiveRef.current) return;

                    // 3. DEEP3 In (5s)
                    setPhase('inhale', DEEP3_INHALE);
                    setGuideText("Deep Inhale");
                    setSubGuideText("(Thru nose. Belly rises.)");

                    breathingTimeoutRef.current = setTimeout(() => {
                        if (!isActiveRef.current) return;

                        runDeep3Cycle(count - 1);
                    }, DEEP3_INHALE);
                }, DEEP3_PAUSE);
            }, DEEP3_EXHALE);
        };

        const startDeep3 = () => {
            setIsDeep3Active(true);
            runDeep3Cycle(3);
        };

        const startNormalCycle = () => {
            if (!isActiveRef.current) return;
            setIsDeep3Active(false);

            // Activating pattern (6-1-4) leads with Inhale (energizing);
            // calming patterns (4-1-6, 3-1-5) lead with Exhale (release).
            const firstPhase: 'exhale' | 'inhale' = isActivating ? 'inhale' : 'exhale';
            const secondPhase: 'exhale' | 'inhale' = isActivating ? 'exhale' : 'inhale';
            const firstDur = isActivating ? inhaleDur : exhaleDur;
            const secondDur = isActivating ? exhaleDur : inhaleDur;
            const firstText = isActivating ? 'Breathe In' : 'Breathe Out';
            const secondText = isActivating ? 'Breathe Out' : 'Breathe In';

            setPhase(firstPhase, firstDur);
            setGuideText(firstText);
            setSubGuideText("");

            breathingTimeoutRef.current = setTimeout(() => {
                if (!isActiveRef.current) return;

                setPhase(secondPhase, secondDur);
                setGuideText(secondText);
                setSubGuideText("");

                breathingTimeoutRef.current = setTimeout(() => {
                    if (!isActiveRef.current) return;

                    setPhase('pause', pauseDur);
                    setGuideText("Pause");
                    setSubGuideText("");

                    breathingTimeoutRef.current = setTimeout(() => {
                        if (isActiveRef.current) startNormalCycle();
                    }, pauseDur);
                }, secondDur);
            }, firstDur);
        };

        if (deep3Enabled) {
            startDeep3();
        } else {
            startNormalCycle();
        }

        return () => {
            if (breathingTimeoutRef.current) clearTimeout(breathingTimeoutRef.current);
        };
    }, [isActive, breathingPattern, deep3Enabled, deep3Duration]);

    useEffect(() => {
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }

        if (isActive) {
            intervalRef.current = setInterval(() => {
                setTimeLeft((prev) => {
                    if (timerMode === 'open') {
                        return prev + 1;
                    }
                    if (prev <= 1) {
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
        } else {
            // Clear interval logic if needed, but handled by cleanup
        }

        return () => {
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [isActive, timerMode]); // Removed timeLeft dependency from interval setup

    // Ambient nature loop: play the water + birds field recording in the
    // background while a BE Pause is running and the user has nature
    // visuals turned on. Toggling `showNatureVisuals` off mid-session
    // stops the loop immediately; the same effect also unmounts cleanly
    // if the user navigates away. See services/AmbientAudioService.ts.
    useEffect(() => {
        if (isActive && showNatureVisuals) {
            startNatureLoop();
            return () => {
                stopNatureLoop();
            };
        }
        return undefined;
    }, [isActive, showNatureVisuals]);

    // Check for completion
    useEffect(() => {
        if (timeLeft === 0 && isActive && timerMode === 'countdown') {
            handleComplete();
        }
    }, [timeLeft, isActive, timerMode]);

    // Midpoint bell — fires once as timeLeft crosses the halfway mark of a
    // countdown session. Manual: bells at 0:00, 1:30, 3:00 for a 3-min pause.
    useEffect(() => {
        if (!isActive || timerMode !== 'countdown' || !bellsEnabled) return;
        const midpoint = Math.floor(timerDuration / 2);
        if (!midBellPlayedRef.current && timeLeft > 0 && timeLeft <= midpoint) {
            midBellPlayedRef.current = true;
            BellService.playMid();
        }
    }, [timeLeft, isActive, timerMode, timerDuration, bellsEnabled]);



    async function handleComplete() {
        // Stop animations immediately
        if (breathingTimeoutRef.current) clearTimeout(breathingTimeoutRef.current);

        setIsActive(false);
        setIsCompleted(true);
        setCompassionPrompt(getRandomPrompt());
        Vibration.vibrate();
        if (bellsEnabled) BellService.playEnd();
        midBellPlayedRef.current = false;

        let bioSummary: SessionSummary | null = null;
        if (isBiofeedbackConnected) {
            bioSummary = stopSessionTracking();
            setBiofeedbackSummary(bioSummary);
        }

        if (user) {
            try {
                const userId = user.uid;
                const durationLogged = timerMode === 'open' ? timeLeft : timerDuration;
                interface SessionRecord {
                    user_id: string;
                    duration_seconds: number;
                    completed_at: Date;
                    practice_stage?: string;
                    biofeedback?: {
                        startHR: number; endHR: number;
                        startHRV: number | null; endHRV: number | null;
                        avgHR: number; avgHRV: number;
                        hrChange: number; hrvChange: number;
                        hrSamples: number[];
                        hrvSamples: number[];
                    };
                }
                const sessionData: SessionRecord = {
                    user_id: userId,
                    duration_seconds: durationLogged,
                    completed_at: new Date(),
                    practice_stage: stats?.practiceStage,
                };

                if (bioSummary) {
                    sessionData.biofeedback = {
                        startHR: bioSummary.startReading.hr,
                        endHR: bioSummary.endReading.hr,
                        startHRV: bioSummary.startReading.hrv ?? null,
                        endHRV: bioSummary.endReading.hrv ?? null,
                        avgHR: bioSummary.avgHr,
                        avgHRV: bioSummary.avgHrv ?? 0,
                        hrChange: bioSummary.hrChange,
                        hrvChange: bioSummary.hrvChange ?? 0,
                        // Full time-series samples so the history detail page can redraw
                        // the in-session HR/HRV curve after the fact.
                        hrSamples: bioSummary.allHrSamples || [],
                        hrvSamples: bioSummary.allHrvSamples || [],
                    };
                }

                // Scoped under the user's own doc: users/{uid}/sessions/{id}
                // (Older root-level `sessions/` writes still exist in Firestore
                // but new writes land here; the history hook reads from here.)
                await addDoc(collection(db, 'users', userId, 'sessions'), sessionData);
                const result = await registerPause();
                if (result?.petalAwarded) setShowPetalAward(true);

            } catch (e: unknown) {
                console.error('Exception logging session:', e instanceof Error ? e.message : e);
            }
        }
    }

    const handleShareCompletion = async (platform: 'tiktok' | 'facebook' | 'instagram') => {
        const message = `I just completed a 3-minute breathing session on BE333! Pause. Breathe. Join me.`;
        try {
            await Share.share({ message });
        } catch (e: unknown) {
            Alert.alert('Sharing Error', e instanceof Error ? e.message : 'Could not share');
        }
    };

    const toggleTimer = () => {
        if (isCompleted) {
            setIsCompleted(false);
            setTimeLeft(timerMode === 'open' ? 0 : timerDuration);
            setIsActive(false);
            setBiofeedbackSummary(null);
        } else {
            const newActive = !isActive;
            setIsActive(newActive);

            const shouldStartBio = newActive &&
                isBiofeedbackConnected &&
                ((timerMode === 'countdown' && timeLeft === timerDuration) || (timerMode === 'open' && timeLeft === 0));

            if (shouldStartBio) {
                startSessionTracking();
            }

            // Start bell — plays once at the beginning of a fresh countdown session.
            const isFreshStart = newActive &&
                timerMode === 'countdown' &&
                timeLeft === timerDuration;
            if (isFreshStart) {
                midBellPlayedRef.current = false;
                if (bellsEnabled) BellService.playStart();
            }
        }
    };

    const handleStartStack = (activity: string) => {
        router.push({
            pathname: '/habit-stack/timer',
            params: {
                activity: activity,
                mode: 'timer',
                durationSeconds: 180 // Default 3 mins
            }
        });
    };

    const resetTimer = () => {
        setIsActive(false);
        setIsCompleted(false);
        setTimeLeft(timerMode === 'open' ? 0 : timerDuration);
        setBiofeedbackSummary(null);
        midBellPlayedRef.current = false;
        if (isBiofeedbackConnected) {
            stopSessionTracking();
        }
    };

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    if (loading) {
        return (
            <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }}>
                <ActivityIndicator size="large" color={'#FFFFFF'} />
            </View>
        );
    }

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>

                <ScrollView
                    contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingBottom: 40 }}
                    showsVerticalScrollIndicator={false}
                >
                    <View style={[styles.container, { backgroundColor: colors.background }]}>

                        {/* Header Controls */}
                        <View style={styles.headerControls}>
                            <TouchableOpacity onPress={() => router.push('/settings')} style={styles.headerButton}>
                                <SettingsIcon size={24} color={colors.textSecondary} />
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => setShowDeviceScanner(true)}
                                style={[styles.headerButton, isBiofeedbackConnected && styles.headerButtonActive]}
                            >
                                <Heart
                                    size={24}
                                    color={isBiofeedbackConnected ? '#FF6B6B' : colors.textSecondary}
                                    fill={isBiofeedbackConnected ? '#FF6B6B' : 'transparent'}
                                />
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => user ? router.push('/dashboard') : router.push('/(auth)/login')}
                                style={styles.headerButton}
                            >
                                {user ? <UserCircle size={24} color={colors.textSecondary} /> : <LogIn size={24} color={colors.textSecondary} />}
                            </TouchableOpacity>
                        </View>

                        {!user && <GuestBanner />}

                        {/* Letter to Yourself — surfaced on the first BE Pause
                            after a Missed Day. Hides once the user starts a
                            session or completes today's first pause. */}
                        {!isActive && !isCompleted && justReturnedFromMissedDay(stats) && (
                            <LetterCard onEdit={() => router.push('/settings')} />
                        )}

                        {/* Logo Area — lotus on top, tagline + brand below */}
                        <View style={styles.logoContainer}>
                            <Image
                                source={require('../assets/images/golden_lotus.png')}
                                style={styles.lotusTop}
                                resizeMode="contain"
                            />
                            <View style={styles.taglineContainer}>
                                <Text style={styles.taglineText}>Pause. Breathe. BE333</Text>
                            </View>
                            <Text style={styles.noteText}>
                                A 3-minute pause, 3 times a day, for 3 weeks.
                            </Text>
                        </View>

                        {/* Breathing Leaves (Background) */}
                        {showNatureVisuals && (
                            <View style={StyleSheet.absoluteFill} pointerEvents="none">
                                <BreathingLeaves isActive={isActive} phase={breathingPhase} phaseDuration={phaseDuration} />
                            </View>
                        )}

                        {/* Content */}
                        <View style={styles.content}>

                            {/* Removed Share Row from here */}

                            <View style={styles.timerContainer}>

                                {/* LAYOUT REVISION: 
                                1. The Person (BreathingBelly) is the BACKGROUND / BASE.
                                2. The Timer (Text) and Guide are OVERLAID on top of the person.
                            */}

                                {/* Stacked Layout: Green Glowing Box (Timer+Promo+Start) -> Instructions -> Person (Separated) */}

                                {/* 1. Green Glowing Box (Timer, 3-min line, Start Button) */}
                                <View style={[styles.glowBox, { borderColor: '#4A9977', shadowColor: '#4A9977' }]}>

                                    {/* BIOFEEDBACK DISPLAY (rendered ABOVE timer when connected).
                                        Data keeps recording either way — the toggle only
                                        controls what's on screen mid-session. */}
                                    {isBiofeedbackConnected && !isCompleted && (
                                        <TouchableOpacity
                                            onPress={() => setShowLiveBiofeedback(!showLiveBiofeedback)}
                                            style={styles.bioEyeBtn}
                                            activeOpacity={0.7}
                                        >
                                            <Text style={styles.bioEyeText}>
                                                {showLiveBiofeedback ? '👁 Hide biofeedback' : '👁 Show biofeedback'}
                                            </Text>
                                        </TouchableOpacity>
                                    )}
                                    {isBiofeedbackConnected && !isCompleted && showLiveBiofeedback && (
                                        <>
                                            <View style={styles.bioRow}>
                                                <View style={styles.bioItem}>
                                                    <Heart size={14} color="#FF6B6B" fill="#FF6B6B" />
                                                    <Text style={styles.bioText}>{currentReading?.hr || '--'} BPM</Text>
                                                </View>
                                                {currentReading?.hrv !== null && (
                                                    <View style={styles.bioItem}>
                                                        <Text style={[styles.bioText, { color: '#4A9977' }]}>HRV</Text>
                                                        <Text style={styles.bioText}>{currentReading?.hrv || '--'} ms</Text>
                                                    </View>
                                                )}
                                            </View>

                                            {/* LIVE GRAPH */}
                                            {/* Unified Session Phase Guide with Chart */}
                                            {isActive && (
                                                <SessionPhaseGuide
                                                    elapsedTime={timerMode === 'open' ? timeLeft : (timerDuration - timeLeft)}
                                                    data={recentReadings}
                                                />
                                            )}
                                        </>
                                    )}

                                    {/* Timer Text */}
                                    <Text style={[styles.timerTextMain, { color: colors.textLight, fontSize: isCompleted ? 36 : 50 }]}>
                                        {isCompleted ? "You DID it!" : formatTime(timeLeft)}
                                    </Text>

                                    {/* Promo Text (3 mins line) */}
                                    {!isCompleted && !isActive && (
                                        <View style={styles.promoTextContainer}>
                                            <Text style={styles.promoText}><Text style={styles.promoGold}>3</Text>MINS<Text style={styles.promoX}>×</Text><Text style={styles.promoGold}>3</Text>x<Text style={styles.promoX}>DAY</Text><Text style={styles.promoX}>×</Text><Text style={styles.promoGold}>3</Text>WKS</Text>
                                        </View>
                                    )}

                                    {/* Start/Pause Button OR Stack Habit and Share */}
                                    {isCompleted ? (
                                        <View style={{ alignItems: 'center', width: '100%' }}>

                                            {/* Self-compassion prompt — one line drawn from the 60-line library */}
                                            {compassionPrompt ? (
                                                <View style={styles.compassionCard}>
                                                    <Text style={styles.compassionText}>
                                                        “{compassionPrompt}”
                                                    </Text>
                                                </View>
                                            ) : null}

                                            {/* EMA post-session check-in (stress / mood / focus + one word) */}
                                            <EMACheckIn sessionDurationSec={timerDuration} />


                                            {/* Inline Habit Selection */}
                                            <Text style={{ color: colors.textSecondary, marginBottom: 10, marginTop: 10, fontWeight: '600' }}>Choose Activity</Text>

                                            <View style={styles.habitGrid}>
                                                {HABIT_ACTIVITIES.map(activity => (
                                                    <TouchableOpacity
                                                        key={activity}
                                                        onPress={() => handleStartStack(activity)}
                                                        style={styles.habitCard}
                                                    >
                                                        <Text style={styles.habitText}>{activity}</Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>

                                            <View style={{ marginTop: 20, alignItems: 'center' }}>
                                                <Text style={{ color: colors.textSecondary, marginBottom: 10, fontSize: 12 }}>Share your session:</Text>
                                                <View style={{ flexDirection: 'row', gap: 15 }}>
                                                    <TouchableOpacity onPress={() => handleShareCompletion('tiktok')} style={styles.miniShareBtn}>
                                                        <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }}>TikTok</Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity onPress={() => handleShareCompletion('facebook')} style={[styles.miniShareBtn, { backgroundColor: '#1877F2' }]}>
                                                        <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }}>FB</Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity onPress={() => handleShareCompletion('instagram')} style={[styles.miniShareBtn, { backgroundColor: '#E1306C' }]}>
                                                        <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }}>IG</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            </View>
                                        </View>
                                    ) : (
                                        isActive ? (
                                            <TouchableOpacity
                                                onPress={toggleTimer}
                                                style={styles.innerBoxButton}
                                                activeOpacity={0.7}
                                            >
                                                <View style={{ flexDirection: 'row', gap: 6 }}>
                                                    <View style={styles.pauseBarSmall} />
                                                    <View style={styles.pauseBarSmall} />
                                                </View>
                                            </TouchableOpacity>
                                        ) : (
                                            <ShimmerButton
                                                title={isBonusSession ? "Begin Bonus Session" : `Start ${durationInMinutes}-Minute Timer`}
                                                onPress={toggleTimer}
                                                style={{
                                                    minWidth: 260,
                                                    maxWidth: 360,
                                                    marginTop: 10,
                                                    alignSelf: 'center',
                                                }}
                                                textStyle={{ fontSize: 16, fontWeight: 'bold', letterSpacing: 0.5, textAlign: 'center' }}
                                            />
                                        )
                                    )}
                                </View>

                                {/* 2. Instructions (Between Box and Person) */}
                                {isActive && (
                                    <View style={styles.instructionArea}>
                                        <Image
                                            source={require('../assets/images/monstera_leaves_bg.png')}
                                            style={[StyleSheet.absoluteFill, { opacity: 0.6 }]}
                                            resizeMode="cover"
                                        />
                                        <Text style={{
                                            color: '#FFFFFF',
                                            fontSize: 32, // 3xl equivalent
                                            fontWeight: 'bold',
                                            letterSpacing: 1,
                                            textAlign: 'center',
                                            textShadowColor: 'rgba(0,0,0,0.8)',
                                            textShadowOffset: { width: 1, height: 1 },
                                            textShadowRadius: 3,
                                            zIndex: 10
                                        }}>
                                            {guideText}
                                        </Text>
                                        {subGuideText ? (
                                            <Text style={{
                                                color: '#E0F2F1', // Light green/teal (green-50/100 ish)
                                                fontSize: 15,
                                                marginTop: 4,
                                                fontWeight: '500',
                                                textAlign: 'center',
                                                opacity: 0.9,
                                                textShadowColor: 'rgba(0,0,0,0.8)',
                                                textShadowOffset: { width: 1, height: 1 },
                                                textShadowRadius: 2,
                                                zIndex: 10
                                            }}>
                                                {subGuideText}
                                            </Text>
                                        ) : null}
                                    </View>
                                )}
                                {/* If active but not deep3, we show nothing here to keep layout tight */}
                                {/* If active but not deep3, we show nothing here to keep layout tight */}
                                {!isActive && !isCompleted && isGuidanceDismissed && (
                                    <TouchableOpacity
                                        activeOpacity={0.7}
                                        onPress={() => setIsGuidanceDismissed(false)}
                                        style={{
                                            alignSelf: 'center',
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            gap: 6,
                                            paddingVertical: 6,
                                            paddingHorizontal: 14,
                                            borderRadius: 16,
                                            borderWidth: 1,
                                            borderColor: '#FFD700',
                                            backgroundColor: 'rgba(26,67,49,0.6)',
                                            marginVertical: 8,
                                        }}
                                    >
                                        <Text style={{ color: '#FFD700', fontSize: 12, fontWeight: 'bold', letterSpacing: 0.5 }}>
                                            DEEP3 Guide
                                        </Text>
                                        <Text style={{ color: '#FFD700', fontSize: 12 }}>▾</Text>
                                    </TouchableOpacity>
                                )}
                                {!isActive && !isCompleted && !isGuidanceDismissed && (
                                    <TouchableOpacity
                                        activeOpacity={0.9}
                                        onPress={() => setIsGuidanceDismissed(true)}
                                    >
                                        <Animated.View style={[styles.guidanceFrame]}>
                                            <TouchableOpacity
                                                style={{ position: 'absolute', top: 10, right: 10, zIndex: 50, padding: 5 }}
                                                onPress={() => setIsGuidanceDismissed(true)}
                                            >
                                                <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 18, fontWeight: 'bold' }}>×</Text>
                                            </TouchableOpacity>

                                            <Text style={styles.guidanceTitle}>
                                                <Text style={styles.deep3LogoText}>DEEP3</Text> GUIDANCE {"\n"}
                                                <Text style={{ fontSize: 8, fontWeight: 'normal', opacity: 0.7 }}>(Tap to Dismiss)</Text>
                                            </Text>
                                            <Text style={styles.guidanceText}>
                                                <Text style={{ fontWeight: 'bold', color: '#FFD700' }}>Exhale: </Text>Release all of the air through your mouth with a sigh, until your body is empty of breath.
                                                {"\n"}
                                                <Text style={{ fontWeight: 'bold', color: '#FFD700' }}>Pause: </Text>Until your body requests an in-breath.
                                                {"\n"}
                                                <Text style={{ fontWeight: 'bold', color: '#FFD700' }}>Inhale: </Text>Through your nose, filling your belly up like a balloon—don't fill it up completely.
                                            </Text>
                                            <View style={{ marginTop: 5, alignItems: 'center' }}>
                                                <Text style={{ color: '#FFD700', fontSize: 16, fontWeight: 'bold', letterSpacing: 1 }}>
                                                    Exhale - Pause - Inhale × 3
                                                </Text>
                                            </View>
                                        </Animated.View>
                                    </TouchableOpacity>
                                )}




                                {/* 3. Person Graphic Box (Base) */}
                                <View style={[styles.personBox, { backgroundColor: colors.background }]}>
                                    <BreathingBelly isActive={isActive} phase={breathingPhase} phaseDuration={phaseDuration} />
                                </View>

                            </View>

                            {/* Actions */}
                            <View style={styles.actions}>
                                {/* Stack Habit moved to Timer Box */}

                                {!isCompleted && (
                                    <>
                                        {((timerMode === 'countdown' && timeLeft < timerDuration) || (timerMode === 'open' && timeLeft > 0)) && (
                                            <PremiumButton
                                                title="Reset"
                                                variant="outline"
                                                onPress={resetTimer}
                                                style={styles.secondaryButton}
                                                textStyle={{ color: colors.textSecondary }}
                                            />
                                        )}
                                        {!isActive && timerMode === 'open' && timeLeft > 0 && (
                                            <PremiumButton
                                                title="Finish Session"
                                                variant="primary"
                                                onPress={handleComplete}
                                                style={[styles.secondaryButton, { marginTop: 10 }]}
                                            />
                                        )}
                                    </>
                                )}

                                <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                                    <PremiumButton
                                        title="My Progress"
                                        variant="primary"
                                        onPress={() => router.push(user ? '/dashboard' : '/(auth)/login')}
                                        style={[styles.secondaryButton, { flex: 1 }]}
                                    />
                                    <PremiumButton
                                        title="Share"
                                        variant="outline"
                                        onPress={() => router.push(user ? '/share' : '/(auth)/login')}
                                        style={[styles.secondaryButton, { flex: 1 }]}
                                    />
                                </View>
                            </View>

                            {isCompleted && biofeedbackSummary && (
                                <BiofeedbackSummary
                                    summary={biofeedbackSummary}
                                    durationSeconds={timerDuration}
                                />
                            )}
                        </View>

                        <DeviceScanner
                            visible={showDeviceScanner}
                            onClose={() => setShowDeviceScanner(false)}
                        />

                        <PetalAwardModal
                            visible={showPetalAward}
                            onClose={() => setShowPetalAward(false)}
                            dayOfPractice={stats?.dayOfPractice || 0}
                            bloomDays={stats?.bloomDays || 0}
                        />
                    </View>
                </ScrollView>
            </SafeAreaView>
        </GestureHandlerRootView >
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',
        maxWidth: 500,
        alignSelf: 'center',
        paddingHorizontal: 20,
    },
    headerControls: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: 15,
        marginBottom: 10,
        marginTop: 10,
        zIndex: 50,
    },
    logoContainer: {
        alignItems: 'center',
        marginBottom: 0,
        zIndex: 20,
    },
    headerButton: {
        padding: 8,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderRadius: 20,
    },
    headerButtonActive: {
        backgroundColor: 'rgba(255, 107, 107, 0.2)',
    },
    content: {
        width: '100%',
        alignItems: 'center',
    },
    logoMain: {
        width: 300,
        height: 300,
        marginBottom: 0,
        resizeMode: 'contain',
    },
    taglineContainer: {
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 0,
        zIndex: 5,
    },
    taglineText: {
        color: '#FFD700',
        fontSize: 26,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
        letterSpacing: 2,
        lineHeight: 32,
        textAlign: 'center',
        textShadowColor: '#004d40',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 1,
        elevation: 8,
    },
    lotusTop: {
        width: 180,
        height: 180,
        marginBottom: 6,
    },
    noteText: {
        color: 'rgba(255,255,255,0.75)',
        fontSize: 13,
        fontStyle: 'italic',
        textAlign: 'center',
        marginTop: 6,
        marginBottom: 4,
    },
    timerContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
        marginTop: 0,
    },
    // Styles for new Stacked Layout
    // Styles for new GLOW BOX Layout
    glowBox: {
        width: 300,
        paddingVertical: 20,
        borderRadius: 30,
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.05)', // Subtle glass fill
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.6,
        shadowRadius: 20,
        elevation: 10,
        marginBottom: 0,
    },
    innerBoxButton: {
        marginTop: 15,
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        paddingVertical: 10,
        paddingHorizontal: 30,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.2)',
    },
    timerTextMain: {
        fontSize: 50,
        fontWeight: '300',
        letterSpacing: -1,
    },
    instructionArea: {
        width: 300,
        height: 140, // Expanded significantly
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 10,
        marginTop: 10,
        borderRadius: 25,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(255, 215, 0, 0.3)', // Subtle gold border
        zIndex: 20,
        backgroundColor: '#000', // Fallback
    },
    guideTextLarge: {
        color: '#E8F5E9',
        fontSize: 22,
        fontWeight: '600',
        letterSpacing: 1,
        textAlign: 'center',
        textShadowColor: 'rgba(0,0,0,0.3)',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 2,
    },
    guidePlaceholder: {
        color: 'rgba(255,255,255,0.3)',
        fontSize: 16,
        fontWeight: '400',
    },
    plainStartTextSmall: {
        color: '#FFF',
        fontSize: 16,
        fontWeight: 'bold',
        letterSpacing: 2,
    },
    pauseBarSmall: {
        width: 4,
        height: 16,
        backgroundColor: '#FFF',
        borderRadius: 2,
    },
    personBox: {
        width: 300,
        height: 300,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 30, // Updated to match timer box
        overflow: 'hidden',
        marginBottom: 20,
    },
    // Old Floating Button Removed
    floatingStartButton: { display: 'none' }, // explicit hide
    plainStartText: { display: 'none' },
    pauseBar: { display: 'none' },

    promoTextContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        marginTop: 0,
    },
    promoText: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#E8F5E9',
        letterSpacing: 0.5,
    },
    promoX: {
        fontSize: 40,
        fontWeight: 'bold',
        color: '#FFD700',
        top: 2,
    },
    promoGold: {
        fontSize: 36,
        color: '#FFD700',
        textShadowColor: '#004d40',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 1,
        fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    },
    actions: {
        width: '100%',
        maxWidth: 400,
        alignSelf: 'center',
        paddingHorizontal: 30,
        gap: 15,
        marginTop: 20
    },
    secondaryButton: {
        height: 52,
        borderRadius: 26,
    },
    completionShareRow: {
        alignItems: 'center',
        marginVertical: 15,
    },
    miniShareBtn: {
        backgroundColor: '#000',
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Keep unused styles to avoid specific replacement errors
    controlIconContainer: {},
    innerControlContainer: {},
    plainControlButton: {},
    innerGlowCard: {},
    timerCard: {},
    timerTextOverlay: {},
    overlayContainer: {},
    personLayer: {},
    timerOverlayLayer: {},
    guideBox: {},
    guideText: {},
    guidanceFrame: {
        width: 300, // Constrained width same as timer box
        borderWidth: 1,
        borderColor: '#FFD700', // Gold
        borderRadius: 20,
        padding: 20,
        alignItems: 'center',
        marginBottom: 0,
        backgroundColor: 'rgba(26, 67, 49, 0.5)', // Slight background dim
    },
    guidanceTitle: {
        color: '#E8F5E9',
        fontSize: 12,
        fontWeight: 'bold',
        letterSpacing: 2,
        marginBottom: 10,
        textAlign: 'center',
    },
    deep3LogoText: {
        color: '#FFD700',
        fontSize: 20,
        fontWeight: 'bold',
        fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
        letterSpacing: 1,
        textShadowColor: '#004d40',
        textShadowOffset: { width: 1, height: 1 },
        textShadowRadius: 1,
    },
    compassionCard: {
        alignSelf: 'stretch',
        marginTop: 12,
        marginBottom: 8,
        marginHorizontal: 12,
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,215,0,0.35)',
        backgroundColor: 'rgba(26,67,49,0.55)',
    },
    compassionText: {
        color: '#FFF8DC',
        fontSize: 15,
        fontWeight: '500',
        textAlign: 'center',
        lineHeight: 22,
        fontStyle: 'italic',
    },
    habitGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
        marginBottom: 10,
    },
    habitCard: {
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 15,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.2)',
    },
    habitCardSelected: {
        backgroundColor: '#4A9977',
        borderColor: '#4A9977',
    },
    habitText: {
        color: '#E8F5E9',
        fontSize: 12,
        fontWeight: '500',
    },
    habitTextSelected: {
        color: '#FFF',
        fontWeight: 'bold',
    },
    guidanceText: {
        color: '#E8F5E9',
        fontSize: 14,
        textAlign: 'center',
        lineHeight: 22,
        fontStyle: 'italic',
    },
    bioRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 15,
        marginTop: 5,
        marginBottom: 10,
    },
    bioItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(0,0,0,0.3)',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    bioText: {
        color: '#E8F5E9',
        fontWeight: 'bold',
        fontSize: 14,
    },
    bioEyeBtn: {
        alignSelf: 'flex-end',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.06)',
        marginBottom: 4,
    },
    bioEyeText: {
        color: 'rgba(255,255,255,0.7)',
        fontSize: 11,
        fontWeight: '600',
    },
});
