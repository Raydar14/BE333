import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Share, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Users, Share2, Facebook, Instagram, HeartHandshake } from 'lucide-react-native';
import { Colors } from '../constants/Colors';
import { useProtectedRoute } from '../hooks/useProtectedRoute';
import { useBePractice } from '../hooks/useBePractice';
import { useBeBuddy } from '../hooks/useBeBuddy';
import { BuddyBoard } from '../components/BuddyBoard';
import { GuideSection } from '../components/GuideSection';
import { PremiumButton } from '../components/PremiumButton';

// Share hub — everything outward-facing lives here, separate from the
// personal Practice Progress screen: share to social, invite a BE Buddy,
// and share with your therapist (BE Guide).
export default function ShareScreen() {
    useProtectedRoute();
    const router = useRouter();
    const { stats } = useBePractice();
    const { buddyState, buddyStats, rematchBuddy, endBuddy } = useBeBuddy();

    const handleShare = async () => {
        try {
            await Share.share({
                title: 'My BE333 Journey',
                message: `I'm on Day ${stats?.dayOfPractice || 1} of my 21-day breathing practice with BE333. Pause. Breathe. Join me — be333.app`,
            });
        } catch (e: unknown) {
            Alert.alert('Sharing Error', e instanceof Error ? e.message : 'Could not share');
        }
    };

    return (
        <View style={styles.wrapper}>
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.headerRow}>
                    <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
                        <ArrowLeft size={18} color={Colors.text} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Share</Text>
                    <View style={{ width: 34 }} />
                </View>

                {/* 1. Share to social */}
                <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                        <Share2 size={18} color="#FFD700" />
                        <Text style={styles.sectionTitle}>Share to Social</Text>
                    </View>
                    <View style={styles.card}>
                        <Text style={styles.cardText}>
                            Share your progress for accountability.
                        </Text>
                        <View style={styles.shareRow}>
                            <TouchableOpacity onPress={handleShare} style={[styles.shareBtn, { backgroundColor: '#000' }]}>
                                <Text style={styles.shareBtnText}>TikTok</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={handleShare} style={[styles.shareBtn, { backgroundColor: '#1877F2' }]}>
                                <Facebook size={16} color="#FFF" />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={handleShare} style={[styles.shareBtn, { backgroundColor: '#E1306C' }]}>
                                <Instagram size={16} color="#FFF" />
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>

                {/* 2. Invite a buddy */}
                <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                        <Users size={18} color="#FFD700" />
                        <Text style={styles.sectionTitle}>Invite a BE Buddy</Text>
                    </View>
                    {buddyState && buddyState.active && stats ? (
                        <BuddyBoard
                            myPetals={stats.bloomDays}
                            buddyPetals={buddyStats?.bloomDays || 0}
                            challengeState={{ ...buddyState, myMissedSessions: stats.streakBreaksUsed }}
                            buddyName={buddyState.buddyName}
                            onRematch={rematchBuddy}
                            onEndBuddy={endBuddy}
                        />
                    ) : (
                        <View style={styles.card}>
                            <Text style={styles.cardTitle}>Buddy Challenge</Text>
                            <Text style={styles.cardText}>
                                Accountability doubles your success rate. Invite a friend to a 21-Day connection.
                            </Text>
                            <PremiumButton
                                title="Invite a Friend"
                                onPress={() => router.push('/social/invite')}
                                variant="outline"
                                style={{ marginTop: 10, width: '100%' }}
                            />
                        </View>
                    )}
                </View>

                {/* 3. Share with your therapist */}
                <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                        <HeartHandshake size={18} color="#FFD700" />
                        <Text style={styles.sectionTitle}>Share with Your Therapist</Text>
                    </View>
                    <GuideSection />
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    wrapper: { flex: 1, backgroundColor: Colors.background },
    container: { flexGrow: 1, padding: 20, paddingTop: 50, maxWidth: 400, alignSelf: 'center', width: '100%' },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
    backBtn: { padding: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.05)' },
    headerTitle: { fontSize: 28, fontWeight: 'bold', color: Colors.text },
    section: { marginBottom: 25 },
    sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, paddingLeft: 5 },
    sectionTitle: { fontSize: 18, fontWeight: 'bold', color: Colors.text },
    card: {
        backgroundColor: Colors.surface, padding: 20, borderRadius: 16,
        alignItems: 'center', borderWidth: 1, borderColor: Colors.border,
    },
    cardTitle: { fontSize: 18, fontWeight: 'bold', color: Colors.text, marginBottom: 5 },
    cardText: { color: Colors.textSecondary, textAlign: 'center', marginBottom: 12, fontSize: 14, lineHeight: 20 },
    shareRow: { flexDirection: 'row', gap: 15 },
    shareBtn: {
        paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, flexDirection: 'row',
        alignItems: 'center', justifyContent: 'center', minWidth: 40, height: 40,
    },
    shareBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
});
