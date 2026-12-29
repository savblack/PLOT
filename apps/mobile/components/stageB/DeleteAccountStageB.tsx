/**
 * Delete account (Figma "Mobile / Settings / Delete account", the
 * "ConfirmModal" component, Phrase kind; Stage B). The iPhone counterpart of
 * web's components/stageB/DeleteAccountStageB.jsx and
 * DeleteAccountStageBView.jsx, opened from components/stageB/SettingsStageB.tsx.
 *
 * Restyled, not rewired. The delete is the call the current Settings screen
 * makes (confirmDeleteAccount in app/(app)/settings.tsx), with the same
 * arguments: deleteAccountAndSignOut from @plot/core, the delete-account
 * function's address, the phrase exactly as typed (the server checks it
 * again), and on success the same account_deleted event and the same trip to
 * the first screen.
 *
 * The frame is a pop-up in the middle of the screen with Cancel beside
 * Delete, where the current one (ConfirmPhraseModal) is a full page sheet, so
 * the layout is drawn here. The button stays locked until the phrase is typed
 * (deletePhraseMatches, shared with web; the same rule ConfirmPhraseModal
 * applies). Delete is the danger red, never the accent.
 */
import { useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { COMMON } from '@plot/core/copy/common.js';
import { AUTH_PAGE } from '@plot/core/copy/authPage.js';
import { deletePhraseMatches } from '@plot/core/settingsStageB.js';
import { deleteAccountAndSignOut } from '@plot/core/deleteAccount.js';
import { edgeFunctionUrl } from '@plot/core/functions.js';
import { supabase } from '../../lib/supabase';
import { track, EVENTS } from '../../lib/analytics';
import { useTheme } from '../../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import AppModal from '../AppModal';
import { SHEET_DIM } from '../BottomSheet';
import { TextLink } from '../Button';
import { TextInput } from '../TextInput';

const D = SETTINGS_STAGE_B.deleteAccount;

export default function DeleteAccountStageB({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  // A second press cannot start a second delete before the first render lands.
  const sent = useRef(false);
  const matches = deletePhraseMatches(typed, D.phrase);
  const close = working ? () => {} : onClose;

  const submit = async () => {
    if (sent.current || !matches) return;
    sent.current = true;
    setWorking(true);
    setError(null);
    try {
      const result = await deleteAccountAndSignOut({
        supabase,
        fetchImpl: fetch,
        deleteAccountUrl: edgeFunctionUrl('delete-account'),
        confirmationPhrase: typed,
        onDeleted: async () => {
          track(EVENTS.ACCOUNT_DELETED, {});
          router.replace('/');
          // The system alert survives the route change to the sign-in screen.
          Alert.alert(AUTH_PAGE.accountDeleted);
        },
      });
      if (result.ok) { onClose(); return; }
      setError(result.error || D.failed);
    } catch {
      setError(D.failed);
    }
    sent.current = false;
    setWorking(false);
  };

  return (
    <AppModal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={close} accessibilityRole="button" accessibilityLabel={COMMON.close} />
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{D.title}</Text>
          <Text style={styles.message}>{D.message} {D.exportFirst}</Text>
          <View style={styles.field}>
            <Text style={styles.prompt}>{D.typeToConfirm(D.phrase)}</Text>
            <TextInput
              style={[styles.input, focused && styles.inputFocused]}
              value={typed}
              onChangeText={(text) => { setTyped(text); if (error) setError(null); }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              accessibilityLabel={D.typeToConfirm(D.phrase)}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              editable={!working}
              returnKeyType="done"
            />
          </View>
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
          <View style={styles.actions}>
            <TextLink label={D.cancel} onPress={onClose} disabled={working} style={styles.cancel} />
            <TouchableOpacity
              style={[styles.confirm, (working || !matches) && styles.confirmOff]}
              onPress={() => { void submit(); }}
              disabled={working || !matches}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={D.confirm}
              accessibilityState={{ disabled: working || !matches, busy: working }}
            >
              <Text style={styles.confirmText} numberOfLines={1}>{working ? D.working : D.confirm}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.lg },
  dim: { backgroundColor: SHEET_DIM },
  card: { gap: spacing.lg, padding: spacing.xl, borderRadius: 20, backgroundColor: colors.surface },
  title: { fontFamily: fontFamily.sansBold, fontSize: fontSize.lg, lineHeight: 24, color: colors.textPrimary },
  message: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  field: { gap: spacing.sm },
  prompt: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  input: {
    minHeight: 46, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface,
    fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary,
  },
  // Focus is an approved accent use.
  inputFocused: { borderColor: colors.accent },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.danger },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xl },
  cancel: { minHeight: 44 },
  confirm: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xl, borderRadius: radii.pill, backgroundColor: colors.dangerDim },
  confirmOff: { opacity: 0.45 },
  confirmText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.danger },
});
