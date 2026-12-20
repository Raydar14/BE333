import React, { useState } from 'react';
import { View, TextInput, StyleSheet, TouchableOpacity, TextInputProps } from 'react-native';
import { Eye, EyeOff, LucideIcon } from 'lucide-react-native';
import { Colors } from '../constants/Colors';

interface PasswordInputProps extends Omit<TextInputProps, 'secureTextEntry'> {
    icon?: LucideIcon;
}

/**
 * Password text input with an eye-icon toggle so the user can briefly
 * see what they've typed. Matches the styling of the plain Input
 * component (same container, same icon slot, same colors). The eye
 * toggle is an a11y-labeled TouchableOpacity sized to a 44x44 hit
 * area so it works on both touch and mouse. Defaults to masked.
 */
export function PasswordInput({ icon: Icon, style, ...props }: PasswordInputProps) {
    const [visible, setVisible] = useState(false);
    const ToggleIcon = visible ? EyeOff : Eye;

    return (
        <View style={styles.container}>
            {Icon && <Icon size={20} color={Colors.primary} style={styles.icon} />}
            <TextInput
                style={[styles.input, style]}
                placeholderTextColor={Colors.textSecondary}
                cursorColor={Colors.primary}
                secureTextEntry={!visible}
                autoComplete="password"
                autoCapitalize="none"
                autoCorrect={false}
                {...props}
            />
            <TouchableOpacity
                onPress={() => setVisible(v => !v)}
                style={styles.toggle}
                accessibilityRole="button"
                accessibilityLabel={visible ? 'Hide password' : 'Show password'}
                hitSlop={8}
            >
                <ToggleIcon size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.border,
        borderRadius: 12,
        marginVertical: 8,
        paddingHorizontal: 12,
    },
    icon: {
        marginRight: 8,
    },
    input: {
        flex: 1,
        padding: 16,
        fontSize: 16,
        color: Colors.text,
    },
    toggle: {
        padding: 10,
        marginRight: -6,
    },
});
