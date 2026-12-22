/**
 * Onboarding step 2: "Where do you watch?" The region's top subscription
 * services, multi-select, with the detected region editable. Saved to
 * profiles.streaming_providers by the one save this step's Continue runs,
 * after which Home opens. (A building screen sat between the two until
 * 2026-11-16.)
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { reportLoadFailure, FAILED_LOADS } from '@plot/core/actionFailures.js';
import { ONBOARDING_PROGRESS, topRegionServices } from '@plot/core/onboardingSetup.js';
import { REGIONS } from '@plot/core/regions.js';
import { tmdb } from '../../lib/tmdb';
import { Palette, fontFamily, fontSize, logoUrl, spacing, radii } from '../../lib/tokens';
import { useImportJobs, importPillFor } from '@plot/core/importJobs.js';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { track, EVENTS } from '../../lib/analytics';
import { useOnboardingFlow, type PickedService } from '../../contexts/OnboardingFlowContext';
import OnboardingScaffold from '../../components/OnboardingScaffold';
import BottomSheet from '../../components/BottomSheet';
import { ImportPill } from '../../components/ImportSourceLanes';

const F = ONBOARDING_FLOW;

export default function Services() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const flow = useOnboardingFlow();
  const { region, setServices } = flow;
  // A background import started on step 1 keeps its one-line pill here.
  const { user } = useAppData();
  const jobs = useImportJobs(user?.id ?? null);
  const [list, setList] = useState<PickedService[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);

  // The region's services; a region change starts a fresh load.
  useEffect(() => {
    let alive = true;
    setFailed(false);
    setList(null);
    tmdb.getWatchProvidersForRegion('tv', region).then((data: { results?: unknown[] } | null) => {
      if (!alive) return;
      if (!data?.results) {
        reportLoadFailure(FAILED_LOADS.ONBOARDING_SERVICES, null);
        setFailed(true); setList([]); return;
      }
      const top = topRegionServices(data.results as never, undefined, region);
      setList(top);
      setServices(top);
    }).catch(error => {
      if (alive) {
        reportLoadFailure(FAILED_LOADS.ONBOARDING_SERVICES, error);
        setFailed(true); setList([]);
      }
    });
    return () => { alive = false; };
  }, [region, setServices]);

  const regionName = REGIONS.find((r: { code: string }) => r.code === region)?.name || region;

  // Once skip or finish fires, ignore further taps. Reset when save fails
  // so the user can retry.
  const committedRef = useRef(false);

  // The last step, as web's `finish`: the save runs with this screen still up
  // (the scaffold holds its buttons while `saving`), and Home opens as soon as
  // it lands. A failed save resets the guard so the user can retry.
  const skipClickRef = useRef({ time: 0 });
  const finish = async (skipped: boolean) => {
    const now = Date.now();
    const repeat = skipped && now - skipClickRef.current.time < 3000;
    if (skipped) skipClickRef.current = { time: now };
    // Every Skip tap is tracked, including ones the guard ignores, so
    // rage-clicks still show up in the gate.
    const trackSkip = () => {
      if (skipped) track(EVENTS.ONBOARDING_SKIP_CLICKED, { step: ONBOARDING_PROGRESS.services, response_ms: Date.now() - now, repeat });
    };
    if (committedRef.current) { trackSkip(); return; }
    committedRef.current = true;
    flow.completeStep('services', { skipped });
    const ok = await flow.save({ skipServices: skipped });
    trackSkip();
    if (!ok) { committedRef.current = false; return; }
    router.replace('/(app)');
  };

  return (
    <OnboardingScaffold
      step={ONBOARDING_PROGRESS.services}
      title={F.services.title}
      subtitle={F.services.subtitle}
      onBack={() => router.back()}
      ctaLabel={F.continueArrow}
      onContinue={() => { void finish(false); }}
      saving={flow.saving}
      onSkip={() => { void finish(true); }}
      error={flow.saveError}
    >
      <ImportPill pill={importPillFor(jobs.current, jobs.queued)} />
      {failed ? (
        <Text style={styles.region}>{F.services.loadError}</Text>
      ) : !list ? (
        // No loader in onboarding: hold the space until the services arrive.
        <View style={{ minHeight: 200 }} accessibilityState={{ busy: true }} />
      ) : (
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.grid}>
            {list.map(s => {
              const on = flow.selectedServiceIds.includes(s.id);
              const uri = logoUrl(s.logo_path, 'w92');
              return (
                <TouchableOpacity
                  key={s.id}
                  style={[styles.service, on && styles.serviceOn]}
                  onPress={() => flow.toggleService(s.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={s.name}
                >
                  {uri ? <Image source={{ uri }} style={styles.logo} /> : null}
                  <Text style={styles.serviceName} numberOfLines={2}>{s.name}</Text>
                  {on && <Text style={styles.check}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      <Text style={styles.region}>
        {F.services.regionLine(regionName)}{' '}
        <Text style={styles.regionLink} onPress={() => setPicking(true)} accessibilityRole="button">{F.services.changeRegion}</Text>
      </Text>

      <BottomSheet visible={picking} onClose={() => setPicking(false)} title={F.services.regionLabel} scroll={false} maxHeight="70%" flush>
        <ScrollView>
          {REGIONS.map((r: { code: string; name: string }) => (
            <TouchableOpacity
              key={r.code}
              style={styles.regionRow}
              accessibilityRole="button"
              accessibilityState={{ selected: r.code === region }}
              onPress={() => { flow.setRegion(r.code); setPicking(false); }}
            >
              <Text style={[styles.regionName, r.code === region && styles.regionNameOn]}>{r.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </BottomSheet>
    </OnboardingScaffold>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  scroll: { maxHeight: 340 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  service: { width: '48%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  serviceOn: { borderColor: colors.accent },
  logo: { width: 32, height: 32, borderRadius: 8 },
  serviceName: { flex: 1, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textPrimary },
  check: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.accent },
  region: { marginTop: spacing.lg, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
  regionLink: { fontFamily: fontFamily.sansBold, color: colors.accent },
  regionRow: { paddingVertical: spacing.md, paddingHorizontal: spacing.xl },
  regionName: { fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary },
  regionNameOn: { fontFamily: fontFamily.sansBold, color: colors.accent },
});
