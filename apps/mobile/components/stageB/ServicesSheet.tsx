/**
 * "Pick your services" from Home's Get set up card (Stage B). The iPhone
 * counterpart of web's components/stageB/ServicesDialog.jsx: the same list
 * (topRegionServices), the same copy, and a save that writes
 * `streaming_providers` and nothing else. The tiles are the ones the old
 * onboarding services step drew (app/onboarding/services.tsx).
 */
import { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { topRegionServices } from '@plot/core/onboardingSetup.js';
import { updateProfile } from '@plot/core/profile.js';
import { reportLoadFailure, FAILED_LOADS } from '@plot/core/actionFailures.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { tmdb } from '../../lib/tmdb';
import { logoUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import BottomSheet from '../BottomSheet';
import Button, { TextLink } from '../Button';
import Icon from '../Icon';

const S = HOME_STAGE_B.services;

export type Service = { id: number; name: string; logo_path: string | null };

export default function ServicesSheet({ visible, userId, region, selected, onSaved, onClose }: {
  visible: boolean;
  userId: string;
  region: string;
  selected: Service[];
  onSaved: (count: number) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [list, setList] = useState<Service[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<Service[]>(selected);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  // Each opening starts from what the profile holds.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) { setPicked(selected); setSaveFailed(false); }
  }

  useEffect(() => {
    if (!visible) return undefined;
    let alive = true;
    tmdb.getWatchProvidersForRegion('tv', region).then((data: { results?: unknown[] } | null) => {
      if (!alive) return;
      if (!data?.results) { reportLoadFailure(FAILED_LOADS.ONBOARDING_SERVICES, null); setLoadFailed(true); return; }
      setLoadFailed(false);
      setList(topRegionServices(data.results as never, 16, region));
    }).catch((error: unknown) => {
      if (!alive) return;
      reportLoadFailure(FAILED_LOADS.ONBOARDING_SERVICES, error);
      setLoadFailed(true);
    });
    return () => { alive = false; };
  }, [visible, region, attempt]);

  const toggle = (service: Service) => setPicked(now => (now.some(s => s.id === service.id) ? now.filter(s => s.id !== service.id) : [...now, service]));

  const save = async () => {
    if (saving || !picked.length) return;
    setSaving(true);
    setSaveFailed(false);
    // updateProfile reports a failed write itself (action_failed, profile_update).
    const { error } = await updateProfile({ userId, patch: { streaming_providers: picked.map(s => ({ id: s.id, name: s.name, logo_path: s.logo_path ?? null })) } });
    setSaving(false);
    if (error) { setSaveFailed(true); return; }
    onSaved(picked.length);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={S.title}
      footer={(
        <View style={styles.foot}>
          {saveFailed ? <Text style={styles.error} accessibilityLiveRegion="polite">{S.saveError}</Text> : null}
          <Button label={S.save} variant="primary" onPress={() => { void save(); }} disabled={!picked.length} busy={saving} style={styles.save} />
        </View>
      )}
    >
      <Text style={styles.body}>{S.body}</Text>
      {loadFailed ? (
        <View style={styles.failed} accessibilityLiveRegion="polite">
          <Text style={styles.body}>{S.loadError}</Text>
          <TextLink tone="accent" label={S.retry} onPress={() => { setLoadFailed(false); setAttempt(n => n + 1); }} />
        </View>
      ) : !list ? (
        // Hold the space until the services arrive.
        <View style={styles.waiting} accessibilityState={{ busy: true }} />
      ) : (
        <View style={styles.grid}>
          {list.map(s => {
            const on = picked.some(p => p.id === s.id);
            const uri = logoUrl(s.logo_path, 'w92');
            return (
              <TouchableOpacity
                key={s.id}
                style={[styles.service, on && styles.serviceOn]}
                onPress={() => toggle(s)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={s.name}
              >
                {uri ? <Image source={{ uri }} style={styles.logo} /> : null}
                <Text style={styles.serviceName} numberOfLines={2}>{s.name}</Text>
                {on ? <Icon name="check" size={16} color={colors.accentText} strokeWidth={2.5} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </BottomSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  body: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  failed: { gap: spacing.sm, alignItems: 'flex-start' },
  waiting: { minHeight: 200 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.xs },
  service: { width: '48%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  // A chosen service: the accent as the selected state.
  serviceOn: { borderColor: colors.accent },
  logo: { width: 32, height: 32, borderRadius: 8 },
  serviceName: { flex: 1, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textPrimary },
  foot: { gap: spacing.sm },
  // The sheet's one action sits on the right, where iOS puts it (Savannah, 27 Dec 2026).
  save: { alignSelf: 'flex-end' },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.danger },
});
