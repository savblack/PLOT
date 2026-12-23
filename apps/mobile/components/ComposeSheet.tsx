/**
 * Writing something longer than a line: a review, a private note. It opens as
 * iOS's own page sheet (PageSheet, a Modal with `presentationStyle="pageSheet"`),
 * so the system draws the sheet, its corners and its swipe down to dismiss.
 * Title and Cancel at the top, one text field, Save at the foot above the
 * keyboard.
 *
 * Render it inside the page that opens it. The title page is itself a Modal,
 * and on iOS a Modal mounted beside one that is showing never presents.
 */
import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import PageSheet from './PageSheet';
import { TextInput } from './TextInput';

export default function ComposeSheet({ title, value, saved, onChangeText, limit, length = value.length, placeholder, hint, saveLabel, saving = false, error, blocked = false, extra, onSave, onClose }: {
  title: string;
  /** The text being written. The caller holds it, so a failed save keeps the draft. */
  value: string;
  /** What is stored now: Save only writes when the text differs from it. */
  saved: string;
  onChangeText: (text: string) => void;
  limit: number;
  /** The text's length as the limit counts it, when that is not `value.length`. */
  length?: number;
  placeholder?: string;
  /** A quiet line under the field (who can read it). */
  hint?: string;
  saveLabel?: string;
  saving?: boolean;
  error?: string | null;
  /** Save cannot work until something else happens first (a newer note to load). */
  blocked?: boolean;
  /** Under the field: the way out of a blocked save. */
  extra?: ReactNode;
  onSave: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const left = limit - length;
  return (
    <PageSheet
      title={title}
      onClose={onClose}
      onSave={onSave}
      saveLabel={saveLabel}
      saving={saving}
      canSave={left >= 0 && !blocked}
      changed={value.trim() !== saved.trim()}
      error={error}
    >
      <View style={styles.body}>
        <TextInput
          style={styles.field}
          value={value}
          onChangeText={onChangeText}
          multiline
          autoFocus
          editable={!saving}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={title}
        />
        <View style={styles.foot}>
          <Text style={styles.hint}>{hint || ''}</Text>
          <Text style={[styles.count, left < 0 && { color: colors.danger }]} accessibilityLabel={TITLE_STAGE_B.charactersLeft(left)}>{left}</Text>
        </View>
        {extra}
      </View>
    </PageSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  body: { flex: 1, padding: spacing.xl, gap: spacing.sm },
  // The field takes the room the keyboard leaves, so a long note scrolls inside it.
  field: { flex: 1, minHeight: 96, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlignVertical: 'top' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  hint: { flex: 1, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  count: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
});
